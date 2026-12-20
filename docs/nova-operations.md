# Nova guest release operations

Supersedes pre-backend launch notes for the trilingual guest site. The
[Pages root](https://dpourrat-cdx.github.io/giftedntalented/) and its
[nested entry](https://dpourrat-cdx.github.io/giftedntalented/nova/) share
one browser origin. The old Render frontend preview is separate. Do not
replace it, copy saves across origins or treat it as a Nova staging site.

## Invariants

- Confirm [readiness](https://giftedntalented.onrender.com/api/v2/nova/ready)
  before publishing assets. The active ID `practice-2026-12-es-beta1` and digest
  starting `8f3184cc` include English, French and Spanish. The legacy bilingual
  ID `practice-2026-12-v2` with digest starting `1b23373f` is resume-only. The
  beta suffix is a compatibility ID. Verify entire digests against the pinned
  release and Pages catalog, not just the prefixes here.
- New machines start disabled. Production uses storage, a restricted download
  identity, separately managed receipt signing keys and a distinct selection
  seed. Do not reuse a v1 admin or service key for Nova. Keep old verification
  keys, approved manifests and storage policies during upgrades and rollback.
- The guest interface has no account. Only the browser stores personal scores,
  profiles, pending runs and book access. Its random run IDs, signed receipts,
  settings, question IDs and choices travel to the API to grade and recover.
  No children or parents need a dashboard or reading password to play.
- With the optional [quality service](../backend/scripts/quality/README.md),
  count first accepted right/wrong/timeout events per question and run.
  Use 90 UTC calendar days for aggregates and retry keys. Count attempts,
  not children. No per-child dashboard, raw choices, raw receipts or names.
  No use of production data as an editorial answer key. Keep proxy/provider
  logging separate from application retention. Do not log request bodies,
  authorization headers, cookies, connection strings or passwords.
- Express trusts one proxy hop for client IP and HTTPS. Check the real proxy
  and rate limits at rollout; a local forwarded-header test is not that check.
  Production admin sessions require the exact Render HTTPS host and a single
  instance. Never expose the counters through Pages, CORS or a public schema.

## Rollout

1. Pin the previous and candidate commits, record the exact manifest pair,
   validate the public inventory and run CI. Verify no authoring tree, recordings,
   credentials or private catalog in the release. Compare the [dependency
   review](nova-dependencies.md). Confirm the actual dashboard and backend
   branch settings; render.yaml alone is not evidence of the running service.
2. Follow the [separate activation checklist](../backend/scripts/quality/README.md#hosted-activation-checklist)
   for permissions, automatic cleanup and capacity. Keep the writer off until
   the disclosure is present and permissions verified. Deploy the API first.
   Check health, readiness and allowed Pages CORS, then authenticated reporting.
   Reject an incorrect login; verify sign-out and revocation. Never use real
   children, production load tests or an incorrect answer to test the counter.
3. Publish the matching static site. Verify both entry URLs, 404 recovery,
   one synthetic practice answer, reload, a resumed game and existing earned
   reading access. Verify the parent shortcut, login, report filters and CSV.
   Count a retry only once. Never publish QA credentials or profiles. Run
   [Live Smoke](live-smoke.md); record any transient errors separately.
4. Watch errors, request delays and count growth; check the scheduled prune
   job and size after its first UTC run. Verify next-day recovery in the same
   profile in real time. Do not substitute synthetic clock runs for that check.

## Rollback

- If reporting fails, disable the writer and/or remove the dashboard reader
  and login hash on Render. Restart and verify normal guest grading. Disable
  the two dedicated logins if needed. Keep the daily purge running; do not
  drop data or restore the entire database.
- For client regressions, restore the last verified trilingual build (pre-#212:
  `3c29451`) through a reviewed revert, including inventory pins. Do not mix
  hashed directories or restore a two-language build over trilingual saves.
- For backend failures, keep the active and resume-only manifests available.
  Use drain if supported to stop new starts; restore the prior compatible
  service revision, keys, seed and settings. Confirm readiness, saved-run
  continuation and both entry points before allowing new starts again.
  Do not clear browser storage, replace the Classic service or rotate keys
  just to roll back a code revision.

## Hosting checks

Render built the backend from master with Node 22.22.0 on 2026-12-20.
Check the deployed revision and runtime again for every rollout. The
service returned independent Render and application request IDs, exact
Pages CORS and no-store on readiness. The app trusts one hop. Response
headers alone cannot establish the effective client IP; test throttling
with synthetic clients in an authorized environment before enabling owner
access. Do not issue a rate-limit burst against production.

Guest and owner routes run before the v1 request logger. This does not
prevent provider logging. The observed Render workspace offered seven
days of logs and no default external log stream. Recheck the service
and workspace after plan changes. [Render log visibility](https://render.com/docs/logging)
and provider retention are distinct from the 90-day database cleanup.
