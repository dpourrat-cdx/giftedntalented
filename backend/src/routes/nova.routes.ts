// Isolated guest router (US05-US09). Enabled only with configured dependencies. v1 routes are untouched.
import { randomUUID } from "node:crypto";
import express, { type NextFunction, type Request, type Response, Router } from "express";
import { NovaCatalogUnavailable, type NovaCatalogRegistry } from "../services/nova/catalog-provider.js";
import { PUBLIC_V33 } from "../services/nova/catalog-release.js";
import { GradeError, gradeAnswer } from "../services/nova/grading.js";
import { observe, type QualityWriter } from "../services/nova/quality.js";
import { ReceiptError } from "../services/nova/receipt.js";
import { resumeView, timeoutRun } from "../services/nova/resume.js";
import { LegacyError, importLegacy } from "../services/nova/legacy.js";
import { createRunState, layoutOf, publicQuestion, type RunState } from "../services/nova/selection.js";
import {
  NOVA_MAX_BODY_BYTES,
  NOVA_PROTOCOL,
  NOVA_TIMED_FULL_MS,
  type NovaErrorCode,
  novaAnswerRequest,
  novaAnswerResponse,
  novaError,
  novaLegacyResumeRequest,
  novaLegacyResumeResponse,
  novaReadyResponse,
  novaResumeRequest,
  novaResumeResponse,
  novaStartRunRequest,
  novaTimeoutRequest,
  novaTimeoutResponse,
  novaStartRunResponse,
} from "../validators/nova.validators.js";

/**
 * Signs answer-key-free run state into an opaque receipt and verifies it
 * (NovaReceiptCodec). `verify` throws ReceiptError or NovaCatalogUnavailable.
 */
export interface ReceiptCodec {
  sign(state: RunState): Promise<string>;
  verify(receipt: string): Promise<RunState>;
  /** Optional: re-sign a receipt from a retained key on resume. */
  refresh?(receipt: string, state: RunState): Promise<string>;
}

export type NovaRouterDeps = {
  registry: NovaCatalogRegistry;
  receipts: ReceiptCodec;
  quality?: QualityWriter;
  /** Selection seed key: server-only, separate from the receipt signing key. */
  seedKey: Buffer;
  traceId?: () => string;
  onError?: (code: NovaErrorCode, traceId: string) => void;
  /** Clock for run start and the timeout bound (tests inject one). */
  now?: () => number;
  /**
   * Manifests whose answers are already public (owner-accepted B2 exception):
   * only these may time out before the 32-minute wall-clock bound.
   */
  publicReleases?: ReadonlySet<string>;
};

