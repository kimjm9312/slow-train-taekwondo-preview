import assert from "node:assert/strict";

const base = process.env.TEST_BASE_URL || "http://localhost:3000";
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);

async function login(username, password) {
  const response = await fetch(`${base}/api/v1/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) });
  assert.equal(response.status, 200, `login ${username}`);
  const body = await response.json(), cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie); assert.ok(body.sessionToken); return { cookie, body };
}

async function call(cookie, path, init = {}, expected = 200) {
  const headers = new Headers(init.headers); headers.set("cookie", cookie); if (init.body) headers.set("content-type", "application/json");
  const response = await fetch(`${base}${path}`, { ...init, headers });
  const body = response.status === 204 ? null : await response.json();
  assert.equal(response.status, expected, `${init.method || "GET"} ${path}: ${JSON.stringify(body)}`); return body;
}

const parent = await login("slowtrain_parent", "1234");
const parentSession = await call(parent.cookie, "/api/v1/auth/session");
assert.equal(parentSession.user.role, "parent"); assert.ok(parentSession.children.some(c=>c.id==="child_hajun"));
const bearerSession = await fetch(`${base}/api/v1/auth/session`, { headers: { authorization: `Bearer ${parent.body.sessionToken}` } });
assert.equal(bearerSession.status, 200, "mobile bearer session");
await call(parent.cookie, "/api/v1/admin/users", {}, 403);
const parentThreads = await call(parent.cookie, "/api/v1/chat/threads"), parentThread = parentThreads.threads[0];
await call(parent.cookie, `/api/v1/chat/threads/${parentThread.id}/messages`, { method: "POST", body: JSON.stringify({ message: `통합 검증 ${Date.now()}` }) }, 201);

const from = new Date().toISOString().slice(0, 10), to = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
const schedule = await call(parent.cookie, `/api/v1/sessions?from=${from}&to=${to}&childId=${"child_hajun"}`);
const futureSession = schedule.sessions.find((item) => !item.myStatus &&  new Date(`${item.sessionDate}T${item.startTime}:00+09:00`).getTime() > Date.now() + 4 * 3600000);
assert.ok(futureSession, "seeded future class exists");
const reservation = await call(parent.cookie, "/api/v1/reservations", { method: "POST", body: JSON.stringify({ sessionId: futureSession.id, childId: "child_hajun", bookingType: "regular" }) }, 201);
assert.equal(reservation.reservation.status, "confirmed");
const cancelled=await call(parent.cookie, `/api/v1/reservations/${reservation.reservation.id}`, { method: "DELETE" });
assert.equal("promotedChildId" in cancelled,false);

const admin = await login("admin", "1234");
const trialResponse = await fetch(`${base}/api/v1/trials`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ parentName: "검증 보호자", phone: "010-9999-9999", childName: "검증 아동", childAgeGroup: "초등 3·4학년" }) });
assert.equal(trialResponse.status, 201); const trial = (await trialResponse.json()).application;
await call(admin.cookie, `/api/v1/trials/${trial.id}`, { method: "PATCH", body: JSON.stringify({ status: "contacted" }) });
await call(admin.cookie, `/api/v1/trials/${trial.id}`, { method: "DELETE" }, 204);
const users = await call(admin.cookie, "/api/v1/admin/users"), parentUser = users.users.find((item) => item.username === "slowtrain_parent");
assert.ok(parentUser);
const nonce = Date.now();
const children = [];
for (const name of ["동시신청A", "동시신청B", "동시신청C"]) {
  const created = await call(admin.cookie, "/api/v1/children", { method: "POST", body: JSON.stringify({ parentId: parentUser.id, name: `${name}${nonce}`, ageGroup: "초등 3·4학년" }) }, 201);
  children.push(created.child);
}
const testDate = new Date(Date.now() + (60+Math.floor(Math.random()*10000)) * 86400000).toISOString().slice(0, 10);
const classResult = await call(admin.cookie, "/api/v1/sessions", { method: "POST", body: JSON.stringify({ sessionDate: testDate, startTime: "20:30", endTime: "21:30", title: "동시성 검증", capacity: 1, waitCapacity: 1 }) }, 201);
const bookingRequest = (childId) => call(admin.cookie, "/api/v1/reservations", { method: "POST", body: JSON.stringify({ sessionId: classResult.session.id, childId, bookingType: "regular" }) }, 201);
const concurrent = await Promise.all([bookingRequest(children[0].id), bookingRequest(children[1].id)]);
assert.deepEqual(concurrent.map((item) => item.reservation.status).sort(), ["confirmed", "waiting"]);
await call(admin.cookie, "/api/v1/reservations", { method: "POST", body: JSON.stringify({ sessionId: classResult.session.id, childId: children[2].id, bookingType: "regular" }) }, 409);
const rosterBefore = await call(admin.cookie, `/api/v1/sessions/${classResult.session.id}/roster`), confirmed = rosterBefore.roster.find((item) => item.status === "confirmed");
await call(admin.cookie, `/api/v1/sessions/${classResult.session.id}/roster?reservationId=${confirmed.id}`, { method: "DELETE" });
const rosterAfter = await call(admin.cookie, `/api/v1/sessions/${classResult.session.id}/roster`);
assert.equal(rosterAfter.roster.filter((item) => item.status === "confirmed").length, 1, "waiting member promoted");

const notice = await call(admin.cookie, "/api/v1/content/notices", { method: "POST", body: JSON.stringify({ category: "검증", title: `CRUD ${nonce}`, content: "추가 검증" }) }, 201);
const updated = await call(admin.cookie, `/api/v1/content/notices/${notice.item.id}`, { method: "PATCH", body: JSON.stringify({ title: `CRUD 수정 ${nonce}` }) });
assert.equal(updated.item.title, `CRUD 수정 ${nonce}`);
await call(admin.cookie, `/api/v1/content/notices/${notice.item.id}`, { method: "DELETE" }, 204);
await call(admin.cookie, `/api/v1/sessions/${classResult.session.id}`, { method: "DELETE" }, 409);
for (const child of children) await call(admin.cookie, `/api/v1/children/${child.id}`, { method: "DELETE" });
const audit = await call(admin.cookie, "/api/v1/admin/audit-logs"); assert.ok(audit.logs.length > 0);

console.log("PASS cookie/bearer auth, role denial, chat, trials, database CRUD, booking/cancel, concurrency capacity, waitlist promotion, audit log");
// Real local D1 only. Synthetic data, no SMS or other external calls.
const send=(path,payload,expected=200,method="POST",cookie=admin.cookie)=>
  call(cookie,"/api/v1/"+path,{method,body:JSON.stringify(payload)},expected);
const people=[];
for(let i=0;i<10;i++){
  const {child}=await send("children",{parentId:parentUser.id,name:"검증"+i,ageGroup:"테스트",birthYear:2018},201);
  people.push(child.id);
}
const isoMonth=new Date(Date.now()+32400000);
const later=new Date(Date.UTC(isoMonth.getUTCFullYear(),isoMonth.getUTCMonth()+1,1+Math.floor(Math.random()*25))).toISOString().slice(0,10);
const make=async(day,time,capacity=6,end="23:59")=>(await send("sessions",{sessionDate:day,startTime:time,endTime:end,title:"출결 검증",capacity,waitCapacity:1},201)).session.id;
const list=async id=>(await call(admin.cookie,"/api/v1/sessions/"+id+"/roster")).roster;
const change=(id,reservationId,action,targetSessionId,status=200)=>send("sessions/"+id+"/roster",{reservationId,action,targetSessionId},status,"PATCH");
const join=async(sessionId,childId,status=201,extra={})=>(await send("reservations",{sessionId,childId,...extra},status)).reservation;
const seq=Number(String(nonce).slice(-5))%55;
const minute=String(seq).padStart(2,"0");
const empty=await make(later,"06:"+minute);
await call(admin.cookie,"/api/v1/sessions/"+empty,{method:"DELETE"},204);
const src=await make(later,"07:"+minute),dst=await make(later,"08:"+minute,1);
const src1=await join(src,people[0]);
await change(src,src1.id,"pending");
await change(src,src1.id,"pending",undefined,409);
await change(src,src1.id,"schedule",dst);
const target=(await list(dst))[0];
assert.equal(target.bookingType,"makeup");
assert.equal(target.originDate,later);
assert.equal(target.birthYear,2018);
assert.equal((await list(src))[0].targetTime,"08:"+minute);
await change(src,src1.id,"schedule",dst,409);
const src2=await join(src,people[1]);
await change(src,src2.id,"schedule",dst,409);
assert.equal((await list(src)).find(r=>r.id===src2.id).status,"confirmed","full class rolls back absence");
const notesPath="sessions/"+src+"/notes";
await send(notesPath,{reservationId:src2.id,body:"테스트 1",version:0},200,"PUT");
await send(notesPath,{reservationId:src2.id,body:"테스트 2",version:1},200,"PUT");
await send(notesPath,{reservationId:src2.id,body:"이전 버전",version:1},409,"PUT");
const history="/api/v1/children/"+people[1]+"/notes";
await call(parent.cookie,history,{},403);
assert.equal((await call(admin.cookie,history)).notes[0].body,"테스트 2");
await send(notesPath,{reservationId:src2.id,version:2},200,"DELETE");
assert.equal((await call(admin.cookie,history)).notes.length,0);
const bulk=await make(later,"09:"+minute);
const statuses=await Promise.all(people.slice(2).map(async childId=>(await fetch(base+"/api/v1/reservations",{method:"POST",headers:{cookie:admin.cookie,"content-type":"application/json"},body:JSON.stringify({childId,sessionId:bulk})})).status));
assert.equal(statuses.filter(x=>x===201).length,7);
assert.equal(statuses.filter(x=>x===409).length,1);
assert.equal((await list(bulk)).filter(x=>x.status==="confirmed").length,6);
assert.equal((await list(bulk)).filter(x=>x.status==="waiting").length,1);
await send("sessions/"+bulk,{capacity:5},409,"PATCH");
await send("sessions/"+bulk,{capacity:7},200,"PATCH");
assert.equal((await list(bulk)).filter(x=>x.status==="confirmed").length,7);
await send("sessions/"+bulk,{endTime:"06:00"},400,"PATCH");
console.log("PASS origin, ticket lifecycle, rollback, private memo CRUD, version conflicts, 6+1, capacity increase");
