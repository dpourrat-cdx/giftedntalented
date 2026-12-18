// Signed, answer-key-free Nova run receipts (US07, epic #165).
//
// Compact JWT (EdDSA / Ed25519) via the `jose` library. Pinned: algorithm,
// `typ`, issuer, audience, key-ID allowlist, size and claim schema. The token
// is readable, not encrypted, and is practice state, not authentication: it
// stops undetected edits, not replay of an older valid receipt. No expiry:
// next-day return must work; releases and keys are retired explicitly.
import { type CryptoKey, SignJWT, decodeProtectedHeader, importJWK, jwtVerify } from "jose";
import { z } from "zod";
import type { LoadedRelease } from "./catalog-provider.js";
import { NovaCatalogUnavailable } from "./catalog-provider.js";
import { assertConsistent, GradeError } from "./grading.js";
import type { ChoiceId, PlannedSlot, RunState } from "./selection.js";
import { NOVA_PROTOCOL, novaReceipt, novaSetup } from "../../validators/nova.validators.js";

export const RECEIPT_ALG = "EdDSA" as const;
export const RECEIPT_TYP = "nova-receipt+jwt" as const;
export const RECEIPT_ISSUER = "giftedntalented-nova" as const;
export const RECEIPT_AUDIENCE = "nova-guest-practice" as const;
export const RECEIPT_MAX_BYTES = 8192;

const CHOICES: ChoiceId[] = ["c01", "c02", "c03", "c04"];
const order = z.string().regex(/^[1-4]{4}$/).refine(s => new Set(s).size === 4);

/** Compact claims: choice orders and picks as digits 1-4 (c01-c04). */
const claimsSchema = z.strictObject({
  iss: z.literal(RECEIPT_ISSUER),
  aud: z.literal(RECEIPT_AUDIENCE),
  iat: z.number().int().nonnegative(),
  v: z.literal(1),
  p: z.literal(NOVA_PROTOCOL),
  run: z.uuid(),
  rel: z.tuple([z.string().regex(/^[a-z0-9][a-z0-9.-]{2,63}$/), z.string().regex(/^[a-f0-9]{64}$/)]),
  set: novaSetup,
  s: z.array(z.tuple([z.string().regex(/^nq-[a-zA-Z0-9-]{1,73}$/), z.number().int().min(1).max(1_000_000), order])).min(8).max(64),
  k: z.string().regex(/^[1-4]{0,64}$/),
  st: z.enum(["a", "c", "t"]),
  t0: z.number().int().nonnegative().optional(),
});
type Claims = z.infer<typeof claimsSchema>;

export type ReceiptKeyState = "active" | "verify" | "retired";
export type ReceiptKeyConfig = { kid: string; state: ReceiptKeyState; jwk: Record<string, string> };

const keySchema = z.array(z.strictObject({
  kid: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  state: z.enum(["active", "verify", "retired"]),
  jwk: z.record(z.string(), z.string()),
})).min(1);

/** Parse NOVA_RECEIPT_KEYS (JSON). Exactly one active key with a private part; Ed25519 only. */
export function parseReceiptKeys(json: string): ReceiptKeyConfig[] {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new Error("NOVA_RECEIPT_KEYS is not valid JSON"); }
  return validateReceiptKeys(raw);
}

function validateReceiptKeys(raw: unknown): ReceiptKeyConfig[] {
  const parsed = keySchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid NOVA_RECEIPT_KEYS configuration");
  const keys = parsed.data;
  if (keys.filter(k => k.state === "active").length !== 1) throw new Error("NOVA_RECEIPT_KEYS needs exactly one active key");
  if (new Set(keys.map(k => k.kid)).size !== keys.length) throw new Error("NOVA_RECEIPT_KEYS repeats a key ID");
  for (const key of keys) {
    if (key.jwk.kty !== "OKP" || key.jwk.crv !== "Ed25519" || !key.jwk.x) throw new Error("Receipt keys must be Ed25519 JWKs");
    if (key.state === "active" && !key.jwk.d) throw new Error("The active receipt key needs its private part");
    if (key.state !== "active" && key.jwk.d) throw new Error("Inactive receipt keys must be public only");
  }
  return keys;
}

async function importReceiptKey(jwk: ReceiptKeyConfig["jwk"]): Promise<CryptoKey> {
  try {
    // Web Crypto validates Ed25519 key material, including the active private/public pairing.
    return await importJWK({ ...jwk, kty: "OKP", alg: RECEIPT_ALG }, RECEIPT_ALG);
  } catch {
    throw new Error("Invalid Ed25519 receipt key");
  }
}

export class ReceiptError extends Error {
  constructor(readonly code: "INVALID_RECEIPT" | "UNSUPPORTED_CHECKPOINT") {
    super(code);
    this.name = "ReceiptError";
  }
}

const toDigits = (ids: ChoiceId[]) => ids.map(id => String(CHOICES.indexOf(id) + 1)).join("");
const fromDigits = (digits: string) => [...digits].map(d => CHOICES[Number(d) - 1]);
const statusCode = { active: "a", completed: "c", "timed-out": "t" } as const;
const statusName = { a: "active", c: "completed", t: "timed-out" } as const;

