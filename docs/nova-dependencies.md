# Nova backend dependency review

Local snapshot, 2026-12-20, based on `70e5da4`. Node 22.24.0, npm 10.9.9.
This covers the dependency portion of #185 only. It is not a deployment check
or an owner decision on residual risk.

| npm audit scope | Critical | High | Moderate | Low |
| --- | ---: | ---: | ---: | ---: |
| Production, before | 0 | 0 | 10 | 1 |
| Production, updated lock | 0 | 0 | 8 | 0 |
| Including development, updated lock | 0 | 0 | 8 | 0 |

## Changes

- Reproduced #162 on the current lock: `@types/node` 25.6.0 to 26.1.1
  and `@types/supertest` 7.2.0 to 7.2.1. The runtime remains Node 22.
  The declarations can describe newer APIs; keep testing on Node 22.
- No direct runtime range changed. Updated `fast-xml-parser` to 5.12.1,
  `semver` to 7.8.6 and `@tootallnate/once` to 2.0.1. Storage 7.22.0
  removes its direct `uuid` 8 dependency, but indirect copies remain.
- Refreshed development tools within their ranges, including Vite 8.4.4,
  Vitest and coverage 4.1.12, PostCSS 8.5.35 and Undici 7.30.5.
  This cleared the additional full-tree findings.

## Proposed disposition for #185

**Defer the Firebase major upgrade for owner review before activation.**
The eight moderate entries represent one [UUID advisory, CVE-2026-41907](https://github.com/advisories/GHSA-w5hq-g745-h8pq)
and seven dependent packages, not eight independent flaws.

- `firebase-admin` 13.10.0 installs optional `@google-cloud/firestore`
  7.11.6 and `@google-cloud/storage` 7.22.0. Their dependency chains
  include `google-gax`, `gaxios`, `retry-request` and `teeny-request`.
  The three direct consumers of `uuid` resolve 9.0.1.
- The advisory concerns partial writes with caller-provided output buffers
  in UUID v3, v5 or v6 methods. In the installed JavaScript,
  `google-gax/build/src/util.js`, `gaxios/build/src/gaxios.js` and
  `teeny-request/build/src/index.js` call `v4()` without a buffer.
  [Firebase setup](../backend/src/lib/firebase.ts) and the
  [push service](../backend/src/services/push.service.ts) use Admin app
  and Messaging, not Firestore or Cloud Storage. No affected call was
  identified in this tree; the vulnerable package is still installed.
- The fix starts at `uuid` 11.1.1, outside all three 9.x ranges.
  npm flags `gaxios` as fixable, but Storage requires 6.x and the
  compatible resolution still uses UUID 9. npm proposes Admin 14.7.0
  for the chain. Do not force that migration or override UUID across majors.
- Recheck when the lock or Firebase usage changes, or before activation,
  whichever comes first. Prefer a compatible upstream fix. Otherwise test
  Admin 14 separately on Node 22, including startup without credentials,
  mocked messaging success and failure, and both audit scopes. Escalate
  immediately if an affected call appears or severity increases.

## Recheck locally

Run from `backend/` with Node 22:

```sh
npm ci
npm ls --all
npm ls --omit=dev --all uuid
npm audit --omit=dev --audit-level=high
npm audit --audit-level=high
npm run check
npm run test:coverage
```

The audit threshold controls exit status, not which findings are reported.
The coverage script also runs the backend build and quality tests.
Local results: 780 tests across 66 files and 6 quality tests passed.
No special install flags are required for peer resolution.
