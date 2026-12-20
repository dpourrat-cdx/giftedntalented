import test from "node:test";
import assert from "node:assert/strict";
import { prepare, filtered, summary, csv, comparison, assess } from "./ui/metrics.mjs";
import { serveReport } from "./serve.mjs";

const sample = {
  catalog:"a".repeat(64), item_id:"nq-sample", revision:1, lang:"en", grade:2, skill:"Math",
  challenge:"standard", correct:7, incorrect:13, timeouts:3, prompt:"Which number?",
};
const row = fields => prepare({ ...sample, ...fields });

test("even demo links are unique per session and reject the old shared key", async t => {
  const start = () => serveReport({ port: 0, game: "http://127.0.0.1:4210/", sources: {} });
  const first = await start();
  t.after(first.close);
  const second = await start();
  t.after(second.close);
  const {origin,hash} = new URL(first.url);
  assert.match(hash,/^#[a-f0-9]{48}$/);
  for (const key of ["local",new URL(second.url).hash.slice(1)]) {
    assert.equal((await fetch(origin+"/api/sources",{headers:{"X-Report":key}})).status,403);
  }
});

test("flags at 20 answers, never uses timeouts as wrong answers, and weights totals", () => {
  assert.equal(row({}).status,"review");
  assert.equal(row({correct:8,incorrect:12}).status,"normal");
  assert.equal(row({incorrect:12,timeouts:100}).status,"small");
  assert.equal(row({correct:0,incorrect:0}).rate,null);
  assert.deepEqual(summary([row({}),row({correct:5,incorrect:5})]),
    { count:"2",answers:"30",percent:"40%",timeouts:"6",flagged:"1" });
  assert.equal(summary([row({correct:0,incorrect:0})]).percent,"N/A");
});
test("language gaps require 20 answers per version and at least 25 percentage points",()=>{
  const english={...sample,correct:16,incorrect:4};
  const french={...sample,lang:"fr",correct:11,incorrect:9};
  const spanish={...sample,lang:"es",correct:13,incorrect:7};
  const rows=assess([english,french,spanish]);
  assert.equal(summary(rows).flagged,"1");
  assert.equal(rows[1].status,"review");
  assert.deepEqual(rows[1].gap,{lang:"en",points:25});
  assert.equal(rows[2].status,"normal");
  assert.equal(filtered(rows,{query:"",sort:"gap",filters:{}})[0].lang,"fr");
  assert.match(csv(rows),/"en","25","review"/);
  for (const changes of [{revision:2},{item_id:"nq-other"},{catalog:"b".repeat(64)},
    {lang:"unknown"},{lang:"fr"},{incorrect:3},{correct:15,incorrect:5}]) {
    assert.equal(assess([{...english,...changes},french])[1].status,"normal");
  }
  assert.equal(assess([english,{...french,correct:10}])[1].status,"small");
});
test("separates catalogs, skills, grades, languages and difficulty when comparing", () => {
  const target=row({});
  const peers=[target,row({revision:2}),row({item_id:"nq-peer"})];
  for(const fields of [{grade:1},{skill:"Logic"},{challenge:"advanced"},{lang:"fr"},{catalog:"b".repeat(64)}]) {
    peers.push(row({item_id:"nq-other",correct:100,...fields}));
  }
  assert.deepEqual(comparison(peers,target),{rate:"35%",count:20});
  assert.equal(comparison([target,row({item_id:"nq-other",incorrect:1})],target),null);
});
test("filters and sorts all rows, exports counters without content", () => {
  const rows=[row({correct:20}),row({correct:5,incorrect:15}),row({grade:1}),row({lang:"es"}),row({correct:0,incorrect:0})];
  const options={query:"NUMBER",sort:"priority",filters:{grade:"2",lang:"en",challenge:"standard",skill:"Math"}};
  const found=filtered(rows,options);
  assert.deepEqual(found,[rows[1],rows[0],rows[4]]);
  assert.deepEqual(filtered(rows,{...options,sort:"high",query:"nq-sample"}),[rows[0],rows[1],rows[4]]);
  assert.equal(csv(found).split("\r\n").length,4);
  assert(!csv(found).includes("Which number?"));
});
test("local report requires its capability; never serve an unobserved or mismatched key", async t => {
  const release={ref:{manifestHash:sample.catalog},items:new Map([[sample.item_id,{
    itemId:sample.item_id,revision:1,locales:{en:{prompt:sample.prompt}},answerId:"c01",
  }]])};
  const {url,close}=await serveReport({port:0,release,sources:{Live:async days=>{
    if(days===7)throw Error("secret failure");
    const {prompt,...data}=sample;
    return [{...data,revision:days===30?1:2}];
  }}});
  t.after(close);
  const {origin,hash}=new URL(url);
  const api=origin+"/api/";
  const headers={"X-Report":hash.slice(1)};
  const get=path=>fetch(api+path,{headers});
  assert.equal((await fetch(api+"sources")).status,403);
  assert.equal((await fetch(origin+"/API/report?source=Live&days=30")).status,404);
  assert.equal((await fetch(origin+"/api/report?source=Live&days=30")).status,403);
  assert.equal((await fetch(api+"sources",{headers:{"X-Report":"local"}})).status,403);
  assert.equal((await fetch(api+"sources",{headers:{...headers,Origin:"https://example.org"}})).status,403);
  assert.equal((await get("item/nq-sample")).status,404);
  assert.equal((await get("report?source=Live&days=31")).status,400);
  assert.equal((await get("report?source=__proto__&days=30")).status,400);
  const failure=await get("report?source=Live&days=7");
  assert.equal(failure.status,503);
  assert(!((await failure.text()).includes("secret")));
  assert.equal((await (await get("report?source=Live&days=90")).json())[0].prompt,undefined);
  assert.equal((await get("item/nq-sample")).status,404);
  const result=await get("report?source=Live&days=30");
  assert.equal(result.headers.get("cache-control"),"no-store");
  assert.deepEqual((await result.json())[0],sample);
  assert.equal((await (await get("item/nq-sample")).json()).answerId,"c01");
});
