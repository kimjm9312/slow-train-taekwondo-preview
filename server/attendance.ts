import { atomic, changed, guard, logAction, stmt } from "./atomic";
import { many, one } from "./database";
import { ApiError } from "./http";
import { endOfMonthIso, newId } from "./ids";
import { claimSeat, promote, validSession } from "./seats";
import { materializeFixedReservations } from "./booking";

export async function roster(sessionId: string) {
  return many(`SELECT r.id,r.status,r.booking_type AS bookingType,r.attended_at AS attendedAt,
    c.id AS childId,c.name AS childName,c.birth_year AS birthYear,c.age_group AS ageGroup,
    n.body AS memo,n.version AS memoVersion,a.status AS decision,t.status AS ticket,
    dest.session_date AS targetDate,dest.start_time AS targetTime,dest.status AS targetStatus,
    dest.attended_at AS completedAt,original.session_date AS originDate,
    CASE WHEN julianday(t.expires_at)<julianday('now') THEN 1 ELSE 0 END AS expired
    FROM reservations r JOIN children c ON c.id=r.child_id
    LEFT JOIN lesson_notes n ON n.reservation_id=r.id
    LEFT JOIN absences a ON a.reservation_id=r.id
    LEFT JOIN makeup_tickets t ON (t.source_type='absence' AND t.source_id=a.id)
      OR (t.source_type='center_cancel' AND t.source_id=r.id)
    LEFT JOIN reservations dest ON dest.id=t.used_reservation_id
    LEFT JOIN makeup_tickets used ON used.used_reservation_id=r.id
    LEFT JOIN absences origin ON origin.id=used.source_id AND used.source_type='absence'
    LEFT JOIN reservations original ON original.id=COALESCE(origin.reservation_id,
      CASE WHEN used.source_type='center_cancel' THEN used.source_id END)
    WHERE r.session_id=? AND r.status IN ('confirmed','absent','waiting')
    ORDER BY CASE r.status WHEN 'confirmed' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END,r.created_at,r.rowid`,sessionId);
}

export type Mark = "present" | "absent" | "pending" | "schedule" | "undo";
type Seat = { child_id:string; booking_type:string; status:string; attended_at:string|null; session_date:string;
  absenceId:string|null; decision:string|null; ticketId:string|null; ticketStatus:string|null };

