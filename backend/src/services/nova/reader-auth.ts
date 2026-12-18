import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { StorageClient } from "./catalog-provider.js";

const credentials = z.object({
  NOVA_READER_ID: z.uuid(),
  NOVA_READER_EMAIL: z.email(),
  NOVA_READER_PASSWORD: z.string().min(32),
  NOVA_READER_TOKEN: z.never().optional(),
});

type Ticket = { token: string; expires: number };
const margin = 60000;

async function signIn(url: string, key: string, account: z.infer<typeof credentials>): Promise<Ticket> {
  try {
    const response = await fetch(url + "/auth/v1/token?grant_type=password", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ email: account.NOVA_READER_EMAIL, password: account.NOVA_READER_PASSWORD }),
    });
    if (!response.ok) throw new Error("Sign-in rejected");
    const { access_token: token } = await response.json();
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error("Invalid access token");
    // Storage verifies the signature and enforces the separate exact-path RLS policy.
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (claims.iss !== url + "/auth/v1" || claims.sub !== account.NOVA_READER_ID ||
        claims.role !== "authenticated" || !Number.isSafeInteger(claims.exp) ||
        claims.exp * 1000 <= Date.now() + margin) throw new Error("Invalid reader claims");
    return { token, expires: claims.exp * 1000 };
  } catch {
    throw new Error("Catalog reader sign-in failed");
  }
}

// Authenticate only on a catalog read. A cold boot or delayed retry cannot depend
// on a refresh token from a previous instance. Never persist the Auth response.
export function renewableReader(url: string, key: string, env: Record<string, string | undefined>): StorageClient {
  const parsed = credentials.safeParse(env);
  if (!parsed.success || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
      parsed.data.NOVA_READER_PASSWORD === env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Invalid dedicated reader configuration");
  }
  const account = parsed.data;
  let cached: Ticket | undefined;
  let pending: Promise<Ticket> | undefined;
  async function ticket() {
    if (cached && cached.expires > Date.now() + margin) return cached;
    pending ??= signIn(url, key, account).finally(() => { pending = undefined; });
    cached = await pending;
    return cached;
  }
  const download: typeof fetch = async (input, init) => {
    const target = input instanceof Request ? input.url : input.toString();
    if (!target.startsWith(url + "/storage/v1/object/") || init?.method !== "GET") {
      throw new Error("Unexpected catalog operation");
    }
    const current = await ticket();
    const headers = new Headers(init.headers);
    headers.set("authorization", "Bearer " + current.token);
    const result = await fetch(input, { ...init, headers, redirect: "error" });
    if (result.status === 401 && cached === current) cached = undefined;
    return result;
  };
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: download },
  });
}
