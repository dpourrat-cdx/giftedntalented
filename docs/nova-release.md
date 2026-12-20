# Nova Quest static release (historical)

**Do not use this procedure for a live rollout or rollback.** The current
English, French and Spanish clients require the guest API. Start with
[Nova guest release operations](nova-operations.md), including the current
and recovery catalogs. Restoring these historical static files could
strand browser saves and re-publish the old question bank.

This runbook covers the bilingual **practice game**. A hash or a passing
automated score check is not independent approval of a question, its
translation or its difficulty. Do not present the results as an assessment.

## Scope and preflight

- Target: the existing GitHub Pages project path `/giftedntalented/`.
  The Render root build is a separate deployment and a different browser
  storage origin. Never promise that a player will carry over between them.
- Candidate: `practice-2026-12-v2`. The digest of the 15-entry partition map is
  `cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d`.
  The static inventory is `f5f6efeb13583699696a91b99bf2778c144a1ed78c42cafda2b94e785dea75f2`
  (799 entries, including both index files and the recovery page).
- Confirm authorization to publish **this** catalog before pushing any
  branch containing it to a public repository. Player questions, choice IDs
  and answer keys are available to anyone who can download the files.
  Never upload authoring history, review packets, local test profiles, notes,
  test codes or credentials. The optional book shortcut is not authentication.
- Use the clean public checkout, not an authoring branch. Compare against
  current `master` and any overlapping PRs. Inspect changes to the 15
  payloads, entry points, versioned assets, tests, inventory pin and docs.
  Leave `_config.yml` active: adding `.nojekyll` would bypass exclusions.
  There is no Nova Quest database migration, new service or secret.

Run with Node 22 from the repository root:

```sh
npm --prefix backend ci --ignore-scripts
npm --prefix backend run check
npm --prefix backend test
npm --prefix backend run test:coverage
npm --prefix backend run build
npm --prefix backend audit --audit-level=high
node scripts/render-static-build.mjs
git diff --check
```

Treat audit findings separately from the required CI checks. The static
builder rejects a changed inventory before replacing its output. If a byte
changes, investigate first and repeat the release checks on the new artifact.
Do not fix hash mismatches by automatically adopting new hashes.

## Release and smoke checks

1. Follow [CONTRIBUTING](../CONTRIBUTING.md) for the PR, required checks,
   Sonar analysis, review ownership, approval and merge. Preserve the last
   working SHA and verified inventory. A green local test is not a CI pass.
2. Wait for the Pages deployment for the merged SHA. Verify the published
   entry points, `nova/data/catalog.json`, exact partition hashes and
   versioned files against the reviewed tree. Do not rely on a home-page
   screenshot. A missing URL must return 404 with working recovery links.
3. In disposable profiles, visit both `/giftedntalented/` and
   `/giftedntalented/nova/` on the same origin. Check English and French
   on mobile and desktop. Start Quick Practice without story steps; answer,
   reload via the other entry and resume at feedback. Finish and check
   the score after a browser restart. The app must fetch only its own files.
4. Resume a v32 test game on the same origin, preserving choices, timer and
   earned totals. Complete Full Adventure. Check book access, the earned
   ending, story progression, the active player's report and a second
   player's empty shelf. Check reduced motion, keyboard access, text
   enlargement, storage failure and the no-voice fallback. Do not clear
   a real player's data to test this.
5. Record SHA, inventory, actual origin, browser/device, result and time.
   Do not point another host at this tree, change Render settings, run the
   write-capable Classic smoke suite or use a production database to test
   this release.

## Recovery

- Before any V2 sessions exist, a reviewed PR can restore the last known
  working tree (v32: `e3232868893baaeb314441a4795269e7cb01eabb`).
- **After play begins, prefer a forward fix.** v32 cannot display unfinished
  V2 rounds. Opening v32 without starting another game leaves the checkpoint
  intact, but starting that same activity and difficulty can overwrite it.
  Reverting the website does not restore your users' browsers.
- If play must stop, coordinate an authorized maintenance release with the
  owner. Serve a bilingual static notice for both entry points and 404,
  without JavaScript, question catalog or stored-data cleanup. Check the
  catalog is unavailable and an already-open setup cannot start a new round.
  A page already in play may still finish with its loaded data; a static
  host cannot revoke downloaded files or guarantee a cache flush.
- Restore the exact verified V2 edition on the same origin or a compatible
  reviewed fix. Test a real checkpoint in a disposable profile, language,
  book access and score history before reopening. Tell families to keep
  the same browser profile and not clear site data. Never switch them to
  another host as a substitute for recovering their progress.