export function createNovaRouter(deps: NovaRouterDeps): Router {
  const router = Router();
  const now = deps.now ?? (() => Date.now());
  const publicReleases = deps.publicReleases ?? new Set(PUBLIC_V33);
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
    const { runId, release: requested, setup, hints, chapterSize } = parsed.data;
    try {
      const release = deps.registry.forStart({ releaseId: requested.releaseId });
      if (requested.digest !== release.ref.manifestHash) return fail(res, "STALE_RELEASE");
      const state = { ...createRunState(release, runId, setup, hints, deps.seedKey, chapterSize), startedAt: now() };
      const body = {
        protocol: NOVA_PROTOCOL,
        runId,
        release: { releaseId: release.ref.releaseId, digest: release.ref.manifestHash },
        setup,
        status: "active" as const,
        total: state.slots.length,
        layout: layoutOf(state),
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
      return failKnown(res, error);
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
        ...(state.setup.focus === undefined ? {} : { setup: state.setup }),
        receipt: await deps.receipts.sign(graded.state),
        cursor: graded.cursor,
        accepted: graded.accepted,
        next: graded.next,
        ...(graded.totals ? { totals: graded.totals } : {}),
      };
      const checked = novaAnswerResponse.safeParse(body);
      if (!checked.success) return fail(res, "INTERNAL");
      res.json(checked.data);
      observe(deps.quality, state, graded.accepted.correct ? "correct" : "incorrect",
        release.manifest.locales, req.get("Content-Language"));
    } catch (error) {
      return failKnown(res, error);
    }
  });

  const failKnown = (res: Response, error: unknown) => {
    if (error instanceof NovaCatalogUnavailable) return fail(res, error.code);
    if (error instanceof ReceiptError) return fail(res, error.code);
    if (error instanceof LegacyError) return fail(res, error.code);
    if (error instanceof GradeError) {
      if (error.code === "STATE_MISMATCH") return fail(res, "INVALID_RECEIPT");
      if (error.code === "NOT_TIMED") return fail(res, "INVALID_REQUEST");
      return fail(res, error.code);
    }
    return fail(res, "INTERNAL");
  };

  router.post("/resume", async (req, res) => {
    if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA_TYPE");
    const parsed = novaResumeRequest.safeParse(req.body);
    if (!parsed.success) return fail(res, "INVALID_REQUEST");
    try {
      const state = await deps.receipts.verify(parsed.data.receipt);
      const release = await deps.registry.forResume(state.release.manifestHash);
      const receipt = deps.receipts.refresh ? await deps.receipts.refresh(parsed.data.receipt, state) : parsed.data.receipt;
      const checked = novaResumeResponse.safeParse({ protocol: NOVA_PROTOCOL, ...resumeView(release, state), receipt });
      if (!checked.success) return fail(res, "INTERNAL");
      res.json(checked.data);
    } catch (error) {
      return failKnown(res, error);
    }
  });

  router.post("/timeout", async (req, res) => {
    if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA_TYPE");
    const parsed = novaTimeoutRequest.safeParse(req.body);
    if (!parsed.success) return fail(res, "INVALID_REQUEST");
    try {
      const state = await deps.receipts.verify(parsed.data.receipt);
      const release = await deps.registry.forResume(state.release.manifestHash);
      // B2: a timed run cannot end (and reveal its remaining solutions) before
      // the clock could have run out, measured on the server's wall clock,
      // which is never shorter than the child's visible time. Public v33 is exempt.
      const earliest = (state.startedAt ?? Number.POSITIVE_INFINITY) + NOVA_TIMED_FULL_MS;
      if (state.status === "active" && !publicReleases.has(state.release.manifestHash) && now() < earliest) {
        return fail(res, "INVALID_REQUEST");
      }
      const { state: ended, view } = timeoutRun(release, state);
      const receipt = ended === state
        ? await deps.receipts.refresh?.(parsed.data.receipt, ended) ?? parsed.data.receipt
        : await deps.receipts.sign(ended);
      const checked = novaTimeoutResponse.safeParse({
        protocol: NOVA_PROTOCOL, runId: view.runId, status: "timed-out", receipt,
        cursor: view.cursor, unanswered: view.unanswered, totals: view.totals,
      });
      if (!checked.success) return fail(res, "INTERNAL");
      res.json(checked.data);
      // The remaining unseen questions are not attempts.
      observe(deps.quality, state, "timeout", release.manifest.locales, req.get("Content-Language"));
    } catch (error) {
      return failKnown(res, error);
    }
  });

  // Temporary bridge for v33/v32 saves. Import only against a public, non-revoked pin.
  router.post("/resume-legacy", async (req, res) => {
    if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA_TYPE");
    const parsed = novaLegacyResumeRequest.safeParse(req.body);
    if (!parsed.success) return fail(res, "INVALID_REQUEST");
    try {
      const release = await deps.registry.forLegacy(publicReleases);
      const state = importLegacy(release, parsed.data);
      const receipt = await deps.receipts.sign(state);
      const checked = novaLegacyResumeResponse.safeParse({ protocol: NOVA_PROTOCOL, ...resumeView(release, state), receipt });
      if (!checked.success) return fail(res, "INTERNAL");
      res.json(checked.data);
    } catch (error) {
      return failKnown(res, error);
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
