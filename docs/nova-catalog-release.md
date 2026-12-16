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
