import express from "express";
import request from "supertest";
import { hashSync } from "bcryptjs";
import { randomBytes } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import { configuredDashboard, dashboard, type ReportData } from "./quality.js";

const origin = "https://giftedntalented.onrender.com";
const password = randomBytes(24).toString("base64url");
const digest = hashSync(password, 10);
const base = "/nova-admin/";
function setup(data: ReportData = { sources: { Live: async () => [] } }) {
  const app = express().set("trust proxy", 1);
  app.use(base, dashboard({ origin, digest, data }));
  const agent = request(app);
  const headers = { Host: new URL(origin).host, "X-Forwarded-Proto": "https", Origin: origin };
  const get = (path: string) => agent.get(base + path).set(headers);
  const signIn = (value = password) => agent.post(base + "login").set(headers).send({ password: value });
  return { agent, headers, get, signIn };
}
describe("Question quality administration", () => {
  it("requires explicit, independent reader configuration", () => {
    expect(configuredDashboard({}, vi.fn())).toBeUndefined();
    const env = { NOVA_QUALITY_DASHBOARD_HASH: digest, NOVA_QUALITY_READER_URL: "postgres://nova_quality_writer:test@localhost/db" };
    expect(configuredDashboard(env, vi.fn())).toBeUndefined();
    env.NOVA_QUALITY_READER_URL = "postgres://nova_quality_reader:test@localhost/db";
    expect(configuredDashboard({ ...env, NOVA_QUALITY_DASHBOARD_HASH:"example" }, vi.fn())).toBeUndefined();
    expect(configuredDashboard(env, vi.fn())).toBeTypeOf("function");
  });
  it("protects both the report and the data before login", async () => {
    const { get, signIn, headers, agent } = setup();
    await get("").expect(200, /Administrator password/);
    await get("index.html").expect(401);
    for (const path of ["sources", "report?source=Live&days=30", "item/example"]) {
      await get("api/" + path).set("X-Report", "local").set("X-Admin-Key","test").expect(401);
    }
    await signIn("reading-code").expect(401);
    await signIn().set("Origin","https://other.test").expect(403);
    await signIn().set("Host","localhost").expect(403);
    await signIn().set("X-Forwarded-Proto","http").expect(403);
    await agent.post(base + "login").set(headers).unset("Origin").send({password}).expect(403);
    await agent.post(base + "login").set(headers).type("json").send("{").expect(400);
    await signIn(password.repeat(40)).expect(413);
    await get("api/sources").set("Sec-Fetch-Site","cross-site").expect(403);
    await get("").set("Sec-Fetch-Site","cross-site").set("Sec-Fetch-Mode","navigate").expect(200);
  });
  it("rate limits failed guesses without exposing the password", async () => {
    const { signIn } = setup();
    for(let i=0;i<5;i++)await signIn("wrong").expect(401);
    await signIn().expect(429);
  });
  it("restricts item details to the current report and authenticated session", async () => {
    const row = {catalog:"fixture", item_id:"nq-ab", revision:1, lang:"en" as const,
      grade:2, challenge:"standard", skill:"Math", correct:"2", incorrect:"1", timeouts:"0", token:"private"};
    const item = {itemId:row.item_id, revision:1, locales:{en:{prompt:"A question"}},answerId:"c02"};
    const release = {ref:{manifestHash:row.catalog},items:new Map([[item.itemId,item]])};
    const {get,signIn} = setup({
      sources:{Live: days => days === 7 ? [] : [row], Down: async () => {throw Error("DB error");}},
      release: () => release as unknown as ReturnType<NonNullable<ReportData["release"]>>,
    });
    const first=(await signIn()).headers["set-cookie"][0].split(";")[0];
    const other=(await signIn()).headers["set-cookie"][0].split(";")[0];
    const report=(query:string)=>get("api/report?"+query).set("Cookie",first);
    const details=(key:string)=>get("api/item/nq-ab").set("Cookie",key);
    await details(first).expect(404);
    const data=await report("source=Live&days=30").expect(200);
    expect(data.body[0]).toMatchObject({prompt:"A question",correct:2});
    expect(data.body[0]).not.toHaveProperty("token");
    await details(first).expect(200);
    await details(other).expect(404);
    await report("source=Live&days=7").expect(200,[]);
    await details(first).expect(404);
    await report("source=Live&days=30").expect(200);
    await report("source=Down&days=30").expect(503);
    await details(first).expect(404);
    await report("source=Live&days=31").expect(400);
    await report("source=constructor&days=30").expect(400);
  });
  it("uses expiring sessions, no public caching, and revokes a copied cookie on logout", async () => {
    const { get, signIn, headers, agent } = setup();
    const response = await signIn().expect(204);
    const cookie = response.headers["set-cookie"][0];
    for(const value of ["Secure","HttpOnly","SameSite=Strict","Path=/nova-admin","Max-Age=900"])expect(cookie).toContain(value);
    const key = cookie.split(";")[0];
    await get("").set("Cookie",key).expect(200,/Question quality/);
    const data = await get("api/sources").set("Cookie",key).expect(200);
    expect(data.body.names).toEqual(["Live"]);
    expect(data.headers["access-control-allow-origin"]).toBeUndefined();
    expect(data.headers["cache-control"]).toBe("no-store");
    await get("api/report?source=Live&days=30").set("Cookie",key).expect(200,[]);
    await agent.post(base + "logout").set(headers).set("Cookie",key).expect(204);
    await get("api/sources").set("Cookie",key).expect(401);
    const second = (await signIn().expect(204)).headers["set-cookie"][0].split(";")[0];
    expect(second).not.toBe(key);
    const spy = vi.spyOn(Date,"now").mockReturnValue(Date.now()+901000);
    try {
      await get("api/sources").set("Cookie",second).expect(401);
    } finally {
      spy.mockRestore();
    }
  });
});
