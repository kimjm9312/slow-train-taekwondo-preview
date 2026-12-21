import { audit } from "../../../../server/audit";
import { ownsChild, requireAdmin, requireUser } from "../../../../server/auth";
import { many, d1 } from "../../../../server/database";
import { ApiError, handleApiError, jsonBody, ok, requiredText } from "../../../../server/http";
import { endOfMonthIso, newId } from "../../../../server/ids";

export async function GET(request: Request) {
  try { const user = await requireUser(request), url = new URL(request.url), childId = url.searchParams.get("childId"); if (childId && !(await ownsChild(user, childId))) throw new ApiError(403, "보강권을 조회할 권한이 없습니다.", "FORBIDDEN"); if(!childId && user.role!=="admin") throw new ApiError(400,"자녀를 선택해 주세요.");
    const rows=await many(`SELECT t.id,t.child_id AS childId,c.name AS childName,t.source_type AS sourceType,
      CASE WHEN t.status='available' AND julianday(t.expires_at)<julianday('now') THEN 'expired' ELSE t.status END AS status,
      t.expires_at AS expiresAt,t.used_reservation_id AS usedReservationId,t.created_at AS createdAt,
      o.session_date AS originDate,b.session_date AS targetDate,b.start_time AS targetTime,b.status AS targetStatus
      FROM makeup_tickets t JOIN children c ON c.id=t.child_id
      LEFT JOIN absences a ON t.source_type='absence' AND a.id=t.source_id
      LEFT JOIN reservations o ON o.id=COALESCE(a.reservation_id,CASE WHEN t.source_type='center_cancel' THEN t.source_id END)
      LEFT JOIN reservations b ON b.id=t.used_reservation_id
      WHERE (? IS NULL OR t.child_id=?) ORDER BY t.created_at DESC`,childId,childId);
    return ok({ tickets: rows }); }
  catch (error) { return handleApiError(error); }
}

export async function POST(request: Request) {
  try { const actor = await requireAdmin(request), body = await jsonBody<{ childId?: string; count?: number; expiresAt?: string; reason?: string }>(request), childId = requiredText(body.childId, "회원"), count = Math.max(1, Math.min(20, Number(body.count ?? 1))), expiresAt = body.expiresAt || endOfMonthIso(), ids = Array.from({ length: count }, () => newId("makeup")); if(!Number.isInteger(count)||!(Date.parse(expiresAt)>Date.now())) throw new ApiError(400,"횟수와 기한을 확인해 주세요."); await d1().batch(ids.map((id) => d1().prepare("INSERT INTO makeup_tickets(id,child_id,source_type,source_id,status,expires_at,issued_by) VALUES(?,?,?,?,?,?,?)").bind(id, childId, "admin", body.reason?.trim() || null, "available", expiresAt, actor.id))); await audit(request, actor, "issue", "makeup_ticket", childId, null, { ids, count, expiresAt, reason: body.reason ?? "" }); return ok({ tickets: ids.map((id) => ({ id, childId, status: "available", expiresAt })) }, { status: 201 }); }
  catch (error) { return handleApiError(error); }
}
