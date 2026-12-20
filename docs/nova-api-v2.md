# Nova Quest guest API contract (`/api/v2/nova`)

Story [#167](https://github.com/dpourrat-cdx/giftedntalented/issues/167) (US02), epic
[#165](https://github.com/dpourrat-cdx/giftedntalented/issues/165). **Live guest API.** On 2026-12-20,
[Render readiness](https://giftedntalented.onrender.com/api/v2/nova/ready) advertised start and resume,
with trilingual `practice-2026-12-es-beta1` active and bilingual `practice-2026-12-v2` resume-only.
Unconfigured servers still default to disabled. See [operations and rollback](nova-operations.md).

- Source of truth: [`backend/src/validators/nova.validators.ts`](../backend/src/validators/nova.validators.ts) (strict Zod).
- Generated OpenAPI: [`docs/api/nova-v2.openapi.json`](api/nova-v2.openapi.json). Regenerate with
  `npx --prefix backend tsx backend/scripts/write-nova-openapi.ts`; a test fails if it drifts.
- Synthetic examples: [`backend/src/validators/fixtures/nova-contract.json`](../backend/src/validators/fixtures/nova-contract.json)
  (valid and invalid cases for every operation; the receipt is an unsigned placeholder).

## Conventions

Protocol `nova-guest-2`. JSON over HTTPS, POST bodies for game state; no cookies, query tokens or
credentials; request body limit 128 KiB. Slots are zero-based (UI numbers are 1-based). Each item is
referenced by `itemId` + `revision`; choices by the stable IDs `c01`-`c04`, never a label, index or
letter. Every setup and receipt pins a release `{releaseId, digest}`. World map `worlds-2026-12`
(equal to `shelves.js`, tested).

| Operation | Purpose |
| --- | --- |
| `GET /ready` | Safe capabilities: status `ready`/`drain`, start/resume availability, enabled locales, active and resume-only releases. 503 `NOT_READY` otherwise. |
| `POST /runs` | Start Quick (8, mixed or focused, no world, untimed) or Full (eight chapters, same-grade world). New Full adventures require top-level `chapterSize: 4` and `setup.timed: true` for 32 questions. Omitting chapter size preserves legacy 64-question starts. Returns layout, assigned family IDs, receipt at cursor 0 and **only** question 0. |
| `POST /answers` | One choice for the receipt's current slot. Returns that slot's feedback, new receipt, cursor = slot + 1 and either the next question or, on completion, terminal totals. |
| `POST /resume` | Rebuild order, accepted review rows, current question or terminal state from a receipt. Does not advance. |
| `POST /timeout` | Timed Full only, with at least one unanswered slot. Returns terminal receipt, totals and unanswered rows with solutions for review and print. |
| `POST /resume-legacy` | Temporary import of a v33 or v32 pending game from IDs and picks; server recomputes verdicts. |

Story Only (`reader`) is not a practice mode and is rejected. Story locks are local practice rules,
not API authorization.

## Quick Practice

Omit `setup.focus` for one question per skill in catalog order. To practice one skill,
set `setup.focus` on `POST /runs` to exactly one case-sensitive code: `Verbal`, `Math`,
`Nonverbal`, `Spatial`, `Patterns`, `Analogies`, `Categories` or `Logic`. For example:

```json
{"grade":3,"mode":"quick","challenge":"standard","worldId":null,"timed":false,"focus":"Math"}
```

This setup selects eight distinct Math items and families. Start and resume return
`layout: [{"skill":"Math","count":8}]`. The signed receipt preserves focus; do not
resubmit setup on answers or resume. Focused responses include the setup on start,
answer and resume. Mixed and Full answers still omit setup. Terminal `totals.bySkill`
includes all eight skills, with every count zero for unused skills. Full runs and
`/resume-legacy` reject focus. Existing receipts without focus retain their original layout.

## Inputs that are never accepted

Strict objects reject any unknown field. In particular: `name`, `playerId`, profile IDs, email,
`score`, `total(s)`, `correct`, `answerId`, `solutionId`, `elapsed`, mid-run grade/world changes,
raw profile or storage dumps. Family hints (≤ 336 unique per mode, oldest first) only affect
freshness; they cannot select a grade, item, revision or key. The run UUID is per run, never a
persistent profile identifier.

## Exposure by phase

| Phase | Question text | Selected verdict | Solution and explanation |
| --- | --- | --- | --- |
| Unanswered (`question`, `next`) | current slot only, all enabled locales | no | no |
| Accepted (`accepted`, `review[]`) | that slot | yes, server `correct` | that slot only, all enabled locales |
| Timed out (`unanswered[]`) | each remaining slot | n/a, `answered: false` | yes, for review/print |
| Completed | none new | yes, plus terminal `totals` | already accepted rows only |

`correct` must equal `choiceId === solutionId`. Totals are derived by the server from the pinned order
and accepted choices; skill rows must add up. The client checks equality with its own aggregation and
blocks finalization on mismatch instead of inventing a wrong answer.

## Receipt and retry rules

The receipt is a compact JWS (≤ 8 KiB) holding run UUID, protocol, pinned release, setup, item
references and choice orders, accepted **chosen** IDs, cursor and terminal status. No verdicts, keys,
explanations, names, scores or timer. It is readable, not encrypted. It prevents undetected editing,
not replay of an older valid receipt, and is not authentication or cross-device first-answer
enforcement. Same receipt + same choice = same feedback, order and next state, including after a lost
response or server restart; request IDs only correlate retries. Keys rotate by signing new runs with
the current key and verifying retained ones (US07).

UI pending state (`submitting`, `timing-out`) is local; the accepted cursor lives in the receipt. After
feedback for slot 7, eight answers have been accepted (`cursor = 8`).

## Errors and recovery

Body: `{ "error": { "code", "traceId", "retryable" } }`. No message, stack, request echo or verification
detail; the client localizes. The router's diagnostic hook receives only the code and server-generated
trace ID. In disabled mode it returns 503 before parsing the body or verifying a receipt.

| Code | HTTP | Client behaviour |
| --- | --- | --- |
| `INVALID_REQUEST`, `INVALID_CHOICE` | 400, 422 | Keep checkpoint, no score change, localized recovery; do not loop. |
| `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` | 413, 415 | Same as above. |
| `ORIGIN_NOT_ALLOWED`, `INVALID_RECEIPT` | 403 | Stop sending; show help; keep local records. |
| `STALE_RELEASE` | 409 | Start only: refresh public metadata once. Never auto-start a different run. |
| `SLOT_MISMATCH`, `RUN_TERMINAL` | 409 | Rehydrate the latest local receipt once via `/resume`. |
| `RELEASE_REVOKED`, `UNSUPPORTED_CHECKPOINT` | 410 | This run cannot continue; keep prior results and books; offer explicit restart. Never regrade or delete. |
| `RATE_LIMITED` | 429 | Honour `Retry-After`, pause timer, no burst retry. |
| `NOT_READY`, `INTERNAL`, network failure, invalid body | 503, 500 | Keep pending action; one bounded retry of the identical request; then Retry or Leave. Never grade from a malformed body. |

A stale, revoked or unknown release never silently changes the question: new runs start only on an
`active` release; `resume-only` releases resume existing receipts; anything else is 409/410 as above.

## Privacy decision table

| Sent for grading | Kept only in the browser | Never sent |
| --- | --- | --- |
| Setup, pinned release, bounded family hints, per-run UUID and request IDs, receipt (contains prior picks), selected choice; historical order and picks for legacy import | Players, preferences, timer, pending run, books, last/best, history, reports | Name, email, profile ID, birthday, avatar, parent code, client totals, tracking IDs, Supabase credentials |

The server derives totals in memory and must not persist a Nova profile, receipt, choice sequence or
score, nor log bodies, tokens, selections, IPs or headers (US18).

## Legacy migration decision table

| Source | Accepted when | Result |
| --- | --- | --- |
| v33 `practice-2026-12-v2` (`cdf034db…`) guest or sibling pending | Explicit Resume; order length matches mode; unique items; each row a permutation of `c01`-`c04`; picks equal the accepted prefix and are offered choices; state/slot/clock rules of the v33 decoder | Normal resume shape with server-recomputed verdicts; client checkpoints only after its tally matches |
| v32 `family-2026-12` (`fb04676f…`) | Original guest only (client enforces scope); same shape rules; server maps only verified unchanged items | Same as above, or `UNSUPPORTED_CHECKPOINT` |
| Anything else, claimed correctness, whole profiles | Never | 400 or 410; local data preserved |

## Locale map

Responses key localized text by locale code (`en`, `fr`, `es`) under `locales`/`explanations`, with
choices keyed by stable ID. `/ready` declares active locales. The active release offers all three;
resumed older runs retain their own text and feedback. The `Content-Language` header on an
answer or timeout is an optional reporting hint, never an input to grading or selection.

## Implementation status

**US05 ([#170](https://github.com/dpourrat-cdx/giftedntalented/issues/170)): selection and `POST /runs`.**
[`services/nova/selection.ts`](../backend/src/services/nova/selection.ts) and
[`routes/nova.routes.ts`](../backend/src/routes/nova.routes.ts) (`GET /ready`, `POST /runs`). The
router is built by `createNovaRouter` and mounted by `mountNova` before v1 in `app.ts`.
Selection uses the eight skills in catalog order or the single Quick focus, with
unseen families first, then oldest in the requested mode, then the other mode, unique
family and item, independent choice shuffles. Hints are filtered to this grade and difficulty and
bounded to 336. Randomness is HMAC-SHA256 over a canonical seed (run UUID, setup, hints, manifest hash)
with a server-only seed key separate from the signing key, and rejection sampling for unbiased draws,
so a duplicate start returns the identical plan and family list (the client records rotation once per
run UUID). A short cell fails with `INTERNAL`, never by repeating or changing level. Each response is
checked against the US02 schema before it is sent. Verified across all 15 published partitions: legal
Quick and Full plans, and 42 mixed Quick runs use all 336 items of each partition; 10 Full runs of 32
(or 5 legacy runs of 64) use 320 and two mixed Quick runs then use the remaining 16.

Deploy server support before updating clients. Resume uses the original signed length. The client
awards a badge only after every question is answered and the correct count reaches 80% rounded up
(26/32 or 52/64). All scores remain visible, including attempts that earned no badge.

**US06 ([#171](https://github.com/dpourrat-cdx/giftedntalented/issues/171)): grading and `POST /answers`.**
[`services/nova/grading.ts`](../backend/src/services/nova/grading.ts) grades by stable choice ID against
the pinned item's key, binds each answer to the exact cursor slot, item and revision, and derives totals
(including unanswered slots and per-skill rows) from the accepted prefix. The route verifies the receipt
through the `ReceiptCodec` interface (real signing in US07), returns the slot's feedback, the next
public question or terminal totals, and re-signs the advanced state. Error mapping: wrong slot, item,
revision or a repeat on an advanced cursor → 409 `SLOT_MISMATCH`; terminal run → 409 `RUN_TERMINAL`;
unknown receipt, other run ID or state that does not match its release → 403 `INVALID_RECEIPT`. An
incorrect choice is a normal 200 with `correct: false`. Checked against a hand-solved synthetic oracle
(24 orders x 4 choices) and against the published v33 keys read independently from the raw JSON.

**US07 ([#172](https://github.com/dpourrat-cdx/giftedntalented/issues/172)): signed receipts.**
[`services/nova/receipt.ts`](../backend/src/services/nova/receipt.ts) uses a direct `jose` 6.x dependency
to sign compact JWTs with Ed25519. The older Firebase transitive dependency is separate. Pinned:
`alg: EdDSA`, `typ: nova-receipt+jwt`, issuer `giftedntalented-nova`, audience `nova-guest-practice`, a
key-ID allowlist and an 8 KiB limit; no expiry. Claims: protocol, run UUID, `[releaseId, manifestHash]`,
setup, ordered `[itemId, revision, choiceOrder]` rows, picks as digits 1-4 and status. After the
signature, a strict schema and membership checks run against the pinned release (exact revisions,
grade and difficulty, unique items and families, skill order, consistent status). Keys come from
`NOVA_RECEIPT_KEYS` (JSON: `{kid, state: active|verify|retired, jwk}`; exactly one active Ed25519 key with
its private part; use public-only JWKs for retained and retired keys). Invalid signing pairs fail at startup.
New receipts use the active key; `verify` keys still validate; `retired` keys answer
410 `UNSUPPORTED_CHECKPOINT`. The selection seed (`NOVA_SELECTION_SEED`) is a separate secret. The same
receipt plus the same choice reproduces the same feedback and next state, including after a restart; a
newer receipt rejects an older slot (409). An older valid receipt can still fork: this is stateless
practice, not attempt locking, and no server history is written. Receipts are never logged or put in
URLs by these routes. Key material must come from authorized secret management (owner action).

**US08 ([#173](https://github.com/dpourrat-cdx/giftedntalented/issues/173)): `POST /resume` and `POST /timeout`.**
[`services/nova/resume.ts`](../backend/src/services/nova/resume.ts) rebuilds a verified receipt into
accepted review rows (presented question plus feedback), the current question or terminal state, and
totals for terminal runs. Resume never advances and returns the same receipt, unless it was signed by a
retained non-active key, in which case it is re-signed with the active key. Timeout is allowed only for
an active, timed Full run (always with an unanswered slot); it signs a `timed-out` terminal receipt and
returns unanswered rows with solutions and explanations, plus totals that count every unanswered
question. Repeating the timeout with the pre-timeout receipt (lost response) or with the timed-out
receipt returns the same review; resume of a timed-out receipt rebuilds both the accepted and
unanswered rows. Answers on completed or timed-out receipts fail with 409 `RUN_TERMINAL`; timeout on
Quick or untimed runs is 400 `INVALID_REQUEST`. The 32-minute clock remains a client practice rule; the
server accepts no elapsed time or score. The original 75-run sample reached 68,069 bytes. A later
local HTTP matrix measured up to 76,961 bytes for bilingual review responses. Neither sample is a
worst-case guarantee; repeat the 256 KiB test for each candidate locale set.

**US09 ([#174](https://github.com/dpourrat-cdx/giftedntalented/issues/174)): `POST /resume-legacy`.**
[`services/nova/legacy.ts`](../backend/src/services/nova/legacy.ts) imports an unfinished v33 or v32 game
from the allowlisted edition, setup, original item/choice order and picked prefix only. The active
release must serve that edition: v33 through its `sourceDigest`, v32 through the manifest's `legacy`
list of items verified unchanged by `compareHistorical` (the exporter now embeds it with
`--historical` and `--historical-digest`). Before grading, every row must be a known item in the right
grade, difficulty and skill position, with unique families and a four-ID permutation, and every pick an
offered choice. Verdicts are recomputed from the release key and the standard resume shape and a new
signed receipt are returned; a save at its final feedback imports as `completed`. Items outside the
verified set or an unsupported edition → 410 `UNSUPPORTED_CHECKPOINT`; structurally wrong saves → 400
`INVALID_REQUEST`; v2 disabled or draining → 503. Completed scores are never imported and nothing is
written. The original-guest-only rule for v32 stays a client rule (no profile identity is sent).
For timed Full saves, preserve the browser's positive remaining milliseconds (up to 1,920,000), including
fractions from `performance.now()`. The bridge validates this field but never signs or scores it.
Untimed saves send `null`. The local checkpoint remains authoritative for the clock.
Retirement policy: keep the bridge until the owner decides, from anonymous counts, that no supported
v33/v32 pending games remain; removing an edition from the manifest makes it 410.

Private re-export with the v32 list (local, 2026-12-16): manifest hash
`1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40`, 5,040 items, two identical builds,
0 parity differences, 960/960 v32 items unchanged.

**US18 ([#183](https://github.com/dpourrat-cdx/giftedntalented/issues/183)): protect the guest API.**
[`routes/nova.mount.ts`](../backend/src/routes/nova.mount.ts) mounts `/api/v2/nova` in `app.ts` *before*
the v1 CORS and JSON handlers. Without router dependencies (the default) every v2 path returns 503
`NOT_READY`; v1 is unchanged. CORS allows exact origins only (default `https://dpourrat-cdx.github.io`),
no credentials, `Vary: Origin`, `Retry-After` exposed, preflight answered in v2. Per-route budgets
per address and minute (defaults sized for ~30 children behind one NAT): runs 120, answers 1,200,
resume 240, timeout 120, legacy 60; a stable 429 `RATE_LIMITED` with `Retry-After`. Logs for v2 drop
headers, IP and forwarded-for by handling all v2 routes before the v1 logger; errors log only a stable
code and trace ID. **B2:** receipts now carry the run start (`t0`, server milliseconds); `/timeout` on a
release that is not in the public v33 allowlist is refused (400) until 1,920,000 ms of server wall-clock
time has passed, which is never shorter than the child's visible time. Receipts without `t0` cannot
time out a nonpublic release. The legacy bridge rejects targets outside the public manifest allowlist and refuses imports during drain. A failed resume-only load backs off 1-60 s independently of the active-release startup timer.

**US20 ([#185](https://github.com/dpourrat-cdx/giftedntalented/issues/185)): runtime configuration.**
[`services/nova/runtime.ts`](../backend/src/services/nova/runtime.ts) builds v2 from environment variables
at boot (`server.ts`); v1 needs none of them. `NOVA_API_MODE` (default `disabled`), `NOVA_RELEASES`,
`NOVA_CATALOG_SOURCE` (`file` refused in production), `NOVA_BUCKET`, `NOVA_CATALOG_DIR`,
`NOVA_RECEIPT_KEYS` (Ed25519 JWK list), `NOVA_SELECTION_SEED` (base64, at least 32 bytes, must not reuse a
signing key), `NOVA_ALLOWED_ORIGINS` (exact https origins; default the Pages origin). An enabled but invalid
configuration disables v2 (503) and logs a generic reason without values. No Render settings are applied by this change.
Storage requires a separate `NOVA_PUBLISHABLE_KEY` and a dedicated authenticated,
download-only identity. Never use the v1 service role. For a renewable deployment set
`NOVA_READER_ID` (exact Auth UUID), `NOVA_READER_EMAIL` and `NOVA_READER_PASSWORD`
(random, 32+ characters) only in the backend's secret settings. Use the project's
canonical HTTPS Supabase URL. Do not set `NOVA_READER_TOKEN` alongside these values:
fixed tokens are for short-lived rehearsals only. Do not use a personal account.
The first read signs in, sharing one request across concurrent reads. Only a short-lived
access token is cached in memory. A read in the last minute of validity signs in again;
a 401 clears the cached ticket for the next registry attempt. No client or timer keeps
the service awake. Rotate the dedicated password and restart before revoking the old
identity. Keep score procedures restricted to the backend and owner when maintaining
legacy SQL. Check effective privileges after any changes to those procedures.
Before activation, verify the bucket policy denies listing, writes and unrelated
downloads, and rehearse token rotation and restart. Keep both approved releases and their distinct
start and resume permissions. The Pages API origin must match Render. See [dependency triage](nova-dependencies.md).

Parent disclosure: the localized For parents view describes online verification, game settings,
random IDs, question references, prior answers for recovery, and on-device profiles, scores,
reports and books. The quality build also describes aggregate counts by question and language.
This is separate from personal scores. The [reporting runbook](../backend/scripts/quality/README.md)
defines retention, retry handling and permissions. No public operator contact was added.

**US21/US22 local evidence (loopback; [#186](https://github.com/dpourrat-cdx/giftedntalented/issues/186), [#187](https://github.com/dpourrat-cdx/giftedntalented/issues/187)).**
`backend/scripts/nova-grading-matrix.ts` grades every published item under all 24 choice orders x 4
selections through the real `gradeAnswer` (in a valid Quick plan with real neighbours) and checks labels by
stable ID in English and French against an independent read of the published keys: 5,040 items,
483,840 grading cases, 967,680 label checks, 0 mismatches (a deliberately corrupted reference key yields
exactly 96). `backend/scripts/nova-load.ts` runs 30 concurrent players, each a full timed adventure, over
local HTTP through the hardened app with compressed think times and increased test limits:
1,950 requests, 0 errors, start p50/p95/p99 58/75/76 ms, answer 1/3/4 ms, catalog load 90 ms
(Node 22.24). A 30-child classroom answering every 3 s needs ~600 answers/min against the 1,200
default limit. Neither local harness measures Render latency, cold start, Storage outages, physical
devices or screen readers. These need approved staging (US22/US23). The separate browser presentation
matrix is not part of these counts. Before cutover the scripts read v33 from the public tree.
After cutover they use the pinned historical fixture provider from #204, never an API fetch
or a copied private bank. Run from the repo root with the locked backend dependencies:

```sh
backend/node_modules/.bin/tsx backend/scripts/nova-grading-matrix.ts
backend/node_modules/.bin/tsx backend/scripts/nova-grading-matrix.ts --negative-control # must exit 1
backend/node_modules/.bin/tsx backend/scripts/nova-load.ts 30
```
