import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

// The built worker imports Cloudflare bindings; check rendered output via a running local worker.
test("the local web entry point renders the server app, not the static demo",{
  skip:!process.env.TEST_BASE_URL
},async()=>{
  assert.match(process.env.TEST_BASE_URL,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const response=await fetch(process.env.TEST_BASE_URL,{headers:{accept:"text/html"},redirect:"error"});
  assert.equal(response.status,200);
  const html=await response.text();
  assert.match(html,/차근차근 준비하고 있습니다/);
  assert.match(html,/슬로우 트레인 태권도/);
  assert.doesNotMatch(html,/id="memberProfile"/);
});

test("production client excludes the local test account",async()=>{
  const root=new URL("../dist/client/assets/",import.meta.url);
  const files=(await readdir(root)).filter(file=>file.endsWith(".js"));
  assert.ok(files.length);
  for(const file of files){
    const content=await readFile(new URL(file,root),"utf8");
    assert.doesNotMatch(content,/slowtrain_parent/,file);
  }
});
