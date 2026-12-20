// Mount /api/v2/nova ahead of the global v1 CORS and JSON handlers (US18).
//
// - CORS: exact allowed origins only, no credentials, Vary: Origin, preflight
//   answered here so the v1 handler never sees v2 traffic; Retry-After exposed.
// - Separate per-route budgets for starts, answers, resumes, timeouts and
//   legacy imports, sized for a classroom behind one address (30 children
//   answering every 3-5 s). Limits never apply to v1.
// - Without router dependencies (v2 disabled), every v2 path answers 503
//   NOT_READY with the same CORS policy; v1 is unaffected.
import cors from "cors";
import express, { type Express, type RequestHandler, type ErrorRequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { logger } from "../config/logger.js";
import { createNovaRouter, type NovaRouterDeps } from "./nova.routes.js";
import { NOVA_BASE_PATH, novaError } from "../validators/nova.validators.js";

export type NovaLimits = { windowMs: number; runs: number; answers: number; resume: number; timeout: number; legacy: number };
export const DEFAULT_NOVA_LIMITS: NovaLimits = { windowMs: 60_000, runs: 120, answers: 1_200, resume: 240, timeout: 120, legacy: 60 };
export const DEFAULT_NOVA_ORIGINS = ["https://dpourrat-cdx.github.io"] as const;

export function novaCors(origins: readonly string[]): RequestHandler {
  const allowed = new Set(origins);
  return cors({
    // Unknown origins get no CORS headers (the browser blocks them); no error body echo.
    origin: (origin, callback) => callback(null, origin !== undefined && allowed.has(origin)),
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Content-Language"],
    exposedHeaders: ["Retry-After"],
    credentials: false,
    maxAge: 600,
    optionsSuccessStatus: 204,
  });
}

function limiter(name: string, windowMs: number, max: number, traceId: () => string): RequestHandler {
  return rateLimit({
    windowMs, limit: max, standardHeaders: "draft-7", legacyHeaders: false,
    handler(_request, response) {
      const { status, body } = novaError("RATE_LIMITED", traceId());
      logger.warn({ event: "nova_rate_limited", limiter: name, traceId: body.error.traceId }, "Nova rate limit");
      response.set("Retry-After", String(Math.ceil(windowMs / 1000)));
      response.status(status).json(body);
    },
  });
}

export type MountOptions = {
  deps?: NovaRouterDeps | null;
  origins?: readonly string[];
  limits?: NovaLimits;
  traceId?: () => string;
};

export function mountNova(app: Express, options: MountOptions = {}) {
  const traceId = options.traceId ?? (() => randomUUID());
  const limits = options.limits ?? DEFAULT_NOVA_LIMITS;
  const v2 = express.Router();
  v2.use((_req, res, next) => {
    res.set("Cache-Control", "no-store").vary("Origin");
    next();
  });
  v2.use(novaCors(options.origins ?? DEFAULT_NOVA_ORIGINS));
  v2.post("/runs", limiter("runs", limits.windowMs, limits.runs, traceId));
  v2.post("/answers", limiter("answers", limits.windowMs, limits.answers, traceId));
  v2.post("/resume", limiter("resume", limits.windowMs, limits.resume, traceId));
  v2.post("/timeout", limiter("timeout", limits.windowMs, limits.timeout, traceId));
  v2.post("/resume-legacy", limiter("legacy", limits.windowMs, limits.legacy, traceId));
  if (options.deps) {
    v2.use(createNovaRouter({
      traceId,
      // B4: an error leaves a stable code and trace ID in the server log, nothing else.
      onError: (code, id) => logger.warn({ event: "nova_error", code, traceId: id }, "Nova request failed"),
      ...options.deps,
    }));
  } else {
    v2.use((_request, response) => {
      const { status, body } = novaError("NOT_READY", traceId());
      response.set("Cache-Control", "no-store").set("Retry-After", "30").status(status).json(body);
    });
  }
  v2.use((_req, res) => { res.status(404).end(); });
  const failClosed: ErrorRequestHandler = (_error, _req, res, _next) => {
    if (res.headersSent) return res.end();
    const { status, body } = novaError("INTERNAL", traceId());
    logger.error({ event: "nova_error", code: "INTERNAL", traceId: body.error.traceId }, "Nova request failed");
    res.status(status).json(body);
  };
  v2.use(failClosed);
  app.use(NOVA_BASE_PATH, v2);
}
