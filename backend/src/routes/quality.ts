import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import express, { type ErrorRequestHandler, type Router } from "express";
import { compare } from "bcryptjs";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { LoadedRelease } from "../services/nova/catalog-provider.js";
import type { CatalogItem, Locale } from "../services/nova/catalog-release.js";
import { qualityDatabase } from "../services/nova/quality.js";

export const REPORT = "select * from nova_quality.report($1)";
const ui = resolve(import.meta.dirname, "../../scripts/quality/ui");
const icons = resolve(import.meta.dirname, "../../node_modules/lucide-static/icons");
const base = "/nova-admin";
const ttl = 15 * 60 * 1000;
type Row = {
  catalog: string; item_id: string; revision: number; lang: Locale | "unknown";
  grade: number; challenge: string; skill: string;
  correct: string | number; incorrect: string | number; timeouts: string | number;
};
export type ReportData = {
  sources: Record<string, (days: number) => Promise<Row[]> | Row[]>;
  release?: () => LoadedRelease | undefined;
  game?: string;
};
type ReportScope = { observed: Map<string, CatalogItem> };
const newScope = (): ReportScope => ({ observed: new Map() });

function match(release: LoadedRelease | undefined, row: Row) {
  if (release?.ref.manifestHash !== row.catalog) return;
  const item = release.items.get(row.item_id);
  if (item?.revision === row.revision) return item;
}

// Both the offline analyst tool and the owner login authorize requests before this router.
export function reportRoutes({ sources, release, game }: ReportData) {
  const router = express.Router({ caseSensitive: true });
  const offline = newScope();
  router.get("/sources", (_req, res) => res.json({ names: Object.keys(sources), game }));
  router.get("/report", async (req, res) => {
    const { source, days } = req.query;
    if (typeof source !== "string" || !Object.hasOwn(sources, source) ||
        typeof days !== "string" || !["7","30","90"].includes(days)) return res.sendStatus(400);
    const scope: ReportScope = res.locals.scope ?? offline;
    // An overlapping, older query cannot grant access after the newer report starts.
    const observed = new Map<string, CatalogItem>();
    scope.observed = observed;
    try {
      const rows = await sources[source](Number(days));
      const catalog = release?.();
      res.json(rows.map(row => {
        const item = match(catalog, row);
        if (item) observed.set(item.itemId, item);
        return {
          catalog: row.catalog, item_id: row.item_id, revision: row.revision, lang: row.lang,
          grade: row.grade, challenge: row.challenge, skill: row.skill, correct: Number(row.correct),
          incorrect: Number(row.incorrect), timeouts: Number(row.timeouts),
          prompt: row.lang === "unknown" ? undefined : item?.locales[row.lang]?.prompt,
        };
      }));
    } catch {
      res.status(503).json({ error: "Report unavailable" });
    }
  });
  router.get("/item/:id", (req, res) => {
    const scope: ReportScope = res.locals.scope ?? offline;
    const item = scope.observed.get(req.params.id);
    if (!item || release?.()?.items.get(req.params.id) !== item) return res.sendStatus(404);
    res.json({ locales: item.locales, answerId: item.answerId });
  });
  return router;
}

function guardOrigin(router: Router, origin: string) {
  const { host, protocol } = new URL(origin);
  const secure = protocol === "https:";
  if (!secure && !origin.startsWith("http://127.0.0.1:")) throw new Error("HTTPS required");
  router.use(helmet({
    strictTransportSecurity: secure, referrerPolicy: { policy: "no-referrer" },
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], frameAncestors: ["'none'"],
      baseUri: ["'none'"], formAction: ["'self'"], upgradeInsecureRequests: secure ? [] : null,
    } },
  }));
  router.use((req, res, next) => {
    res.set({ "Cache-Control":"no-store", "X-Robots-Tag":"noindex, nofollow" });
    const site = req.get("Sec-Fetch-Site");
    const navigation = req.method === "GET" && req.path === "/" && req.get("Sec-Fetch-Mode") === "navigate";
    if (req.secure !== secure || req.get("Host") !== host ||
        ((req.method === "POST" || req.get("Origin")) && req.get("Origin") !== origin) ||
        (!navigation && site && !["same-origin","none"].includes(site))) return res.sendStatus(403);
    if (req.originalUrl.split("?")[0] === base) return res.redirect(303, base + "/");
    next();
  });
  return secure;
}

