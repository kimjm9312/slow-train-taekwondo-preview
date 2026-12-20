import { updateSession } from "../../../../../server/session-settings";
import { atomic,changed,stmt } from "../../../../../server/atomic";
import { audit } from "../../../../../server/audit";
import { requireAdmin } from "../../../../../server/auth";
import { one } from "../../../../../server/database";
import { ApiError, handleApiError, jsonBody, ok } from "../../../../../server/http";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAdmin(request), { id } = await context.params, body = await jsonBody<Record<string,unknown>>(request);
    return ok({session:await updateSession(id,actor.id,body)});
  } catch (error) { return handleApiError(error); }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const actor = await requireAdmin(request), { id } = await context.params, before = await one("SELECT * FROM class_sessions WHERE id=?", id); if (!before) throw new ApiError(404, "수업을 찾을 수 없습니다.", "NOT_FOUND"); await atomic([stmt("DELETE FROM class_sessions WHERE id=? AND NOT EXISTS(SELECT 1 FROM reservations WHERE session_id=?)",id,id),changed()],"예약 이력이 있으면 삭제할 수 없습니다. 휴강을 이용해 주세요."); await audit(request, actor, "delete", "class_session", id, before, null); return new Response(null, { status: 204 }); }
  catch (error) { return handleApiError(error); }
}