export async function mark(actor:string, session:string, id:string, action:Mark, target?:string) {
  if(!["present","absent","pending","schedule","undo"].includes(action))
    throw new ApiError(400,"출결 항목을 확인해 주세요.");
  const row=await one<Seat>(`SELECT r.*,a.id AS absenceId,a.status AS decision,t.id AS ticketId,t.status AS ticketStatus
    FROM reservations r LEFT JOIN absences a ON a.reservation_id=r.id
    LEFT JOIN makeup_tickets t ON t.source_id=a.id AND t.source_type='absence'
    WHERE r.id=? AND r.session_id=?`,id,session);
  if(!row) throw new ApiError(404,"명단에 없는 예약입니다.");
  const linked=action==="pending" || action==="schedule";
  const makeup=row.booking_type==="makeup";
  if(makeup && linked) throw new ApiError(409,"보강 수업에서 다시 보강권을 발급할 수 없습니다.");
  const steps=[validSession(session),logAction(actor,action,"attendance",id)];
  if(action==="present") {
    steps.push(stmt(`UPDATE reservations SET attended_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND status='confirmed' AND attended_at IS NULL
      AND session_date<=date('now','+9 hours')`,id),changed());
    if(makeup) steps.push(stmt("UPDATE makeup_tickets SET status='used',updated_at=CURRENT_TIMESTAMP WHERE used_reservation_id=? AND status='reserved'",id),changed());
    return atomic(steps,"당일 또는 이전 수업의 미출석 확정자만 출석 처리할 수 있습니다.");
  }
  if(action==="undo") {
    if(row.attended_at) {
      steps.push(stmt("UPDATE reservations SET attended_at=NULL WHERE id=? AND attended_at IS NOT NULL",id),changed());
      if(makeup) steps.push(stmt("UPDATE makeup_tickets SET status='reserved' WHERE used_reservation_id=? AND status='used'",id),changed());
    } else {
      if(row.ticketId || row.decision) throw new ApiError(409,"연결된 보강권이나 결석 신청을 먼저 확인해 주세요.");
      steps.push(stmt(`UPDATE reservations SET status='confirmed' WHERE id=? AND status='absent' AND
        EXISTS(SELECT 1 FROM class_sessions s WHERE s.id=reservations.session_id AND
          (SELECT count(*) FROM reservations WHERE session_id=s.id AND status='confirmed')<s.capacity
          AND NOT EXISTS(SELECT 1 FROM reservations b JOIN class_sessions o ON o.id=b.session_id WHERE
          b.child_id=reservations.child_id AND b.status IN ('confirmed','waiting') AND o.session_date=s.session_date
          AND o.start_time<s.end_time AND o.end_time>s.start_time))`,id),changed());
      if(makeup) steps.push(stmt("UPDATE makeup_tickets SET status='reserved' WHERE used_reservation_id=? AND status='expired'",id),changed());
    }
    return atomic(steps);
  }

  if(row.status==="confirmed") {
    steps.push(stmt("UPDATE reservations SET status='absent',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='confirmed' AND attended_at IS NULL",id),changed(),promote(session));
    if(makeup) steps.push(stmt("UPDATE makeup_tickets SET status='expired',updated_at=CURRENT_TIMESTAMP WHERE used_reservation_id=? AND status='reserved'",id),changed());
  } else if(row.status!=="absent" || !linked) {
    throw new ApiError(409,"확정된 수업만 처리할 수 있습니다.");
  } else {
    steps.push(guard("EXISTS(SELECT 1 FROM reservations WHERE id=? AND status='absent')",id));
  }
  if(linked) {
    const ticket=row.ticketId??newId("makeup");
    if(!row.absenceId) {
      const absence=newId("absence");
      const expiry=endOfMonthIso(new Date(row.session_date));
      if(Date.parse(expiry)<Date.now()) throw new ApiError(409,"보강 기한을 확인해 주세요.");
      steps.push(
        stmt("INSERT INTO absences(id,reservation_id,reason_code,status,reviewed_by) VALUES(?,?,'staff','approved',?)",absence,id,actor),
        stmt("INSERT INTO makeup_tickets(id,child_id,source_type,source_id,expires_at,issued_by) VALUES(?,?,'absence',?,?,?)",
          ticket,row.child_id,absence,expiry,actor));
    } else if(row.ticketStatus!=="available" || action!=="schedule") {
      throw new ApiError(409,"이미 처리되었거나 승인되지 않은 보강입니다.");
    }
    if(action==="schedule") {
      if(!target || target===session) throw new ApiError(400,"다른 수업을 선택해 주세요.");
      const dest=await one<{session_date:string}>("SELECT session_date FROM class_sessions WHERE id=?",target);
      if(!dest) throw new ApiError(404,"보강 수업을 찾을 수 없습니다.");
      await materializeFixedReservations(dest.session_date,dest.session_date,target);
      const reservation=newId("res");
      steps.push(...claimSeat(reservation,target,row.child_id,ticket,true),logAction(actor,"book","makeup_ticket",ticket));
    }
  }
  return atomic(steps);
}

export async function saveNote(actor:string, session:string,id:string,body:string|null,version:number) {
  if(!Number.isInteger(version)||version<0 || (body!==null && (!body.trim()||body.length>3000)))
    throw new ApiError(400,"메모는 1~3,000자로 입력해 주세요.");
  await atomic([
    guard("EXISTS(SELECT 1 FROM reservations WHERE session_id=? AND id=? AND status IN ('confirmed','absent'))",session,id),
    body===null
      ? stmt("DELETE FROM lesson_notes WHERE reservation_id=? AND version=?",id,version)
      : version===0
        ? stmt("INSERT INTO lesson_notes(reservation_id,author_id,body) VALUES(?,?,?)",id,actor,body.trim())
        : stmt("UPDATE lesson_notes SET body=?,author_id=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE reservation_id=? AND version=?",body.trim(),actor,id,version),
    changed(),logAction(actor,body===null?"delete":version?"update":"create","lesson_note",id)
  ],"메모가 변경됐습니다. 최신 내용을 확인해 주세요.");
}
