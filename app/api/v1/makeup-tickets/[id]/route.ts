import { audit } from "../../../../../server/audit";
import { requireAdmin } from "../../../../../server/auth";
import { one, run } from "../../../../../server/database";
import { ApiError, handleApiError, jsonBody, ok } from "../../../../../server/http";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const actor = await requireAdmin(request), { id } = await context.params, body = await jsonBody<{ status?: "available" | "revoked"; expiresAt?: string }>(request), before = await one("SELECT * FROM makeup_tickets WHERE id=?", id); if (!before) throw new ApiError(404, "보강권을 찾을 수 없습니다.", "NOT_FOUND"); if(!["available","revoked"].includes(body.status??"") || (body.expiresAt!==undefined && !(Date.parse(body.expiresAt)>Date.now()))) throw new ApiError(400,"상태 또는 기한을 확인해 주세요."); const status = body.status; const result=await run("UPDATE makeup_tickets SET status=?,expires_at=COALESCE(?,expires_at),updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('available','revoked') AND used_reservation_id IS NULL", status, body.expiresAt ?? null, id); if(!result.meta.changes) throw new ApiError(409,"예약 또는 사용된 권리입니다."); const after = await one("SELECT * FROM makeup_tickets WHERE id=?", id); await audit(request, actor, "update", "makeup_ticket", id, before, after); return ok({ ticket: after }); }
  catch (error) { return handleApiError(error); }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const actor = await requireAdmin(request), { id } = await context.params, before = await one("SELECT * FROM makeup_tickets WHERE id=?", id); if (!before) throw new ApiError(404, "보강권을 찾을 수 없습니다.", "NOT_FOUND"); const result=await run("UPDATE makeup_tickets SET status='revoked',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='available' AND used_reservation_id IS NULL",id); if(!result.meta.changes) throw new ApiError(409,"사용 가능한 보강권만 차감할 수 있습니다."); await audit(request, actor, "delete", "makeup_ticket", id, before, null); return new Response(null, { status: 204 }); }
  catch (error) { return handleApiError(error); }
}
