# Nova backend dependency review

Audit as of 2026-12-20. Node 22.24.0, npm 10.9.9. The Render build at
`5b01975` used the repository pin, Node 22.22.0. Keep Node >=22.13 and <23:
the dev tools already require 22.13 and the production JWKS dependency
requires at least 22.12 in this line. No change to Render's runtime pin.

| npm audit scope | Critical | High | Moderate | Low |
| --- | ---: | ---: | ---: | ---: |
| Production, before | 0 | 0 | 10 | 1 |
| Production, #213 | 0 | 0 | 8 | 0 |
| Including development, #213 | 0 | 0 | 8 | 0 |
| Production, Admin 14.7.0 | 0 | 0 | 0 | 0 |
| Including development, Admin 14.7.0 | 0 | 0 | 0 | 0 |

## Changes in #213

- Reproduced #162 on the current lock: `@types/node` 25.6.0 to 26.1.1
  and `@types/supertest` 7.2.0 to 7.2.1. The runtime remains Node 22.
  The declarations can describe newer APIs; keep testing on Node 22.
- No direct runtime range changed. Updated `fast-xml-parser` to 5.12.1,
  `semver` to 7.8.6 and `@tootallnate/once` to 2.0.1. Storage 7.22.0
  removes its direct `uuid` 8 dependency, but indirect copies remain.
- Refreshed development tools within their ranges, including Vite 8.4.4,
  Vitest and coverage 4.1.12, PostCSS 8.5.35 and Undici 7.30.5.
  This cleared the additional full-tree findings.

## Follow-up for #185

- Upgraded Firebase Admin to 14.7.0 separately. This removes the vulnerable
  UUID dependency chain ([advisory](https://github.com/advisories/GHSA-w5hq-g745-h8pq)).
  Eight audit entries previously referred to one advisory through dependent packages.
  No forced major override or disabled optional dependencies.
- Lockfile deduplication matters: recheck clean installs with strict engines,
  including after regenerating the lock. Keep the test and build environments
  on compatible Node versions.
- The application uses app initialization and messaging only. Tests mock both
  Firebase entry points and cover missing configuration, lazy initialization,
  app reuse, batching, invalid registrations and provider failure. No live
  notification is sent. Track migration off deprecated token messaging before
  a future breaking release; see [Firebase release notes](https://firebase.google.com/support/release-notes/admin/node).
- Roll back the manifest and lock together if notification behavior regresses.
  Re-run both audits and re-open the UUID finding in that case.

## Recheck locally

Run from `backend/` with Node 22:

```sh
npm ci --engine-strict
npm ls --all
npm audit --omit=dev
npm audit
npm run check
npm run test:coverage
```

Local results: 811 tests across 68 files plus six reporting tests passed.
An install with the Render build flags made no further dependency changes.
