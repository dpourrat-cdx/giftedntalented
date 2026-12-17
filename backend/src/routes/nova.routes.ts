// /api/v2/nova router (US05: /ready and POST /runs). Built by a factory so it
// can be tested in isolation; it is not mounted in app.ts until receipts are
// signed (US07) and the owner enables v2. v1 routes are untouched.
import { randomUUID } from "node:crypto";
import express, { type NextFunction, type Request, type Response, Router } from "express";
import { NovaCatalogUnavailable, type NovaCatalogRegistry } from "../services/nova/catalog-provider.js";
import { GradeError, gradeAnswer } from "../services/nova/grading.js";
import { ReceiptError } from "../services/nova/receipt.js";
import { createRunState, layoutOf, publicQuestion, type RunState } from "../services/nova/selection.js";
import {
  NOVA_MAX_BODY_BYTES,
  NOVA_PROTOCOL,
  type NovaErrorCode,
  novaAnswerRequest,
  novaAnswerResponse,
  novaError,
  novaReadyResponse,
  novaStartRunRequest,
  novaStartRunResponse,
} from "../validators/nova.validators.js";

/**
 * Signs answer-key-free run state into an opaque receipt and verifies it
 * (NovaReceiptCodec). `verify` throws ReceiptError or NovaCatalogUnavailable.
 */
export interface ReceiptCodec {
  sign(state: RunState): Promise<string>;
  verify(receipt: string): Promise<RunState>;
}

export type NovaRouterDeps = {
  registry: NovaCatalogRegistry;
  receipts: ReceiptCodec;
  /** Selection seed key: server-only, separate from the receipt signing key. */
  seedKey: Buffer;
  traceId?: () => string;
  onError?: (code: NovaErrorCode, traceId: string) => void;
};

export function createNovaRouter(deps: NovaRouterDeps): Router {
  const router = Router();
  const traceId = deps.traceId ?? (() => randomUUID());
  const fail = (res: Response, code: NovaErrorCode) => {
    const { status, body } = novaError(code, traceId());
    deps.onError?.(code, body.error.traceId);
    if (code === "NOT_READY") res.set("Retry-After", "30");
    res.status(status).json(body);
  };

  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (deps.registry.state === "disabled") return fail(res, "NOT_READY");
    next();
  });
  router.use(express.json({ limit: NOVA_MAX_BODY_BYTES, strict: true }));

  router.get("/ready", (_req, res) => {
    const body = deps.registry.readyPayload();
    if (!body) return fail(res, "NOT_READY");
    const checked = novaReadyResponse.safeParse(body);
    if (!checked.success) return fail(res, "NOT_READY");
    res.json(checked.data);
  });

  router.post("/runs", async (req, res) => {
    if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA_TYPE");
    const parsed = novaStartRunRequest.safeParse(req.body);
    if (!parsed.success) return fail(res, "INVALID_REQUEST");
    const { runId, release: requested, setup, hints } = parsed.data;
    try {
      const release = deps.registry.forStart({ releaseId: requested.releaseId });
      if (requested.digest !== release.ref.manifestHash) return fail(res, "STALE_RELEASE");
      const state = createRunState(release, runId, setup, hints, deps.seedKey);
      const body = {
        protocol: NOVA_PROTOCOL,
        runId,
        release: { releaseId: release.ref.releaseId, digest: release.ref.manifestHash },
        setup,
        status: "active" as const,
        total: state.slots.length as 8 | 64,
        layout: layoutOf(setup),
        families: state.slots.map(slot => slot.familyId),
        receipt: await deps.receipts.sign(state),
        cursor: 0 as const,
        question: publicQuestion(release, 0, state.slots[0]),
      };
      // Never send a body that breaks the contract (including any disclosure).
      const checked = novaStartRunResponse.safeParse(body);
      if (!checked.success) return fail(res, "INTERNAL");
      res.json(checked.data);
    } catch (error) {
      if (error instanceof NovaCatalogUnavailable) return fail(res, error.code === "STALE_RELEASE" ? "STALE_RELEASE" : "NOT_READY");
      return fail(res, "INTERNAL");
    }
  });

  router.post("/answers", async (req, res) => {
    if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA_TYPE");
    const parsed = novaAnswerRequest.safeParse(req.body);
    if (!parsed.success) return fail(res, "INVALID_REQUEST");
    const { runId, receipt, slot, itemId, revision, choiceId } = parsed.data;
    try {
      const state = await deps.receipts.verify(receipt);
      if (state.runId !== runId) return fail(res, "INVALID_RECEIPT");
      const release = await deps.registry.forResume(state.release.manifestHash);
      const graded = gradeAnswer(release, state, { slot, itemId, revision, choiceId });
      const body = {
        protocol: NOVA_PROTOCOL,
        runId,
        status: graded.status,
        receipt: await deps.receipts.sign(graded.state),
        cursor: graded.cursor,
        accepted: graded.accepted,
        next: graded.next,
        ...(graded.totals ? { totals: graded.totals } : {}),
      };
      const checked = novaAnswerResponse.safeParse(body);
      if (!checked.success) return fail(res, "INTERNAL");
      res.json(checked.data);
    } catch (error) {
      if (error instanceof NovaCatalogUnavailable) return fail(res, error.code);
      if (error instanceof ReceiptError) return fail(res, error.code);
      if (error instanceof GradeError) return fail(res, error.code === "STATE_MISMATCH" ? "INVALID_RECEIPT" : error.code);
      return fail(res, "INTERNAL");
    }
  });

  // Parser errors (oversized or malformed JSON) map to stable codes without detail.
  router.use((error: { status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    if (error?.status === 413) return fail(res, "PAYLOAD_TOO_LARGE");
    if (error?.status === 415) return fail(res, "UNSUPPORTED_MEDIA_TYPE");
    if (error?.status === 400) return fail(res, "INVALID_REQUEST");
    return fail(res, "INTERNAL");
  });

  return router;
}
