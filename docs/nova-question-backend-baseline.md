# Nova Quest question backend: US01 baseline

Story: [#166](https://github.com/dpourrat-cdx/giftedntalented/issues/166), epic
[#165](https://github.com/dpourrat-cdx/giftedntalented/issues/165). Read-only audit. No production
write, setting, deployment, provisioning or Classic smoke was performed. Counts and hashes only; no
question text, keys, receipts, credentials or real profiles.

Captured 2026-12-16 04:17-04:20 UTC (2026-12-15 evening, New York).

## Reproduce

```sh
# Local inventory + catalog structure (exit 1 on any finding)
node scripts/nova/baseline-audit.mjs
# Also compare every inventoried file with a deployed host (GET only)
node scripts/nova/baseline-audit.mjs --live https://dpourrat-cdx.github.io/giftedntalented/
# Frozen v33 save fixtures + audit tests
npm --prefix backend test -- frontend-tests/nova-baseline.test.ts
```

## Baseline matrix

| Item | Value | Source |
| --- | --- | --- |
| Public master | `f0cae4131c90b6f8f17b88ea87daf1503e90fa62`, tree `d8662e132721a2e24b2122974d9d32ce587c0247` (PR #164) | `git log` |
| Static inventory | 799 files, `f5f6efeb13583699696a91b99bf2778c144a1ed78c42cafda2b94e785dea75f2` (matches `render-static-build.mjs` pin) | audit script |
| Release | `practice-2026-12-v2`, asset `20f8108a…26b9`, partition-map digest `cdf034db…aa36d` (recomputed, matches) | `nova/data/catalog.json` |
| Catalog | 15 partitions, 4,398,234 bytes, 5,040 questions, 5,040 unique items and families, 120 cells x 42, every file hash verified, 0 structural findings | audit script |
| Locales | English (root fields) and French (`fr`, choices keyed by ID) on every item. No Spanish in the public release. | audit script |
| Pages (main + `/nova/`) | All 799 deployed files byte-identical to master; `catalog.json` last modified 2026-12-16 03:02:47 UTC, `max-age=600` | `--live` |
| Render backend | `/api/v1/health` 200, `supabase: ok`, `fcm: not_configured`. First request 13.6 s, next two 0.26 s. `/` and `/api/v2/nova/ready` return 404 (no v2 yet). | GET only |
| Render frontend preview | 200, title "Captain Nova's Rocket Mission". Its `index.html` hash differs from master's root `index.html`, so it is not serving this master build. | GET only |
| v32 migration | `release.js` accepts only original-guest `family-2026-12` saves with digest `fb04676f…de1a` | source |

The 13.6 s first response is consistent with an idle spin-down, but one sample does not establish the
Render tier. Measure it properly in US22.

## Local checks on the baseline

| Command | Result |
| --- | --- |
| `tsc --noEmit -p tsconfig.json` (`npm run check`) | pass |
| `vitest run --coverage` (`npm run test:coverage`) | 46 files, 447 tests pass; all-files 92.21% statements, 80.3% branches; ~6 s wall |
| `tsc -p tsconfig.json` (`npm run build`) | pass |
| `node scripts/render-static-build.mjs` | pass, 799 files |
| `git diff --check` | clean |
| `npm audit` | **not run**: npm is not installed on this machine |

Deviation: this machine has no npm and only Node 24.24.0 (the repo pins Node 22). The tools ran
directly from a `node_modules` installed from the identical `backend/package-lock.json`. CI on Node 22
remains the authoritative result.

## Pre-upgrade save fixtures

`backend/frontend-tests/fixtures/nova-v33-saves.json` freezes eight synthetic saves produced once with
the shipped v33 modules: guest timed Full at intro, mid-question, wrong-answer feedback, untimed chapter
map, final (64th) feedback; sibling Quick feedback and sibling timed Full; one completed Full score.
Each case records the storage key, choice order, slot, state, remaining time, correct count and
last/best. `nova-baseline.test.ts` proves each one reopens with the shipped decoder, re-scores every
pick against the synthetic bank, keeps guest and sibling scopes apart and derives the expected ending
tier. It also pins the current upgrade risk: under a new digest, v33 drops an unfinished run while
keeping completed scores. US15 must handle that before replacing the bank.

## Open PRs and overlaps

Open public PRs are Dependabot bumps #158-#162 (jsdom, tsx, supabase-js, helmet, @types). They touch
`backend/package*.json` only and overlap the dependency review in US20, not this story. Local,
unpublished Claude branches `claude/nova-i18n-table` and `claude/nova-spanish-ui` hold Spanish work
that US12 must reconcile; they are not in the public release.

## Unknowns and owner gates

- Render plan and tier, region, deployed backend SHA, auto-deploy setting for the backend service and
  rollback controls: not visible without dashboard access. `render.yaml` sets `autoDeployTrigger:
  commit` for the preview only.
- Supabase project plan, Storage availability, quotas and policies: no authorized read-only access was
  used; none was sought. Health reports the database client as reachable, nothing more.
- Cost: no paid service was evaluated or enabled. Any Storage, Render tier or secret change needs owner
  approval (epic release policy).
- Real-browser captures (isolated profiles at both entry points) and v32 saves from the actual v32 build
  were not made in this session. The fixtures come from the shipped modules under jsdom. Next-day
  behaviour was not observed; nothing here is a simulated or actual next-day return.

## What can proceed locally

US02 (contract, schemas and synthetic fixtures) and the server work in US03-US09 can proceed against
local files and synthetic data. Anything touching Render, Supabase Storage, secrets or Pages waits for
the owner gates above.

## Follow-up on 2026-12-16 (Node 22)

The sections above record the original capture. The follow-up uses master `30ba8f3`, including
dependency PRs #158-#161. On the local foundation with both Classic playback fixes and the
critical lockfile patches, a clean install, type check, build and 450 tests passed. The production
audit reported no critical findings, but eight high findings remain. Hosted CI and SonarCloud
still require a PR. Do not infer a hosted pass from these local checks.

The static inventory is still 799 files with the original pinned hash. Read-only GETs matched
both Pages entry documents and the catalog against this checkout. The Render preview root differed.
The first v1 health check took 23.7 s and the second 0.3 s; the service reported Supabase OK.
The v2 readiness URL returned 404. This sample does not establish the hosting tier or a latency
guarantee. No write-capable smoke test was run.

Isolated Chromium, Firefox and WebKit sessions used local files from v32 (`e323286`) and v33
at both Pages paths. Synthetic guest and sibling saves covered intro, question, feedback, chapter
and final feedback. With browser profiles closed and re-opened and clocks advanced by 24 hours,
the shipped decoder retained the previous best, last score and pending attempt in 18 cases.
These were simulated returns, not real overnight sessions or a deployed v2 migration. No browser
profiles, game records or signing material are included here.
