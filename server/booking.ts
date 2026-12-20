import type { AuthUser } from "./auth";
import { ownsChild } from "./auth";
import { atomic, changed, guard, stmt } from "./atomic";
import { bookable, noOverlap, promote, queue, seats, starts, unrestricted, claimSeat } from "./seats";
import { many, one, run } from "./database";
import { ApiError } from "./http";
import { newId } from "./ids";

type ClassSession = {
  id: string; session_date: string; start_time: string; end_time: string; title: string;
  capacity: number; wait_capacity: number; status: string; booking_closes_minutes: number; change_closes_minutes: number;
};

function sessionAt(row: ClassSession) {
  return new Date(`${row.session_date}T${row.start_time}:00+09:00`).getTime();
}

function minutesUntil(row: ClassSession) {
  return (sessionAt(row) - Date.now()) / 60_000;
}

export async function listSessions(from: string, to: string, childId?: string) {
  await materializeFixedReservations(from, to);
  const childJoin = childId ? "LEFT JOIN reservations mine ON mine.session_id=s.id AND mine.child_id=? AND mine.status IN ('confirmed','waiting')" : "";
  const values: unknown[] = childId ? [childId, from, to] : [from, to];
  return many(`SELECT s.id,s.session_date AS sessionDate,s.start_time AS startTime,s.end_time AS endTime,s.title,s.capacity,s.wait_capacity AS waitCapacity,s.status,s.booking_closes_minutes AS bookingClosesMinutes,s.change_closes_minutes AS changeClosesMinutes,
    (SELECT COUNT(*) FROM reservations r WHERE r.session_id=s.id AND r.status='confirmed') AS confirmedCount,
    (SELECT COUNT(*) FROM reservations r WHERE r.session_id=s.id AND r.status='waiting') AS waitingCount
    ${childId ? ",mine.id AS myReservationId,mine.status AS myStatus,mine.booking_type AS myBookingType" : ""}
    FROM class_sessions s ${childJoin} WHERE s.session_date BETWEEN ? AND ? ORDER BY s.session_date,s.start_time`, ...values);
}

export async function materializeFixedReservations(from: string, to: string, onlySessionId?: string) {
  const rows = await many<{ sessionId: string; childId: string; sessionDate: string; startTime: string }>(`SELECT s.id AS sessionId,f.child_id AS childId,s.session_date AS sessionDate,s.start_time AS startTime
    FROM class_sessions s JOIN fixed_schedules f ON f.active=1 AND f.start_time=s.start_time AND f.weekday=CAST(strftime('%w',s.session_date) AS INTEGER)
    JOIN children c ON c.id=f.child_id AND c.status='active' WHERE s.session_date BETWEEN ? AND ? AND s.status='open' AND ${unrestricted} AND ${noOverlap} ${onlySessionId ? "AND s.id=?" : ""}
    AND NOT EXISTS(SELECT 1 FROM reservations r WHERE r.session_id=s.id AND r.child_id=f.child_id) ORDER BY s.session_date,s.start_time,f.created_at`, from, to, ...(onlySessionId ? [onlySessionId] : []));
  for (const row of rows) {
    await run(`INSERT INTO reservations(id,session_id,child_id,session_date,start_time,booking_type,status)
      SELECT ?,s.id,c.id,s.session_date,s.start_time,'fixed','confirmed' FROM class_sessions s JOIN children c ON c.id=?
      WHERE s.session_date=? AND s.start_time=? AND s.id=? AND s.status='open' AND ${unrestricted} AND ${noOverlap}
      AND EXISTS(SELECT 1 FROM fixed_schedules f WHERE f.child_id=c.id AND f.active=1 AND f.start_time=s.start_time AND f.weekday=CAST(strftime('%w',s.session_date) AS INTEGER))
      AND (SELECT COUNT(*) FROM reservations r WHERE r.session_id=s.id AND r.status='confirmed')<s.capacity
      AND NOT EXISTS(SELECT 1 FROM reservations r WHERE r.session_id=s.id AND r.child_id=?)`, newId("res"), row.childId, row.sessionDate, row.startTime, row.sessionId, row.childId);
  }
}

