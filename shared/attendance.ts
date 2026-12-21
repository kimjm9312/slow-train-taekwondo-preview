export type Row = {
  id:string; childId:string; childName:string; birthYear:number|null; ageGroup:string;
  status:"confirmed"|"waiting"|"absent"; attendedAt:string|null;
  bookingType:string; originDate?:string; memo:string|null; memoVersion:number|null;
  targetDate?:string; targetTime?:string; targetStatus?:string;
  completedAt?:string; ticket?:string; expired:number; decision?:string;
};
export type Note = {id:string; body:string; author:string; sessionDate:string; startTime:string; bookingType:string};
export type Action = "present" | "absent" | "pending" | "schedule" | "undo";
export const dayInKorea=(date=new Date())=>new Date(date.getTime()+32400000).toISOString().slice(0,10);
export const ageLabel=(year?:number|null,date=new Date())=>year? (Number(dayInKorea(date).slice(0,4))-year+1)+"세":"연도 미등록";
export const endDay=(day:string)=>new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).toISOString().slice(0,10);
export function label(r:Row) {
  if(r.status==="waiting")return "대기";
  if(r.status==="confirmed")return r.attendedAt?"출석 완료":"미확인";
  if(r.completedAt)return "보강 출석 완료";
  if(r.targetStatus==="absent")return "보강 결석";
  if(r.targetDate)return (r.targetStatus==="waiting"?"보강 대기":"보강 예약 완료")+" · "+r.targetDate+" "+r.targetTime;
  if(r.ticket==="available"&&!r.expired)return "보강 일정 미정";
  if(r.decision==="pending")return "보강 승인 대기";
  if(r.ticket==="revoked")return "보강권 회수";
  return r.expired?"보강 기한 만료":"결석";
}
export function canSchedule(r:Row) {
  return r.bookingType!=="makeup" && !r.attendedAt && r.status!=="waiting" &&
    (!r.decision || (r.ticket==="available" && !r.expired));
}
export function sessionOptions<T extends {id:string;sessionDate:string;startTime:string;status:string;bookingClosesMinutes:number;confirmedCount:number;capacity:number;waitingCount:number;myStatus?:string|null}>(items:T[],id:string) {
  return items.filter(s=>s.id!==id && s.status==="open" && !s.myStatus && s.confirmedCount<s.capacity && !s.waitingCount &&
    Date.parse(s.sessionDate+"T"+s.startTime+":00+09:00")-Date.now()>s.bookingClosesMinutes*60000);
}
export type Ticket={id:string;status:string;expiresAt:string;originDate?:string;targetDate?:string;targetTime?:string;targetStatus?:string};
export function ticketLabel(t:Ticket){
  if(t.targetStatus==="absent")return "보강 결석";
  if(t.status==="used")return "사용 완료 · 보강 출석 완료";
  if(t.status==="reserved")return t.targetStatus==="waiting"?"보강 대기":"예약 중 · 보강 예약 완료";
  return t.status==="available"?"사용 가능":t.status==="revoked"?"차감":"만료";
}
export function ticketDates(t:Ticket){
  return [t.originDate&&t.originDate+" 수업분",t.targetDate&&t.targetDate+" "+t.targetTime].filter(Boolean).join(" → ");
}
