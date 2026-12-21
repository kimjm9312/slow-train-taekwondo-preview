import { requireAdmin } from "../../../../../../server/auth";
import { saveNote } from "../../../../../../server/attendance";
import { handleApiError,jsonBody,ok,requiredText } from "../../../../../../server/http";

type Context = { params:Promise<{id:string}> };
async function write(request:Request,context:Context) {
  try {
    const actor=await requireAdmin(request),{id}=await context.params;
    const {reservationId,body,version}=await jsonBody<{reservationId:string;body:string;version:number}>(request);
    await saveNote(actor.id,id,requiredText(reservationId,"예약"),request.method==="DELETE"?null:requiredText(body,"메모"),version);
    return ok({saved:true});
  } catch(error) { return handleApiError(error); }
}
export async function PUT(request:Request,context:Context){return write(request,context);}
export async function DELETE(request:Request,context:Context){return write(request,context);}