export async function reserve(user: AuthUser, input: { sessionId: string; childId: string; bookingType: "regular" | "makeup"; makeupTicketId?: string }) {
  if (!(await ownsChild(user, input.childId))) throw new ApiError(403, "해당 자녀의 수업을 신청할 권한이 없습니다.", "FORBIDDEN");
  const session = await one<ClassSession>("SELECT * FROM class_sessions WHERE id=?", input.sessionId);
  if (!session || session.status !== "open") throw new ApiError(409, "현재 신청할 수 없는 수업입니다.", "SESSION_CLOSED");
  if (minutesUntil(session) <= session.booking_closes_minutes) throw new ApiError(409, "수업 신청 시간이 마감되었습니다.", "BOOKING_CLOSED");
  if (await one("SELECT id FROM restrictions WHERE child_id=? AND active=1 AND (session_id IS NULL OR session_id=?)", input.childId, input.sessionId)) throw new ApiError(403, "이 수업은 신청이 제한되어 있습니다.", "BOOKING_RESTRICTED");
  if (await one("SELECT id FROM reservations WHERE child_id=? AND session_date=? AND start_time=? AND status IN ('confirmed','waiting')", input.childId, session.session_date, session.start_time)) throw new ApiError(409, "같은 시간에 이미 신청한 수업이 있습니다.", "DUPLICATE_TIME");

  await materializeFixedReservations(session.session_date,session.session_date,session.id);
  let ticket: { id:string } | null = null;
  if(input.bookingType==="makeup") {
    ticket=await one<{id:string}>(`SELECT id FROM makeup_tickets WHERE child_id=? AND status='available'
      AND julianday(expires_at)>=julianday(?) AND (? IS NULL OR id=?) ORDER BY julianday(expires_at) LIMIT 1`,
      input.childId,new Date(sessionAt(session)).toISOString(),input.makeupTicketId??null,input.makeupTicketId??null);
    if(!ticket) throw new ApiError(409,"수업일에 사용할 보강권이 없습니다.","NO_MAKEUP_TICKET");
  }
  const id=newId("res");
  await atomic(claimSeat(id,session.id,input.childId,ticket?.id),"정원·중복 일정·보강권 상태를 확인해 주세요.");
  const row=await one<{status:string}>("SELECT status FROM reservations WHERE id=?",id);
  return { id,sessionId:session.id,childId:input.childId,bookingType:input.bookingType,status:row?.status,makeupTicketId:ticket?.id??null };
}

export async function cancelReservation(user: AuthUser, reservationId: string) {
  const row=await one<ClassSession & { child_id:string; booking_type:string; seat:string }>(
    "SELECT s.*,r.child_id,r.booking_type,r.status AS seat FROM reservations r JOIN class_sessions s ON s.id=r.session_id WHERE r.id=?",reservationId);
  if(!row) throw new ApiError(404,"예약을 찾을 수 없습니다.","NOT_FOUND");
  if(!await ownsChild(user,row.child_id)) throw new ApiError(403,"취소 권한이 없습니다.","FORBIDDEN");
  if(user.role!=="admin" && (row.booking_type==="fixed" || minutesUntil(row)<=row.change_closes_minutes))
    throw new ApiError(409,"고정수업은 결석 신청을 이용하거나 변경 마감을 확인해 주세요.","CHANGE_CLOSED");
  const result=await atomic([
    stmt(`UPDATE reservations SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND status IN ('confirmed','waiting') AND attended_at IS NULL
      AND EXISTS(SELECT 1 FROM class_sessions s WHERE s.id=reservations.session_id AND s.status<>'cancelled'
        AND ${starts}>julianday('now')+CASE WHEN ?='admin' THEN 0 ELSE s.change_closes_minutes/1440.0 END)`,reservationId,user.role),changed(),
    stmt(`UPDATE makeup_tickets SET status=CASE WHEN julianday(expires_at)>julianday('now') THEN 'available' ELSE 'expired' END,
      used_reservation_id=NULL,updated_at=CURRENT_TIMESTAMP WHERE used_reservation_id=? AND status='reserved'`,reservationId),
    promote(row.id)
  ]);
  return {cancelled:true,promotedChildId:(result[3]?.results[0] as {child_id:string}|undefined)?.child_id??null};
}

