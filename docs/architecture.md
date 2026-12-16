# Architecture And Release Flow

## Nova Quest frontend

The root and `nova/index.html` entry points share `nova/data/catalog.json`, one versioned asset directory and 15 bilingual banks. The entry module pins the release and partition map. At the start of an activity the browser rechecks the catalog, verifies the map digest, fetches the selected grade and difficulty and checks the exact bytes and contents before play. Unknown versions, stale pages and mismatched partitions must not start a round.

The first player retains the older guest keys. Up to five additional players have separate local namespaces for scores, current games, rotation, reports and earned books. No player is an authenticated account. Only the exact compatible v32 guest edition can migrate its pending games to this release. The resume path validates question IDs, choices and skills and recomputes scores, never trusting saved answer totals. Completed scores survive bank changes. Switching between Pages and Render does not transfer saves. Nova Quest requires neither a Classic score API call nor a database migration.

- GitHub Pages serves the project at `/giftedntalented/`. The Jekyll exclusions in `_config.yml` keep Classic code, backend, tests, scripts and docs out of the site. They do not make repository files private.
- Render runs `node scripts/render-static-build.mjs`. Only after verifying the full inventory does it copy `index.html`, `404.html` and `nova/` to `render-static/`, rewriting the recovery links for `/`. See the [build integrity instructions](../README.md#frontend).
- The frontend test runs the Render build in a temporary directory, checks the recovery paths and ensures a changed inventory leaves the last good output intact. After deployment, check a missing URL, both entry points and a returning game on each origin. Use the [Nova Quest recovery procedure](nova-release.md#recovery). Do not replace an active V2 site with v32 without accounting for existing saves.

## Classic infrastructure

- **Frontend:** static assets served from GitHub Pages
  - Live: `https://dpourrat-cdx.github.io/giftedntalented/`
  - Optional preview/UAT-style frontend: Render static site `giftedntalented-frontend-preview`
- **Backend:** Render web service (Node.js + Express)
  - Live API: `https://giftedntalented.onrender.com`
  - Root directory: `backend/`
- **Database:** Supabase
  - Backend owns service-role access and all schema changes

## Release Flow

1. Work on an agent-owned branch in an agent-owned worktree (`claude/*` for Claude, `codex/*` for Codex) - never push directly to `master`.
2. Run local checks inside `backend/` before opening a PR:
   ```bash
   npm run check && npm test && npm run build
   ```
3. Open a pull request targeting `master`. The CI `Backend` job runs automatically.
4. Get a review (other agent or human owner) and wait for CI to go green.
5. Merge via the GitHub PR interface. Direct pushes to `master` are blocked.
6. Render auto-deploys the backend. GitHub Pages picks up frontend asset changes.
7. For a frontend release, check the two static hosts as above. The separate Classic live smoke suite makes writes; only run it for an authorized backend check.
8. Delete the feature branch after merge.

For temporary branch-based frontend validation on phone or tablet, use the Render preview workflow in [render-preview.md](./render-preview.md). That preview should return to `master` after testing.

On Windows, use `npm.cmd` for these backend commands as described in [CONTRIBUTING.md](../CONTRIBUTING.md).

For the per-agent checklist, branch/worktree rules, and review flow, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## CI Pipeline

`.github/workflows/ci.yml` runs on every push and PR targeting `master`.

### `Backend` job

Required to merge:

| Step | Command | On failure |
|---|---|---|
| Install | `npm ci --ignore-scripts` | Hard stop |
| Type check | `npm run check` | Hard stop |
| Test + coverage | `npm run test:coverage` | Hard stop |
| Build | `npm run build` | Hard stop |
| Audit | `npm audit --audit-level=high` | `continue-on-error` - visible, non-blocking |

### `SonarCloud` job

Runs after `Backend`, downloads the lcov coverage artifact from the `Backend` job, and runs `SonarSource/sonarqube-scan-action`.

Quality gate on new code:

- 0 unreviewed security hotspots
- >=80% coverage
- A ratings for reliability, security, and maintainability

Configuration lives in `sonar-project.properties` at the repo root.

Project dashboard: <https://sonarcloud.io/project/overview?id=dpourrat-cdx_giftedntalented>

## Coverage Policy

Coverage is a CI guardrail, not a standing roadmap item.

- Keep overall trusted coverage above the merge gate and Sonar quality gate.
- With the repo already above `85%` overall line coverage, do not keep dedicated "raise coverage" work in `docs/backlog.md`.
- Add tests when touching risky behavior, fixing bugs, or closing a clear regression gap, not to pad percentages.
- Treat wrapper files such as `express.d.ts`, `firebase.ts`, `supabase.ts`, `logger.ts`, `server.ts`, and `not-found.ts` as low-priority test targets unless they gain meaningful logic.

## Branch Protection (`master`)

| Rule | Setting |
|---|---|
| Required status check | `Backend` |
| Branches up-to-date | Required before merge |
| Include administrators | Yes - no bypass |
| Force-push | Blocked |
| Branch deletion | Blocked |

## Smoke Checks

Run from `backend/`:

```bash
npm run smoke:live
```

Set `BACKEND_BASE_URL` to target a non-production backend.

The smoke script validates:

- `GET /api/v1/health` returns healthy status
- score lookup works for an existing player
- attempt flow works end to end: start -> submit answer -> finalize
- `POST /api/v1/players/:playerName/record` returns `410 LEGACY_SCORE_ENDPOINT_DISABLED`
- replay-safe finalize remains idempotent

If the smoke script fails with `PGRST205`, the `score_attempts` schema migration is missing in Supabase.

## Observability

Backend request logs now emit a stable JSON field set for normal responses, rate-limit warnings, and unhandled 5xx failures:

- `requestId`
- `route`
- `method`
- `statusCode`
- `latencyMs`
- `remoteIp`
- `forwardedFor`
- `requestClass` (`public_read`, `public_write`, `reset`, `admin`)

Render logs are the source of truth for this slice. Elastic/OpenSearch is intentionally out of scope unless the current JSON logs prove insufficient.

Operator search patterns:

- repeated reset attempts: `requestClass:"reset"` or `event:"rate_limit_exceeded" limiter:"reset"`
- repeated admin auth failures: `requestClass:"admin" statusCode:401`
- 5xx spikes: `statusCode:>=500` or message `Unhandled request error`

## Dependabot

`.github/dependabot.yml` opens weekly PRs for `backend/` npm updates every Monday:

- `@types/*` packages grouped into one PR
- major bumps for `express` and `zod` ignored for manual review
- maximum 5 open Dependabot PRs at a time

## Environment Variables

Required for the backend:

- `NODE_ENV`
- `PORT`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGINS`
- `ADMIN_API_KEY`

Optional FCM:

- `FCM_PROJECT_ID`
- `FCM_CLIENT_EMAIL`
- `FCM_PRIVATE_KEY`

Optional tuning:

- `LOG_LEVEL`
- `READ_RATE_LIMIT_WINDOW_MS` / `READ_RATE_LIMIT_MAX`
- `WRITE_RATE_LIMIT_WINDOW_MS` / `WRITE_RATE_LIMIT_MAX`
- `RESET_RATE_LIMIT_WINDOW_MS` / `RESET_RATE_LIMIT_MAX`
- `ADMIN_RATE_LIMIT_WINDOW_MS` / `ADMIN_RATE_LIMIT_MAX`

## Legacy Notes

- `supabase/scoreboard_setup.sql` at the repo root is legacy history only - do not use.
- `backend/supabase/backend_schema.sql` is the live schema source of truth.
- `POST /api/v1/players/:playerName/record` is disabled and returns `410`.

## Open Questions

- Should Render and GitHub Pages continue to ship from the same repository long term, or should the backend split into its own repo later?
