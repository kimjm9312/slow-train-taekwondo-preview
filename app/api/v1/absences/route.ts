import { atomic,stmt,changed,logAction } from "../../../../server/atomic";
import { starts,promote } from "../../../../server/seats";
import { ownsChild, requireAdmin, requireUser } from "../../../../server/auth";
import { many, one } from "../../../../server/database";
import { ApiError, handleApiError, jsonBody, ok, requiredText } from "../../../../server/http";
import { endOfMonthIso, newId } from "../../../../server/ids";

type AbsenceReservation = { id: string; child_id: string; session_id: string; status: string; session_date: string; start_time: string; change_closes_minutes: number };

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    return ok({ absences: await many(`SELECT a.id,a.reason_code AS reasonCode,a.reason_text AS reasonText,a.status,a.created_at AS createdAt,c.id AS childId,c.name AS childName,s.session_date AS sessionDate,s.start_time AS startTime
      FROM absences a JOIN reservations r ON r.id=a.reservation_id JOIN children c ON c.id=r.child_id JOIN class_sessions s ON s.id=r.session_id ORDER BY a.created_at DESC`) });
  } catch (error) { return handleApiError(error); }
}

export async function POST(request: Request) {
  try {
    const user=await requireUser(request);
    const body=await jsonBody<{reservationId:string;reasonCode:string;reasonText?:string}>(request);
    const id=requiredText(body.reservationId,"예약"), reason=requiredText(body.reasonCode,"결석 사유");
    if(!["personal","sick","other"].includes(reason)) throw new ApiError(400,"결석 사유를 확인해 주세요.");
    const note=reason==="other"?requiredText(body.reasonText,"기타 사유"):null;
    const row=await one<AbsenceReservation>("SELECT r.* FROM reservations r WHERE id=? AND booking_type IN ('regular','fixed','admin')",id);
    if(!row || !await ownsChild(user,row.child_id)) throw new ApiError(403,"결석 신청이 가능한 예약이 아닙니다.");
    const aid=newId("absence"),ticket=reason==="other"?null:newId("makeup"),status=ticket?"approved":"pending";
    const steps=[
      stmt(`UPDATE reservations SET status='absent',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='confirmed'
        AND attended_at IS NULL AND session_date=? AND EXISTS (SELECT 1 FROM class_sessions s WHERE s.id=reservations.session_id
        AND s.status<>'cancelled' AND ${starts}>julianday('now')+s.change_closes_minutes/1440.0)`,id,row.session_date),
      changed(),
      stmt("INSERT INTO absences(id,reservation_id,reason_code,reason_text,status) VALUES(?,?,?,?,?)",aid,id,reason,note,status),
      promote(row.session_id),logAction(user.id,"create","absence",aid)
    ];
    if(ticket) steps.push(stmt("INSERT INTO makeup_tickets(id,child_id,source_type,source_id,expires_at) VALUES(?,?,'absence',?,?)",
      ticket,row.child_id,aid,endOfMonthIso(new Date(row.session_date))));
    await atomic(steps,"결석 신청이 마감됐거나 이미 처리된 예약입니다.");
    return ok({absence:{id:aid,reservationId:id,status},makeupTicketId:ticket},{status:201});
  } catch(error){return handleApiError(error);}
}
