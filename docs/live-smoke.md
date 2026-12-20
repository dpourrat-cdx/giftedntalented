# Nova production smoke

From `backend/` with Node 22 and the locked dependencies installed:

- `npm test -- live-smoke.test.ts` runs offline with mocked HTTP.
- `npm run smoke:live` checks public production. No credentials, environment file or local server required. Exit code 1 means a check failed.

## What a pass means

The monitor makes only unauthenticated GET requests. It refuses redirects and does not execute downloaded code.

- [Pages root](https://dpourrat-cdx.github.io/giftedntalented/) and [Nova](https://dpourrat-cdx.github.io/giftedntalented/nova/) serve Nova Quest shells pointing at the version in `nova/data/catalog.json`. The catalog must specify the production API, grades 1-5 and English, French and Spanish. The versioned entry module must load as JavaScript and contain the catalog bootstrap.
- [Nova v2 readiness](https://giftedntalented.onrender.com/api/v2/nova/ready) allows the Pages origin, satisfies the guest protocol and world map contract, and advertises start and resume. Drain mode fails. Only the active release counts when matching the catalog ID and digest. All Pages locales must be supported.

- The previous bilingual release must remain available with its exact digest in resume-only mode. Change that pin only during a reviewed migration or retirement.

This replaces the Classic write-and-cleanup test. It never calls v1 health (which queries the scores table), connects to a database, opens a run, submits answers or reads a question bank. A pass does not verify browser execution, grading or storage.

## Failure handling

Pages requests have a 15-second timeout each. Readiness runs concurrently with Pages and gets at most three 45-second attempts, with 30 seconds between attempts (195 seconds total). Only transport errors, timeouts and HTTP 408, 429, 502, 503 or 504 are retried. Contract mismatches fail without retry. Logs identify the failing check without printing response bodies.

When enabled, Live Smoke runs at 00:17, 06:17, 12:17 and 18:17 UTC or by manual dispatch. Only the separate failure job has issue-write permission. It reopens [#143](https://github.com/dpourrat-cdx/giftedntalented/issues/143) if closed and maintains one marked bot comment linking the latest failed run. Check that run for install failures, delivery errors or catalog drift. Success does not close the issue automatically.
