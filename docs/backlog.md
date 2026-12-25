# Backlog

This file tracks open work only.

Use the durable docs for system details and settled decisions:

- `docs/architecture.md`
- `docs/backend-api-spec.md`
- `docs/decisions/frontend-header-security.md`
- `docs/decisions/reset-route.md`
- `docs/decisions/explorer-name-model.md`
- `docs/decisions/data-retention.md`
- `docs/decisions/data-processing-agreements.md`
- `docs/decisions/data-breach-response.md`
- `docs/plans/privacy-parent-safety.md`
- `CONTRIBUTING.md`

## Working Assumptions

- Privacy & Parent Safety remains Claude-owned unless explicitly redirected.

## Priority 1: Security Hardening

- [ ] Plan migration off deprecated Firebase token messaging before removing support. Re-audit after dependency changes. [Scope and tests](nova-dependencies.md).
- [ ] Stop returning raw upstream/internal error details in production API responses; keep public error codes stable and log Supabase/provider details server-side with request IDs.
- [ ] If a header-capable host or proxy is chosen later, add real CSP reporting and frame-ancestor protection there.

## Priority 2: Privacy And Parent Safety

Claude owns this priority. Codex should stay out of that implementation track unless explicitly redirected.

- [ ] Treat the current privacy-policy step as a draft/WIP release only; before calling Priority 2 complete, replace placeholder operator/contact details with owner-provided values and reconcile the live policy wording with the actually shipped controls.
- [ ] Before any privacy-policy page is published on GitHub Pages, get the real operator name and working contact email from the repo owner, add them to `privacy.html`, and restore the privacy-policy links in the consent notice and footer.
- [ ] Implement per-child deletion (`DELETE /api/v1/admin/players/:playerName/records`) so one child's records can be removed without clearing all saved data.
- [ ] Turn the retention plan into implementation, including a durable `last_active_at` signal for score retention and a cleanup mechanism that matches the documented policy.
- [ ] Capture the explorer-name model decision as a durable ADR and add the chosen guardrails for name input.
- [ ] Replace the browser prompt-based parent reset flow with a dedicated parent controls panel that can also host deletion/export actions cleanly.
- [ ] Publish a privacy policy and choose the consent/operator-information approach required to ship it responsibly.

## Priority 3: Testing And Operations

- [x] Open Winter magic by default on first visit with one gift action. Keep Sunny skies selectable, nicknames optional and returning players' saved looks intact.
- [x] Add 24 wardrobe items, daily chests and interactive chapter maps. Keep rewards scoped to the current local player.
- [x] Start at 0/24 and show each unlock rule: 14 completed-practice or adventure-badge rewards, seven daily crowns, Space sky for three worlds in a week, Star pin for five stamps and Compass pin for two worlds in a visit.
- [x] Open Bookshelf first in My Collection. Pair it with Passport for unlocking books, then My Look with Missions for unlocking items. Remove the separate shirt shortcut from Home. Scroll the My Look portrait with the items so it never covers them. Link Where to next? to Passport and earned rewards to Story Only. Keep saved runs available from setup and For parents > Scores.

- [x] Use a 700 ms delay for correct answers in Nova practice and adventures, with manual advance and pause protection.

- [x] Support timed 32-question adventures and focused Quick Practice in the Nova API while preserving legacy receipts.
- [x] Package the matching Nova client with difficulty endings, Collection stars, checkpointed clocks and focused practice.
- [ ] For any rollback after the shorter adventures launch, retain support for both 32- and 64-question saves, scores and receipts. Do not restore a 64-only client.
- [x] Scope narrow reader ending-picker rules to the finale container.

- [ ] Spanish: independent native-language content review remains outstanding. The language picker uses the language name only; keep the deployed `practice-2026-12-es-beta1` ID for save compatibility.

- [x] US19: checked the Pages inventory and pinned v33 fixture in CI. The fixture stays in ignored backend/.nova-v33.
- [ ] US21/22: rerun the checked local grading and 30-player harnesses after release changes. Staging performance and real device testing are separate gates.
- [ ] US20: keep reader privileges, rotation, proxy setup and disclosures aligned with [operations](nova-operations.md).
- [ ] US22: exercise #194 automatic catalog recovery in staging with an interrupted boot, verify drain mode and measure time to readiness. Local backoff and outage tests passed. US18 adds resume-only backoff and isolates guest traffic from v1 logging. Verify proxy hops on the deployed service.
- [x] #165 local request-path upgrade: Express 5.3.0, body-parser 2.4.0 and Zod 4.6.7. Locked install and 715 tests passed.
- [x] Reproduced the two #162 type updates on the current lockfile in #213. [Audit and follow-up](nova-dependencies.md).
- [ ] #143: verify the [read-only monitor](live-smoke.md) on Actions after restoring its schedule.

- [ ] PR #164: review the remaining Sonar maintainability findings in a dedicated pass on the authoring source, then rebuild the versioned assets. Extract nested display conditionals (S3358) and split complex render and session helpers (S3776) in main, core/progress and views (dialog, insights, play, players, scores and setup); combine adjacent pushes in main (S7778). These are intentional readability follow-ups, not reliability exemptions. Keep the tested bilingual answer, navigation and saved-game behavior intact. The release patch handles the bank ordering, narration scan and explicit error constructors separately.

