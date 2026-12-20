import { d1 } from "./database";
import { ApiError } from "./http";
import { newId } from "./ids";

export function stmt(sql: string, ...args: unknown[]) {
  return d1().prepare(sql).bind(...args);
}

// Assert inside the same transaction, not between two awaited writes.
export function guard(predicate: string, ...args: unknown[]) {
  return stmt("INSERT INTO write_guards(condition) SELECT NULL WHERE NOT COALESCE((" + predicate + "),0)", ...args);
}

export const changed = () => guard("changes() = 1");

export function logAction(actor: string, action: string, resource: string, id: string) {
  return stmt("INSERT INTO audit_logs(id,actor_id,action,resource,resource_id) VALUES(?,?,?,?,?)",
    newId("log"), actor, action, resource, id);
}

export async function atomic(statements: D1PreparedStatement[], message = "다른 변경이 있거나 자리가 없습니다. 명단을 다시 확인해 주세요.") {
  try {
    return await d1().batch(statements);
  } catch (error) {
    if (/CONSTRAINT|write_guards|UNIQUE constraint/i.test(String(error))) {
      throw new ApiError(409, message, "WRITE_CONFLICT");
    }
    throw error;
  }
}
