import { requireAdmin } from "../../../../../../server/auth";
import { many } from "../../../../../../server/database";
import { handleApiError,ok } from "../../../../../../server/http";

export async function GET(request:Request,context:{params:Promise<{id:string}>}) {
  try {
    await requireAdmin(request);
    const {id}=await context.params;
    return ok({notes:await many(`SELECT n.reservation_id AS id,n.body,r.session_date AS sessionDate,
      r.start_time AS startTime,r.booking_type AS bookingType,u.name AS author
      FROM lesson_notes n JOIN reservations r ON r.id=n.reservation_id JOIN users u ON u.id=n.author_id
      WHERE r.child_id=? ORDER BY r.session_date DESC,r.start_time DESC`,id)},
      {headers:{"Cache-Control":"private, no-store"}});
  } catch(error) {return handleApiError(error);}
}