- [x] Trilingual release (#209, #210): verified hosted catalog access and v33 recovery. Regression coverage checks both starter orders for story 3 in every grade.

- [x] Cover PR #163 follow-up: guard against Safari-incompatible lookbehind, test framed startup and verify score recovery and cross-tab resets.

- [x] PR #163: verify Nova Quest guest scores across browser restarts, isolate the public game from preview releases and cover the Render build in CI.
- [ ] After publication, verify both entry points, missing-page recovery and returning scores on each host.
- [x] Prepare the bilingual practice build: 15 grade/difficulty partitions, 42 entries per skill, rotation across five adventures, local players and v32 compatibility tests.
- [ ] Record content authorization for the exact expanded catalog separately from independent English and French editorial reviews. Mechanical checks do not establish age suitability or unique reasoning.
- [ ] Verify English, French and Spanish recording recovery and on-device fallback, touch behavior and returning profiles on physical phones and tablets. Test blocked storage without clearing family data.
- [ ] Retain a compatible recovery route. v32 cannot see unfinished V2 games and can overwrite a matching slot. See [Nova release](nova-release.md).

- [ ] Nova question backend (epic #165): US01 [baseline and follow-up](nova-question-backend-baseline.md). Open: confirm the deployed Render revision, auto-deploy, rollback controls, service limits and cost with the owner. Recheck a real next-day return on the approved candidate.

- [x] [Epic #165](https://github.com/dpourrat-cdx/giftedntalented/issues/165): US01-US19 delivered. See [contract](nova-api-v2.md) and [catalog](nova-catalog-release.md). Keep private exports out of Git and route all content changes through QA.
- [ ] Retain support for v32/v33 saves until an explicit retirement decision. Rehearse receipt key rotation without dropping retained verification keys.
- [ ] US20-US24: complete the outstanding checks in [#185](https://github.com/dpourrat-cdx/giftedntalented/issues/185) through [#189](https://github.com/dpourrat-cdx/giftedntalented/issues/189). Distinguish local tests, staging, manual device checks and live verification.

- [ ] Add backend observability for unusual public write bursts, repeated reset failures, and backend error spikes, starting with request/error telemetry and searchable logs rather than child-level product analytics.
- [ ] Add a lightweight CI check that compares the frontend-generated question bank with `backend/src/lib/question-bank.data.json` so backend answer validation cannot drift from the rendered questions.
- [ ] Add root-level ignore rules or cleanup guidance for generated local artifacts such as root `node_modules/`, `backend/coverage/`, `test-results/`, and agent worktrees.
- [ ] Reconcile `render.yaml` preview-service configuration with the intended durable Render setup; the current static preview entry is branch-specific and should not silently become production infrastructure.

## Priority 4: Android And Accounts

- [ ] Choose the Android delivery approach for the current app and document the path to Google Play release, including packaging strategy, app identity/assets, signing, privacy/support metadata, internal testing, and production rollout steps.
- [ ] Define the minimum Android-ready product changes needed for Play release, including mobile install/runtime behavior, offline/failure handling expectations, and any app-shell or hosting changes required by the chosen packaging approach.
- [ ] Design parent account ownership around passwordless email-code login using the existing Supabase stack, with no password flow.
- [ ] Define what parent login unlocks, including cross-device score retrieval, future parent controls, and any account-bound export or management actions.
- [ ] Keep score tracking server-side for monitoring and operations even without login, but do not let children retrieve historical scores later unless a parent account flow is in place.
- [ ] Separate child play from parent account actions clearly in the UX so children can play without credentials while parent-only retrieval and management stay behind the email-code flow.

## Priority 5: Product And Content Improvements

- [ ] Question quality: [parent shortcut, read-only login, aggregate report and default-off writer](../backend/scripts/quality/README.md) tested locally. Before hosted activation: approve parent notice and SQL, verify restricted roles, daily retention, capacity, TLS proxy, credential rotation and throttling. The dashboard and collection have separate switches. No production metrics yet.
- [x] Narration: provide on-demand recordings for all 25 worlds in English, French and Spanish (875 tracks per language), including adventure scenes, book chapters and alternate endings. Keep the studio, voice models and uncompressed masters private.
- [ ] Finish human editorial listening in all three languages, including name pronunciation, dialogue handoffs and level consistency on phone speakers.
- [ ] Add a parent-friendly storyline selector so future story packs can be chosen without editing code.
- [ ] Move storyline packs out of the main JS bundle into dedicated content files or JSON.
- [ ] Add a story-content validation helper for mission text, endings, and artwork references.
- [ ] Give Story Only mode its own finale or report path instead of reusing the score-banded result screen.
- [x] Add printable bilingual summaries by grade, difficulty and skill for each local player.
- [ ] Evaluate missed-question review separately without retaining individual answers after completion.
- [ ] Add the remaining mission-complete artworks and gallery improvements.

## Next Recommended Delivery Slice

Priority 2 stays on Claude's side. The next recommended Codex-only slice is:

1. **Priority 1: error-response hardening** - remove internal provider details from public API errors while preserving stable public error codes and request-ID-backed server logs.
2. **Priority 4: Android and account planning** - define the Google Play delivery path and parent passwordless account model before implementation work starts.