export function planEntries(times: Record<string, string>) {
  const days = ["일","월","화","수","목","금"];
  const entries = Object.entries(times).map(([day,time])=>({ day, weekday: days.indexOf(day), time }));
  if (!["24","135"].includes(entries.map(e=>e.weekday).sort().join("")) ||
      entries.some(e=>typeof e.time!=="string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)))
    throw new ApiError(400,"화·목 또는 월·수·금의 시간을 선택해 주세요.","INVALID_FIXED_PLAN");
  return entries;
}

export async function replaceFixedSchedule(childId: string, times: Record<string, string>, review?: { id:string; actor:string }) {
  const entries = planEntries(times);
  const statements = [guard("EXISTS(SELECT 1 FROM children WHERE id=? AND status='active')",childId)];
  if(review) statements.push(stmt("UPDATE fixed_schedule_requests SET status='approved',reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'",review.actor,review.id),changed());
  // Keep checked, cancelled and absent history. Replace future unchecked seats only.
  statements.push(stmt(`UPDATE reservations SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP
    WHERE child_id=? AND booking_type='fixed' AND status='confirmed' AND attended_at IS NULL
    AND session_id IN (SELECT s.id FROM class_sessions s WHERE ${starts}>julianday('now') AND s.status='open')
    AND NOT EXISTS(SELECT 1 FROM lesson_notes n WHERE n.reservation_id=reservations.id)`,childId),
    stmt("UPDATE fixed_schedules SET active=0,updated_at=CURRENT_TIMESTAMP WHERE child_id=? AND active=1",childId));
  for(const {weekday,time} of entries) {
    const match = `s.status='open' AND CAST(strftime('%w',s.session_date) AS INTEGER)=?
      AND s.start_time=? AND ${starts}>julianday('now')`;
    statements.push(
      guard(`(SELECT COUNT(*) FROM fixed_schedules WHERE weekday=? AND start_time=? AND active=1)
         < COALESCE((SELECT MIN(s.capacity) FROM class_sessions s WHERE ${match}),6)`,weekday,time,weekday,time),
      stmt("INSERT INTO fixed_schedules(id,child_id,weekday,start_time) VALUES(?,?,?,?)",newId("fixed"),childId,weekday,time),
      stmt(`INSERT INTO reservations(id,session_id,child_id,session_date,start_time,booking_type,status)
        SELECT 'res_'||lower(hex(randomblob(16))),s.id,c.id,s.session_date,s.start_time,'fixed','confirmed'
        FROM class_sessions s JOIN children c ON c.id=? WHERE ${match} AND ${unrestricted}
        AND ${noOverlap} AND ${seats}<s.capacity
        AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.session_id=s.id AND r.child_id=c.id AND r.status='absent')`,
        childId,weekday,time),
      guard(`NOT EXISTS(SELECT 1 FROM class_sessions s WHERE ${match} AND NOT EXISTS(
        SELECT 1 FROM reservations r WHERE r.session_id=s.id AND r.child_id=? AND
        (r.status='absent' OR (r.status='confirmed' AND r.booking_type='fixed'))))`,weekday,time,childId)
    );
  }
  const affected=await many<{id:string}>(`SELECT s.id FROM class_sessions s JOIN reservations r ON r.session_id=s.id
    WHERE r.child_id=? AND r.booking_type='fixed' AND r.status='confirmed' AND ${bookable} AND ${queue}>0`,childId);
  await atomic([...statements,...affected.map(s=>promote(s.id))],"고정 수업에 빈자리가 없거나 일정이 겹칩니다. 기존 시간표를 유지했습니다.");
  return entries;
}
