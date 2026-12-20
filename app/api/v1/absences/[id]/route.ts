import { atomic,stmt,changed,logAction } from "../../../../../server/atomic";
import { requireAdmin } from "../../../../../server/auth";
import { one } from "../../../../../server/database";
import { ApiError, handleApiError, jsonBody, ok } from "../../../../../server/http";
import { endOfMonthIso, newId } from "../../../../../server/ids";

type Absence = { id: string; reservation_id: string; status: string; child_id: string; session_date: string };

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const actor = await requireAdmin(request), { id } = await context.params, body = await jsonBody<{ action?: "approve" | "reject" }>(request), before = await one<Absence>(`SELECT a.*,r.child_id,s.session_date FROM absences a JOIN reservations r ON r.id=a.reservation_id JOIN class_sessions s ON s.id=r.session_id WHERE a.id=?`, id); if (!before) throw new ApiError(404, "결석 신청을 찾을 수 없습니다.", "NOT_FOUND"); if (before.status !== "pending") throw new ApiError(409, "처리 대기 중인 신청만 변경할 수 있습니다.", "ALREADY_REVIEWED");
    if(body.action!=="approve"&&body.action!=="reject") throw new ApiError(400,"승인 여부를 확인해 주세요.");
    const status=body.action==="approve"?"approved":"rejected";
    const steps=[stmt("UPDATE absences SET status=?,reviewed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'",status,actor.id,id),changed(),logAction(actor.id,body.action,"absence",id)];
    const ticketId=status==="approved"?newId("makeup"):null;
    if(ticketId) {
      const expires=endOfMonthIso(new Date(before.session_date));
      if(Date.parse(expires)<Date.now()) throw new ApiError(409,"해당 월이 지났습니다. 지급 기한을 확인해 주세요.");
      steps.push(stmt("INSERT INTO makeup_tickets(id,child_id,source_type,source_id,expires_at,issued_by) VALUES(?,?,'absence',?,?,?)",ticketId,before.child_id,id,expires,actor.id));
    }
    await atomic(steps);
    return ok({status,ticketId});
  }catch(error){return handleApiError(error);}
}
