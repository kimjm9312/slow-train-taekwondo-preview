import { atomic, changed, guard, logAction, stmt } from "./atomic";
import { ApiError } from "./http";
import { endOfMonthIso } from "./ids";
import { promote, queue, seats, starts } from "./seats";
import { one } from "./database";

export type Settings = {
  sessionDate:string; startTime:string; endTime:string; title:string; capacity:number; waitCapacity:number;
  status:string; bookingClosesMinutes:number; changeClosesMinutes:number;
};

export function validate(v: Settings) {
  const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
  if([v.sessionDate,v.startTime,v.endTime,v.title].some(field=>typeof field!=="string") || !/^\d{4}-\d{2}-\d{2}$/.test(v.sessionDate)||!Number.isFinite(Date.parse(v.sessionDate))
    || new Date(v.sessionDate).toISOString().slice(0,10)!==v.sessionDate
    || !clock.test(v.startTime)|| !clock.test(v.endTime)|| v.startTime>=v.endTime
    || !["open","closed","cancelled"].includes(v.status)|| !v.title.trim())
    throw new ApiError(400,"수업 날짜·시간·상태를 확인해 주세요.");
  if(!Number.isSafeInteger(v.capacity)||v.capacity<1||!Number.isSafeInteger(v.waitCapacity)||v.waitCapacity<0
    || [v.bookingClosesMinutes,v.changeClosesMinutes].some(n=>!Number.isSafeInteger(n)||n<0||n%30!==0))
    throw new ApiError(400,"정원은 정수, 마감은 0분 이상 30분 단위로 입력해 주세요.");
}

export async function updateSession(id:string,actor:string,body:Partial<Settings>) {
  const fields=`session_date AS sessionDate,start_time AS startTime,end_time AS endTime,title,capacity,
    wait_capacity AS waitCapacity,status,booking_closes_minutes AS bookingClosesMinutes,change_closes_minutes AS changeClosesMinutes`;
  const old=await one<Settings>("SELECT "+fields+" FROM class_sessions WHERE id=?",id);
  if(!old) throw new ApiError(404,"등록되지 않은 수업입니다.");
  const v={...old,...body};
  validate(v);
  if(old.status==="cancelled") throw new ApiError(409,"휴강 보상이 처리된 수업입니다.");
  const move=old.sessionDate!==v.sessionDate||old.startTime!==v.startTime||old.endTime!==v.endTime;
  if(move && v.status==="cancelled") throw new ApiError(400,"시간 변경과 휴강은 따로 처리해 주세요.");
  const steps=[
    guard(`EXISTS(SELECT 1 FROM class_sessions s WHERE s.id=? AND session_date=? AND start_time=? AND end_time=?
      AND title=? AND capacity=? AND wait_capacity=? AND status=? AND booking_closes_minutes=? AND change_closes_minutes=?
      AND ${seats}<=? AND ${queue}<=?)`,id,old.sessionDate,old.startTime,old.endTime,old.title,old.capacity,old.waitCapacity,
      old.status,old.bookingClosesMinutes,old.changeClosesMinutes,v.capacity,v.waitCapacity)
  ];
  if(move || v.status==="cancelled") {
    steps.push(guard(`NOT EXISTS (SELECT 1 FROM reservations r LEFT JOIN lesson_notes n ON n.reservation_id=r.id
      WHERE r.session_id=? AND (r.attended_at IS NOT NULL OR r.status='absent' OR n.reservation_id IS NOT NULL))`,id));
  }
  if(move) steps.push(
    guard(`NOT EXISTS(SELECT 1 FROM reservations a JOIN reservations b ON a.child_id=b.child_id
      JOIN class_sessions o ON o.id=b.session_id WHERE a.session_id=? AND o.id<>? AND a.status IN ('confirmed','waiting')
      AND b.status IN ('confirmed','waiting') AND o.session_date=? AND o.start_time<? AND o.end_time>?)`,
      id,id,v.sessionDate,v.endTime,v.startTime),
    guard(`NOT EXISTS(SELECT 1 FROM makeup_tickets m JOIN reservations r ON r.id=m.used_reservation_id
      WHERE r.session_id=? AND julianday(m.expires_at)<julianday(?))`,id,v.sessionDate+"T"+v.startTime+":00+09:00"));

  steps.push(stmt(`UPDATE class_sessions SET session_date=?,start_time=?,end_time=?,title=?,capacity=?,wait_capacity=?,
    status=?,booking_closes_minutes=?,change_closes_minutes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`,
    v.sessionDate,v.startTime,v.endTime,v.title,v.capacity,v.waitCapacity,v.status,v.bookingClosesMinutes,v.changeClosesMinutes,id),changed());
  if(move) steps.push(stmt("UPDATE reservations SET session_date=?,start_time=? WHERE session_id=? AND status IN ('confirmed','waiting')",v.sessionDate,v.startTime,id));
  if(v.status==="cancelled") {
    steps.push(
      guard(`EXISTS(SELECT 1 FROM class_sessions s WHERE s.id=? AND ${starts}>julianday('now'))`,id),
      stmt(`INSERT INTO makeup_tickets(id,child_id,source_type,source_id,expires_at,issued_by)
        SELECT 'makeup_'||lower(hex(randomblob(16))),child_id,'center_cancel',id,?,? FROM reservations
        WHERE session_id=? AND status='confirmed' AND booking_type<>'makeup'`,endOfMonthIso(new Date(v.sessionDate)),actor,id),
      stmt(`UPDATE makeup_tickets SET status='available',used_reservation_id=NULL WHERE status='reserved'
        AND used_reservation_id IN (SELECT id FROM reservations WHERE session_id=?)`,id),
      stmt("UPDATE reservations SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP WHERE session_id=? AND status IN ('confirmed','waiting')",id));
  } else if(v.status==="open") steps.push(promote(id));
  await atomic([...steps,logAction(actor,"update","class_session",id)],"수업이 겹치거나 기존 예약·출결과 충돌합니다. 명단과 정원을 확인해 주세요.");
  return { ...v,id };
}
