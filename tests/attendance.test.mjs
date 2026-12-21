import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Use the actual migrations and SQL offline. D1's batch is a single transaction.
const db = new DatabaseSync(":memory:");
for (const migration of ["0000_spicy_nuke", "0001_attendance"]) {
  db.exec(readFileSync(new URL("../drizzle/" + migration + ".sql", import.meta.url), "utf8"));
}
globalThis.testEnv = { DB: {
  prepare(sql) {
    const statement = db.prepare(sql);
    return { bind(...args) {
      return {
        first: () => statement.get(...args),
        run: () => statement.run(...args),
        all: () => ({ results: statement.all(...args) })
      };
    }};
  },
  batch(steps) {
    db.exec("BEGIN");
    try {
      const result = steps.map(step => step.all());
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers")
      return { shortCircuit:true, url:"data:text/javascript,export const env=globalThis.testEnv" };
    return next(context.parentURL?.endsWith(".ts") && specifier.startsWith(".") ? specifier + ".ts" : specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".ts")) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url),"utf8"),{
      compilerOptions:{ module:ts.ModuleKind.ESNext, target:ts.ScriptTarget.ES2022 }
    }).outputText;
    return {shortCircuit:true, format:"module",source};
  }
});
const { mark, roster } = await import("../server/attendance.ts");
const { replaceFixedSchedule, cancelReservation, reserve } = await import("../server/booking.ts");
const { updateSession } = await import("../server/session-settings.ts");
const { endOfMonthIso } = await import("../server/ids.ts");
const { ageLabel, label } = await import("../shared/attendance.ts");
hooks.deregister();

db.exec(`INSERT INTO users(id,username,password_hash,name,phone,role) VALUES('staff','test','','test','','admin');
  INSERT INTO children(id,parent_id,name,age_group) VALUES('a','staff','A','test'),('b','staff','B','test');
  INSERT INTO class_sessions(id,session_date,start_time,end_time,capacity) VALUES
  ('past','2020-01-01','10:00','11:00',1),('makeup','2020-01-02','10:00','11:00',1),
  ('fixed','2080-01-02','14:00','14:50',1),('other','2080-01-02','15:00','15:50',2);
  INSERT INTO reservations(id,session_id,child_id,session_date,start_time,booking_type,status) VALUES
  ('r','past','a','2020-01-01','10:00','regular','confirmed'),
  ('w','past','b','2020-01-01','10:00','regular','waiting'),
  ('m','makeup','a','2020-01-02','10:00','makeup','confirmed');
  INSERT INTO makeup_tickets(id,child_id,source_type,source_id,status,used_reservation_id,expires_at,issued_by)
  VALUES ('t','a','manual','t','reserved','m','2020-01-31','staff'),
         ('next','b','manual','next','available',NULL,'2080-01-31','staff');`);
const staff = {role:"admin",id:"staff"};
const conflict = {status:409};
const status = id => db.prepare("SELECT status FROM makeup_tickets WHERE id=?").get(id).status;

test("한 번 출석 · 정정 · 지난 결석은 대기 승급 없음",async()=>{
  const act = action=>mark("staff","past","r",action);
  await act("present");
  assert.equal(label((await roster("past"))[0]),"출석 완료");
  await assert.rejects(act("present"),conflict);
  await act("undo");
  await act("absent");
  assert.equal((await roster("past")).find(x=>x.id==="w").status,"waiting");
  await act("undo");
  assert.equal((await roster("past"))[0].status,"confirmed");
});

test("보강은 날짜가 지나도 출석해야 사용, 정정과 재결석은 기존 권만 변경",async()=>{
  const act = action=>mark("staff","makeup","m",action);
  assert.equal(status("t"),"reserved");
  await act("present");
  assert.equal(status("t"),"used");
  await act("undo");
  assert.equal(status("t"),"reserved");
  await assert.rejects(act("pending"),conflict);
  await act("absent");
  assert.equal(status("t"),"expired");
  await act("undo");
  assert.equal(status("t"),"reserved");
});

test("한국 시각의 연도·월말 경계",()=>{
  assert.equal(ageLabel(2018,new Date("2026-12-31T14:59:59Z")),"9세");
  assert.equal(ageLabel(2018,new Date("2026-12-31T15:00:00Z")),"10세");
  assert.equal(endOfMonthIso(new Date("2028-01-31T15:00:00Z")),"2028-02-29T14:59:59.999Z");
});

test("하나의 보강권으로 동시에 두 자리 확보 불가, 취소 후 재예약",async()=>{
  const book = sessionId=>reserve(staff,{sessionId,childId:"b",bookingType:"makeup",makeupTicketId:"next"});
  const outcomes=await Promise.allSettled([book("fixed"),book("other")]);
  assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(outcomes.find(x=>x.status==="rejected").reason.status,409);
  const winner=outcomes.find(x=>x.status==="fulfilled").value;
  await cancelReservation(staff,winner.id);
  assert.equal(status("next"),"available");
  await book("other");
  await assert.rejects(updateSession("other","staff",{sessionDate:"2080-02-05"}),conflict);
  await updateSession("other","staff",{status:"cancelled"});
  assert.equal(status("next"),"available");
});

test("고정 주 2·3회 반복 교체와 중복 방지",async()=>{
  const two={화:"14:00",목:"14:00"};
  const three={월:"15:00",수:"15:00",금:"15:00"};
  for (const plan of [two,three,two,three,two]) {
    await replaceFixedSchedule("a",plan);
    assert.equal((await roster("fixed")).length,plan===two?1:0);
  }
  await assert.rejects(replaceFixedSchedule("b",two),conflict);
  assert.equal((await roster("fixed"))[0].childId,"a");
});