/** Rebuild run state from verified claims and check membership in the pinned release. */
export function hydrate(release: LoadedRelease, claims: Claims): RunState {
  const slots: PlannedSlot[] = claims.s.map(([itemId, revision, digits]) => {
    const item = release.items.get(itemId);
    if (!item || item.revision !== revision) throw new ReceiptError("INVALID_RECEIPT");
    return { itemId, revision, familyId: item.familyId, skill: item.skill, choiceIds: fromDigits(digits) };
  });
  const state: RunState = {
    v: 1, runId: claims.run, release: { releaseId: claims.rel[0], manifestHash: claims.rel[1] },
    setup: claims.set, slots, picks: fromDigits(claims.k), status: statusName[claims.st],
    ...(claims.t0 === undefined ? {} : { startedAt: claims.t0 }),
  };
  if (release.ref.releaseId !== state.release.releaseId) throw new ReceiptError("INVALID_RECEIPT");
  const families = new Set(slots.map(s => s.familyId));
  const sameCell = slots.every(s => {
    const item = release.items.get(s.itemId)!;
    return item.grade === state.setup.grade && item.challenge === state.setup.challenge;
  });
  if (families.size !== slots.length || new Set(slots.map(s => s.itemId)).size !== slots.length || !sameCell) {
    throw new ReceiptError("INVALID_RECEIPT");
  }
  if (state.status === "timed-out" && (state.setup.mode !== "full" || !state.setup.timed || state.picks.length >= slots.length)) {
    throw new ReceiptError("INVALID_RECEIPT");
  }
  try {
    if (state.status !== "timed-out") assertConsistent(release, state);
    else assertConsistent(release, { ...state, status: "active" });
  } catch (error) {
    if (error instanceof GradeError) throw new ReceiptError("INVALID_RECEIPT");
    throw error;
  }
  return state;
}

export type ReleaseResolver = (manifestHash: string) => Promise<LoadedRelease>;

export class NovaReceiptCodec {
  private constructor(
    private readonly signer: { kid: string; key: CryptoKey },
    private readonly verifiers: Map<string, CryptoKey>,
    private readonly retired: Set<string>,
    private readonly resolve: ReleaseResolver,
    private readonly now: () => number,
  ) {}

  static async create(input: ReceiptKeyConfig[], resolve: ReleaseResolver, now: () => number = () => Date.now()) {
    const keys = validateReceiptKeys(input);
    const active = keys.find(k => k.state === "active")!;
    const signKey = await importReceiptKey(active.jwk);
    const verifiers = new Map<string, CryptoKey>();
    for (const key of keys.filter(k => k.state !== "retired")) {
      const { d: _private, ...publicJwk } = key.jwk;
      verifiers.set(key.kid, await importReceiptKey(publicJwk));
    }
    return new NovaReceiptCodec({ kid: active.kid, key: signKey }, verifiers, new Set(keys.filter(k => k.state === "retired").map(k => k.kid)), resolve, now);
  }

  get activeKid() { return this.signer.kid; }

  async sign(state: RunState): Promise<string> {
    const token = await new SignJWT({
      v: 1, p: NOVA_PROTOCOL, run: state.runId, rel: [state.release.releaseId, state.release.manifestHash], set: state.setup,
      s: state.slots.map(slot => [slot.itemId, slot.revision, toDigits(slot.choiceIds)]),
      k: toDigits(state.picks), st: statusCode[state.status],
      ...(state.startedAt === undefined ? {} : { t0: state.startedAt }),
    })
      .setProtectedHeader({ alg: RECEIPT_ALG, typ: RECEIPT_TYP, kid: this.signer.kid })
      .setIssuer(RECEIPT_ISSUER)
      .setAudience(RECEIPT_AUDIENCE)
      .setIssuedAt(Math.floor(this.now() / 1000))
      .sign(this.signer.key);
    if (token.length > RECEIPT_MAX_BYTES) throw new Error("Receipt too large");
    return token;
  }

  /** Same receipt unless it was signed by a retained, non-active key; then re-sign. */
  async refresh(receipt: string, state: RunState): Promise<string> {
    return NovaReceiptCodec.kidOf(receipt) === this.signer.kid ? receipt : this.sign(state);
  }

  /** Key ID of a structurally valid receipt, without trusting it. */
  static kidOf(receipt: string): string | undefined {
    try { return decodeProtectedHeader(receipt).kid; } catch { return undefined; }
  }

  /**
   * Verify signature, header, issuer, audience and claims, then membership in
   * the pinned release. Throws ReceiptError or NovaCatalogUnavailable; never
   * returns partially trusted state.
   */
  async verify(receipt: string): Promise<RunState> {
    if (!novaReceipt.safeParse(receipt).success) throw new ReceiptError("INVALID_RECEIPT");
    const kid = NovaReceiptCodec.kidOf(receipt);
    if (kid && this.retired.has(kid)) throw new ReceiptError("UNSUPPORTED_CHECKPOINT");
    const key = kid ? this.verifiers.get(kid) : undefined;
    if (!key) throw new ReceiptError("INVALID_RECEIPT");
    let payload: unknown;
    try {
      const verified = await jwtVerify(receipt, key, {
        algorithms: [RECEIPT_ALG], issuer: RECEIPT_ISSUER, audience: RECEIPT_AUDIENCE, typ: RECEIPT_TYP,
        currentDate: new Date(this.now()),
      });
      payload = verified.payload;
    } catch {
      throw new ReceiptError("INVALID_RECEIPT");
    }
    const claims = claimsSchema.safeParse(payload);
    if (!claims.success) throw new ReceiptError("INVALID_RECEIPT");
    let release: LoadedRelease;
    try {
      release = await this.resolve(claims.data.rel[1]);
    } catch (error) {
      if (error instanceof NovaCatalogUnavailable) throw error;
      throw new NovaCatalogUnavailable("NOT_READY");
    }
    return hydrate(release, claims.data);
  }
}
