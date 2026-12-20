# Question quality

The game contains only a link to the reporting service. The service returns
404 unless separately configured. The writer is off unless
`NOVA_QUALITY_ENABLED=true`. No owner credentials, reports, question data
or login forms are bundled with the static game. Never distribute exports,
private catalogs, credentials or the standalone analyst session URL.

## Owner access

Open For parents and tap its heading five times in four seconds, or use
Ctrl+Shift+A in the dialog. A bookmark with `?admin=1` before the route
fragment also reveals Administration. This flag is public and grants no
permissions. The link opens Question quality in a separate tab. Use the
administrator password, not a reading code, API key or game profile.
Sign out before returning a shared device to another person.

The login and report live together at `/nova-admin/` on the backend.
Requests are same-origin, without guest CORS or v1 logging. Sessions are
host-only, HttpOnly, SameSite=Strict, Secure on HTTPS, restricted to the
admin path, and expire after 15 minutes. Five failed sign-ins per client
address in 15 minutes trigger throttling. This is for one service instance;
restarting ends all sessions. Only items matching the active manifest and
revision in the current session's latest report can be inspected.

## Rehearsal

Use Node 22 from the backend directory. Install the locked dependencies
(including dev dependencies), then run `npm run check`, `npm run test:coverage`,
`npm run build` and `npm run quality:test`. The SQL tests run on disposable PGlite.
The optional end-to-end preview needs the matching private authoring checkout
and the same historical fixtures as the integration tests.

```sh
npm run quality:preview -- /absolute/path/to/private-checkout /private/folder/report.html
```

Play on 127.0.0.1:4210. The parent link and the generated local HTML file
open the report on 127.0.0.1:4211. Pass a launcher filename in a private
directory outside the site and repo. Its sibling `Nova-local-admin.txt`
contains the random rehearsal password (owner-readable only). To rotate,
stop the preview, move the password file to a private archive, then restart.
Never reuse the local password online.
Sample counts are illustrative. Select Local play and refresh to see this
session's results. Restarting loses the disposable DB and rehearsal signing key;
it does not clear browser storage. No cloud configuration is required.

## What is counted

- Only successful server validations of an answer or an active question's
  timeout. First stored outcome for a run/question wins, even after retries,
  changing language, restoration or another submission. Old receipts replayed
  after retention expires may count again. A replay as a new run counts again.
  No separate skip action exists. Unseen remaining questions do not count.
- The first committed outcome can differ from the first click if concurrent
  requests race or a write is lost. The writer runs after grading, has bounded
  concurrency and no durable queue. Disruptions can undercount; watch for
  `nova_quality_unavailable`. Results are diagnostic, not financial or score data.
- A language label (en/fr/es) comes from Content-Language at submission,
  not browser locale. It is a client hint, not attested. Missing, unsupported
  or invalid values become unknown. Catalog, item, grade, difficulty, skill,
  revision and correctness come from the verified run and server grading.
- Counters are per UTC day. Correct / (correct + incorrect), weighted by
  submitted attempts, not unique children. Timeouts are separate. Under 20
  answers is a small sample; below 40% with at least 20 is a review prompt,
  not a verdict. A version at least 25 percentage points below the best other
  known language for the same item and revision is also flagged if both have
  20 answers. Compare before filtering. Differences in who plays each version
  can affect the result. Peers exclude the item and match catalog, language, grade,
  skill and difficulty. CSV includes all filtered rows, no prompts or keys.
- The separate retry table stores a day and a one-way digest of a domain tag,
  random run ID and item ID. Treat it as restricted: someone who already knows
  a run and item can compute that digest. No names, profiles, raw selections,
  run IDs, scores, receipts, IPs or other device identifiers are stored by
  this feature. Review provider logging separately.

## Hosted activation checklist

For Supabase shared poolers only, the reporting clients use the public
[Supabase Root 2021 CA](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt)
from Database Settings. Keep hostname verification on. Check for rotation
before 26 April 2031; verify the replacement fingerprint from the project
dashboard and update the certificate and regression test together. Never
disable TLS verification or extend trust for the entire Node process.

1. Review the parent notice, data minimization, access, retention, log settings,
   expected row counts, backup retention and no-cost headroom. Get explicit
   approval. Test on an isolated non-production database first.
2. Apply the reviewed migration `20261219235255_nova_question_quality.sql`
   once with a database owner, in a transaction. Do not expose the schema in
   the Data API. Roles start NOLOGIN. Inspect inherited/PUBLIC and default
   privileges including unrelated functions. Give each its own restricted
   login and secret via the approved admin channel. Verify the writer can only
   call record_attempt in this schema, reader only report, neither can read
   tables, and anon/authenticated cannot call either. Never use an admin,
   service role, or the catalog credentials.
3. Schedule `select nova_quality.prune();` daily as owner in UTC, verify
   eviction on both tables and monitor failures before enabling collection.
   The migration defines the 90-day cleanup but does not schedule it. Allow
   one retry row per first attempt and one daily counter per observed
   catalog/item/revision/language. Check size and connection limits in staging.
4. Deploy the disabled writer and matching client first. Set only the dedicated
   `NOVA_QUALITY_WRITER_URL` on the backend. Use a TLS-verified Postgres
   connection URI with no query parameters; supports a role.project pooler
   username. Enable the switch only after the preceding checks. Verify a
   synthetic run, a retry, one timeout, missing language and store failure.
5. To enable hosted reading independently of collection, configure the
   restricted TLS `NOVA_QUALITY_READER_URL` and `NOVA_QUALITY_DASHBOARD_HASH`
   secrets on the Nova backend. Use a password manager to generate a unique
   32-character random ASCII password and keep it private. Generate its bcrypt
   digest offline with cost 12 using bcryptjs. Supply only the digest to the
   host. Do not put credentials in command arguments, GitHub or the game.
   The active catalog supplies matching text. Check the exact HTTPS host,
   proxy IP and protocol, failed-login rate, cross-origin denial, expiry,
   multi-tab logout, disabled-state 404 and authenticated report with test
   data before publishing a game link. Never route admin traffic via Pages.
6. Rotate the dashboard password by replacing the hash and restarting;
   confirm all prior sessions and the former password fail. Disable the
   dashboard by removing both reader settings and restarting. This does
   not stop counting. Disable writing independently by unsetting the enable
   switch and writer URL and restarting. For full rollback revoke both
   logins, check normal grading and verify no further counts. Keep retention
   running for existing rows. No destructive rollback is needed.

Optional standalone analyst tool: on a trusted owner machine only, give
`npm run quality:report` the reader URL via the process environment, plus
optional `NOVA_REPORT_CATALOG_DIR` for a matching local catalog. Its temporary
loopback capability works only until the process exits. This separate mode
is neither mounted on the backend nor enabled in the signed-in preview.
