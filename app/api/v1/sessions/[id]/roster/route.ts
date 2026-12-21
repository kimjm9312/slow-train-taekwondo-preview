import { mark, roster, type Mark } from "../../../../../../server/attendance";
import { audit } from "../../../../../../server/audit";
import { requireAdmin } from "../../../../../../server/auth";
import { reserve, cancelReservation } from "../../../../../../server/booking";
import { one } from "../../../../../../server/database";
import { ApiError, handleApiError, jsonBody, ok, requiredText } from "../../../../../../server/http";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try { await requireAdmin(request); const { id } = await context.params; return ok({ roster:await roster(id) },{headers:{"Cache-Control":"private, no-store"}}); }
  catch (error) { return handleApiError(error); }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const actor = await requireAdmin(request), { id } = await context.params, body = await jsonBody<{ childId?: string }>(request), childId = requiredText(body.childId, "회원"); const reservation = await reserve(actor, { sessionId: id, childId, bookingType: "regular" }); await audit(request, actor, "admin_add", "reservation", reservation.id, null, reservation); return ok({ reservation }, { status: 201 }); }
  catch (error) { return handleApiError(error); }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAdmin(request), { id } = await context.params;
    const body = await jsonBody<{reservationId:string;action:Mark;targetSessionId?:string}>(request);
    await mark(actor.id,id,requiredText(body.reservationId,"예약"),body.action,body.targetSessionId);
    return ok({roster:await roster(id)});
  } catch (error) { return handleApiError(error); }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try { const actor = await requireAdmin(request), { id } = await context.params, url = new URL(request.url), reservationId = requiredText(url.searchParams.get("reservationId"), "예약"); const row = await one<{ session_id: string }>("SELECT session_id FROM reservations WHERE id=?", reservationId); if (!row || row.session_id !== id) throw new ApiError(404, "예약을 찾을 수 없습니다.", "NOT_FOUND"); const result = await cancelReservation(actor, reservationId); await audit(request, actor, "admin_remove", "reservation", reservationId, null, result); return ok(result); }
  catch (error) { return handleApiError(error); }
}
