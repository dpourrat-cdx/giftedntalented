import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogReader } from "./runtime.js";

const id = "93345e9f-e66d-49d9-9829-195b9f66cf67";
const host = "https://synthetic.supabase.co";
const fixture = {
  SUPABASE_URL: host, NOVA_PUBLISHABLE_KEY: "sb_publishable_synthetic",
  NOVA_READER_ID: id, NOVA_READER_EMAIL: "catalog@example.invalid",
  NOVA_READER_PASSWORD: "fixture-only-not-a-credential-123456",
};
const token = (sub = id, lifetime = 120, role = "authenticated") => {
  const claims = {sub, role, exp: Math.floor(Date.now()/1000) + lifetime, iss: host + "/auth/v1"};
  return "fixture." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".fixture";
};

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe("renewable Nova catalog reader", () => {
  it("rejects partial, mixed, weak or shared credentials before any request", () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    for (const patch of [
      {NOVA_READER_ID: ""}, {NOVA_READER_EMAIL: ""}, {NOVA_READER_PASSWORD: "short"},
      {NOVA_READER_TOKEN: token()}, {SUPABASE_SERVICE_ROLE_KEY: fixture.NOVA_READER_PASSWORD},
      {SUPABASE_URL: "https://example.org"}, {NOVA_READER_ID: "broken"},
    ]) expect(() => catalogReader({...fixture, ...patch})).toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it("shares authentication across concurrent reads and renews only when needed", async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date,"now").mockReturnValue(now);
    let logins = 0;
    const headers: string[] = [];
    const issued: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (String(url) === host + "/auth/v1/token?grant_type=password") {
        logins++;
        expect(init.redirect).toBe("error");
        expect(JSON.parse(String(init.body))).toEqual({email:fixture.NOVA_READER_EMAIL,password:fixture.NOVA_READER_PASSWORD});
        const access = token();
        issued.push("Bearer " + access);
        return Response.json({access_token: access});
      }
      expect(String(url)).toContain(host + "/storage/v1/object/");
      headers.push(new Headers(init.headers).get("authorization")!);
      return new Response("verified");
    });
    const source = catalogReader(fixture).storage.from("synthetic");
    const read = () => source.download("part.json", undefined, {signal: new AbortController().signal}).asStream();
    for (const result of await Promise.all([read(), read(), read()])) expect(result.error).toBeNull();
    clock.mockReturnValue(now + 15000);
    expect((await read()).error).toBeNull();
    expect(logins).toBe(1);
    clock.mockReturnValue(now + 100000);
    expect((await read()).error).toBeNull();
    expect(logins).toBe(2);
    expect(headers).toEqual([issued[0],issued[0],issued[0],issued[0],issued[1]]);
  });

  it("does not authenticate writes even if the underlying SDK exposes them", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const bucket = catalogReader(fixture).storage.from("synthetic") as unknown as {
      upload: (name: string, data: string) => Promise<{error:unknown}>;
    };
    const result = await bucket.upload("test.json", "{}").catch(error => ({error}));
    expect(result.error).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });

  it("invalidates a revoked session before the next registry retry", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({access_token:token()}))
      .mockResolvedValueOnce(Response.json({message:"expired"},{status:401}))
      .mockResolvedValueOnce(Response.json({access_token:token(id,240)}))
      .mockResolvedValueOnce(new Response("verified"));
    vi.stubGlobal("fetch",request);
    const source = catalogReader(fixture).storage.from("synthetic");
    const read = () => source.download("part.json", undefined, {signal:new AbortController().signal}).asStream();
    expect((await read()).error).toBeTruthy();
    expect((await read()).error).toBeNull();
    expect(request.mock.calls.map(c=>String(c[0])).filter(path=>path.includes("/auth/"))).toHaveLength(2);
  });

  it("recovers on a later attempt but never forwards a rejected token to Storage", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({message:"private upstream error"},{status:503}))
      .mockResolvedValueOnce(Response.json({access_token:token("wrong")}))
      .mockResolvedValueOnce(Response.json({access_token:token(id,-5)}))
      .mockResolvedValueOnce(Response.json({access_token:token(id,120,"service_role")}))
      .mockResolvedValueOnce(Response.json({access_token:token()}))
      .mockResolvedValueOnce(new Response("verified"));
    vi.stubGlobal("fetch",request);
    const source = catalogReader(fixture).storage.from("synthetic");
    const read = () => source.download("part.json", undefined, {signal:new AbortController().signal}).asStream();
    for (let i=0; i<4; i++) {
      const result = await Promise.resolve(read()).catch(error=>({data:null,error}));
      expect(result.data).toBeNull();
      expect(String(result.error)).not.toMatch(/private upstream|fixture-only|Bearer/);
    }
    expect((await read()).error).toBeNull();
    expect(request.mock.calls.map(c=>String(c[0])).filter(path=>path.includes("/storage/"))).toHaveLength(1);
  });
});
