import {requireUser} from "../../../../../server/auth";
import { media } from "../../../../../server/database";
import { handleApiError } from "../../../../../server/http";

export async function GET(request: Request, context: { params: Promise<{ key: string[] }> }) {
  try {
    const {key}=await context.params, path=key.join("/").replace(/%2F/gi,"/");
    const personal=path.startsWith("profiles/");
    if(personal){
      const actor=await requireUser(request);
      if(!path.startsWith("profiles/"+actor.id+"/")) return new Response(null,{status:403});
    }else if(!path.startsWith("content/")) return new Response(null,{status:404});
    const object=await media().get(path);
    if (!object) return new Response("Not found", { status: 404 });
    const headers = new Headers(); object.writeHttpMetadata(headers); headers.set("etag", object.httpEtag); headers.set("Cache-Control", personal?"private, no-store":"public, max-age=86400");
    return new Response(object.body, { headers });
  } catch (error) { return handleApiError(error); }
}
