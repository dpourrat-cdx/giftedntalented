# Nova Quest private catalog release (US03)

Story [#168](https://github.com/dpourrat-cdx/giftedntalented/issues/168), epic
[#165](https://github.com/dpourrat-cdx/giftedntalented/issues/165). Mechanical parity only: this is
not new educational, editorial or translation approval. Disputed items go through content review, not
automatic repair.

## What it does

[`backend/src/services/nova/catalog-release.ts`](../backend/src/services/nova/catalog-release.ts):

1. Verifies the original public v33 release first (partition-map digest and every file hash).
2. Adapts each question, without changing wording, to an internal shape: `itemId`, `revision`,
   `familyId`, grade, challenge, skill, one canonical `answerId`, and per-locale prompt, stimulus,
   choices keyed `c01`-`c04` and explanation.
3. Enumerates the expected 120 cells before counting, then rejects: bad or non-stable key, held or
   revoked revision, ambiguous choices after normalization, duplicate item or family, missing locale
   or translated choice, empty text, solution disclosed in a stimulus, short or unexpected cell, corrupt,
   substituted or oversized partition.
4. Writes canonical (sorted-key) partitions and a manifest binding schema `nova-catalog-1`, release ID,
   the original `sourceDigest` (kept separate), locales, ordered skills, grades, challenges, world map
   `worlds-2026-12`, cell depth and per-partition SHA-256, byte length and count. The **manifest hash**
   is what the server configuration will pin (US04).
5. `verifyExport` re-checks a read-back copy against the pinned manifest hash and catches swapped or
   relabelled partitions. `compareWithSource` compares every field in every locale with an independent
   read of the raw source; `compareExports` diffs two builds item by item; `compareHistorical` checks the
   v32 subset for `/resume-legacy` without remapping changed items.

Diagnostics name item IDs and fields and are private. Public output is `publicSummary()` only.

## Private run

Create a fresh owner-only directory directly under the OS temporary directory.
Place a regular copy of the published v32 bank there, not a link.

```sh
PRIVATE_TMP=${TMPDIR:-/tmp}
FRESH_PRIVATE_DIR=$(mktemp -d "${PRIVATE_TMP%/}/nova-export-XXXXXXXX") || exit 1
cp "$PUBLISHED_V32_BANK" "$FRESH_PRIVATE_DIR/v32.json"
npx --prefix backend tsx backend/scripts/nova-export-catalog.ts \
  --out "$FRESH_PRIVATE_DIR" --historical "$FRESH_PRIVATE_DIR/v32.json" \
  --historical-digest fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a
```

The script never overwrites an existing build.
Point the local file reader at `$FRESH_PRIVATE_DIR/build-a` or `$FRESH_PRIVATE_DIR/build-b`; each
contains `<releaseId>/<manifestHash>/`. Keep `diagnostics.json` private and outside the upload.
The migration build requires the original v32 bytes, verifies the digest and all 960 items, and yields
the US09 manifest `1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40`.
Omit **both** historical options only for the US03 baseline without v32 migration.
The v33 server expectation accepts exactly these two reviewed manifest hashes in addition to the
configuration pin. Never re-pin edited questions or a different historical item list as v33. A
future release needs a separate expectation and independently verified migration compatibility.

Original US03 baseline on 2026-12-16 (Node 24 local,
from master `f0cae41`; v32 bank read from the published `e323286` tree):

| Check | Result |
| --- | --- |
| Release / source digest | `practice-2026-12-v2` / `cdf034db…aa36d` |
| Manifest hash (`nova-catalog-1`) | `cddebc558b52a63affd25ed72cbc993660e7c88999df8f176a7ea4934b9ee01c` |
| Partitions, items, cells | 15, 5,040 (5,040 unique families), 120 x 42 |
| Locales | en, fr (Spanish not in this release) |
| Export bytes | 4,212,499 |
| Two clean builds | identical, 0 item differences |
| Field parity with source | 0 differences |
| v32 `family-2026-12` subset | 960 total, 960 unchanged, 0 changed, 0 missing |

The private export and diagnostics stay outside Git, CI artifacts and Pages. The public test suite
repeats the export against the already-published v33 partitions and reports counts only.

## Loading into server memory (US04)

Story [#169](https://github.com/dpourrat-cdx/giftedntalented/issues/169). Code:
[`config.ts`](../backend/src/services/nova/config.ts) and
[`catalog-provider.ts`](../backend/src/services/nova/catalog-provider.ts). Not mounted on any route
and not deployed; v1 boot and `config/env.ts` are unchanged.

**Configuration** (proposed names, read only by Nova code; all optional while disabled):

| Variable | Meaning |
| --- | --- |
| `NOVA_API_MODE` | `disabled` (default), `ready`, `drain` |
| `NOVA_RELEASES` | `<releaseId>@<manifestHash>:active` plus optional `:resume-only` / `:revoked` entries; exactly one active |
| `NOVA_CATALOG_SOURCE` | `storage` (default) or `file`; `file` is refused when `NODE_ENV=production` |
| `NOVA_BUCKET` | private bucket name, default `nova-question-releases` |
| `NOVA_CATALOG_DIR` | local private directory for the `file` source |

**Behaviour.** The active release loads at startup with bounded concurrency (4), per-object timeouts
(15 s) and size limits (64 KiB manifest, 1 MB partition). The manifest must hash to the configured
value; every partition is re-verified (`verifyExport`) before the immutable index is installed. Indexes
are cached by manifest hash: a 64-answer game causes **zero** further downloads (tested), and a hot index
keeps serving through a Storage outage. Resume-only releases load once on first use, with concurrent
loads deduplicated. Revoked or unknown releases are never substituted (`RELEASE_REVOKED`,
`UNSUPPORTED_CHECKPOINT`). With no verified index the registry is `unavailable` and `/ready` must answer
503; there is no fallback bank. `readyPayload()` exposes only protocol, status, start/resume, world map,
locales and release IDs with manifest hashes (the `release.digest` in v2 requests is this manifest hash).
After an unsuccessful boot, one unreferenced timer retries the active release without user traffic.
The jittered delay starts at 1-2 seconds, doubles after each failure and caps at 30-60 seconds.
Readiness checks, new starts and active-release resumes cannot bypass this backoff. Recovery
preserves drain mode. Retire a replaced registry with `stop()` to cancel background retries.
The reader passes the abort signal through to Storage and cancels the stream as soon as a limit is
exceeded. A failed partition cancels outstanding reads. Provider errors are replaced by a generic
message, so object URLs and identifiers are not surfaced. The in-memory maps expose only read methods;
published items, translations, cell arrays and manifest values are frozen.

**Measured locally** (file source on this Mac, Node 24, real private export, 3 runs): 16 object reads
per boot, load 39-48 ms, retained heap roughly 13-18 MB per release (GC-noisy). This is not a Storage
or Render measurement; repeat on authorized staging in US22.

**Private upload and read-back procedure (pending owner authorization; nothing was provisioned):**

1. Confirm the Supabase project, plan, Storage availability, quotas and cost with the owner.
2. Create a private bucket with no public access and no browser read/list/write policies. Use a
   publisher credential distinct from the Render reader; if only the service-role key exists, document
   its wider reach and get approval before activation.
3. Run `backend/scripts/nova-export-catalog.ts` into a private directory. Upload partitions first,
   `manifest.json` last, under `<releaseId>/<manifestHash>/`. Never overwrite an existing path.
4. Read back with the reader credential using `loadRelease` and the pinned manifest hash; record only
   counts, hashes and timing. Then set `NOVA_RELEASES` and `NOVA_API_MODE` on the service (owner action).