export function dashboard({ origin, digest, data }: { origin: string; digest: string; data: ReportData }) {
  const router = express.Router({ caseSensitive: true });
  const secure = guardOrigin(router, origin);
  const cookie = secure ? "__Secure-nova-dq" : "nova-dq-local";
  const options = { secure, httpOnly: true, sameSite: "strict" as const, path: base };
  // One service instance. A restart or credential rotation invalidates every session.
  const sessions = new Map<string, {expires:number; scope:ReportScope}>();
  router.use((req, res, next) => {
    const key = req.get("Cookie")?.split(/;\s*/).find(c => c.startsWith(cookie + "="))?.slice(cookie.length + 1);
    for (const [token, session] of sessions) if (session.expires <= Date.now()) sessions.delete(token);
    const session = key && sessions.get(key);
    if (session) {
      res.locals.key = key;
      res.locals.scope = session.scope;
      res.set("X-Session-Remaining", String(session.expires - Date.now()));
    }
    next();
  });
  const attempts = rateLimit({ windowMs: ttl, limit: 5, skipSuccessfulRequests: true,
    legacyHeaders: false, standardHeaders: "draft-7" });
  router.post("/login", attempts, express.json({ limit: "1kb" }), async (req, res) => {
    const password = req.body?.password;
    if (typeof password !== "string" || Buffer.byteLength(password) > 72 || !await compare(password,digest)) {
      return res.sendStatus(401);
    }
    sessions.delete(res.locals.key);
    if (sessions.size >= 16) sessions.delete(sessions.keys().next().value!);
    const token = randomBytes(32).toString("hex");
    sessions.set(token, {expires:Date.now() + ttl, scope:newScope()});
    res.cookie(cookie, token, { ...options, maxAge: ttl }).status(204).end();
  });
  router.post("/logout", (_req, res) => {
    sessions.delete(res.locals.key);
    res.clearCookie(cookie, options).status(204).end();
  });
  router.get("/", (_req, res) => res.sendFile(res.locals.key ? "index.html" : "login.html", {root:ui}));
  router.use("/icons", express.static(icons, { index:false, redirect:false }));
  for (const file of ["login.js","report.css"]) router.get("/"+file, (_req, res) => res.sendFile(file, {root:ui}));
  router.use((_req, res, next) => res.locals.key ? next() : res.sendStatus(401));
  router.use("/api", reportRoutes(data));
  router.use(express.static(ui, { index:false, redirect:false }));
  router.use((_req, res) => res.sendStatus(404));
  const fail: ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.headersSent) return res.end();
    res.sendStatus(error?.status === 413 ? 413 : 400);
  };
  router.use(fail);
  return router;
}

export function configuredDashboard(env: NodeJS.ProcessEnv, release: () => LoadedRelease | undefined) {
  const digest = env.NOVA_QUALITY_DASHBOARD_HASH;
  if (!digest || !/^\$2[aby]\$1[0-3]\$[./A-Za-z0-9]{53}$/.test(digest)) return;
  try {
    const sql = qualityDatabase(env.NOVA_QUALITY_READER_URL ?? "", "reader");
    return dashboard({
      origin: "https://giftedntalented.onrender.com", digest,
      data: { sources: { Live: days => sql.unsafe<Row[]>(REPORT,[days]) }, release },
    });
  } catch {
    console.warn("nova_quality_dashboard_disabled: check reader configuration");
    return;
  }
}
