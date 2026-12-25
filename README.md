# Nova Quest

Choose a grade (1-5) for an eight-question Quick Practice or five illustrated adventures in English, French or Spanish. Full Adventure has eight chapters of four puzzles and five endings. Answer all 32 and get at least 26 right (80% or more) to earn the story badge and unlock the book. Scores of 0-19 give ending 1; 20-25 give ending 2. A timeout with unanswered questions cannot exceed ending 2. Passing on Standard earns ending 3, Advanced earns ending 4, and Gifted Challenge earns ending 5. Story Only defaults to the highest ending recorded for that player and story, with all lower endings selectable on the final page. Pass both opening adventures in either order, then each following adventure in sequence. Collection keeps the highest star rating for each badge: Standard (1), Advanced (2) or Gifted Challenge (3).

Full Adventure includes 32 minutes of answering time. Back saves the question, answer order and remaining time in this browser. Return to the same player and choose Resume in the adventure or My Collection > Scores. Choose an earned badge in My Collection to read its story. Quick Practice offers eight questions in a single skill or one from each of the eight skills. It is untimed and awards no stars. Each skill and difficulty has its own saved round and scores, separate from mixed practice.

**Live app:** `https://dpourrat-cdx.github.io/giftedntalented/`
**Backend health:** `https://giftedntalented.onrender.com/api/v1/health`

## Architecture

| Layer | Technology | Location |
|---|---|---|
| Frontend | Static HTML/CSS/JS | GitHub Pages - repo root |
| Backend | Node.js 22 + Express 5 + TypeScript | Render - `backend/` |
| Database | Supabase (Postgres) | Managed service |

Nova Quest serves the story reader and audio as static files. Full Adventure and Quick Practice use the Nova question API for selection and grading. The 5,040 questions are practice material, not validated assessments.

All 25 stories have recorded AI voices and music in English, French and Spanish. Choose **Read page aloud**, **Écouter la page** or **Escuchar la página** to load just that passage. Changing language or leaving the page stops playback. If a recording fails, the game can use a matching on-device voice; it never sends the passage to a remote speech service.

Up to six players can keep separate scores, unfinished rounds and books in one browser profile. Anyone with access can change players; nicknames are optional and should not be real names. The first player keeps existing guest saves. The browser remembers choice and question IDs, picks and remaining time for unfinished rounds. On resume the game checks the bank and re-scores the saved choices. Only compatible versions can resume. Completion discards individual picks. The game also stores the latest and best scores, recent question family IDs, language, unlocked titles, most recently earned endings and up to 20 game summaries per grade. Parents can print a progress report or clear that player's results without relocking earned books.

There are no accounts or cross-device sync. Switching hosts, private browsing or clearing site data can make results unavailable. [Safari tracking prevention](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) can also erase scores, unfinished games and unlocked books after seven days of Safari use without interacting with this site. The optional reading code under Parents > Settings opens books only for this document. It is a convenience feature, not authentication. Content and answers are downloadable. Do not put codes or private materials in this repository.

The original backend, its stored records and regression fixtures are separate. The older technical documents below describe Classic unless explicitly marked Nova Quest.

## Quick Start

### Backend

```bash
cd backend
npm ci
npm run check
npm test
npm run dev
```

### Frontend

```bash
node scripts/render-static-build.mjs
npx serve render-static -l 3000
```

GitHub Pages uses the project root under `/giftedntalented/`. `_config.yml` excludes the Classic scripts, tests, tools and backend. The Render build targets `render-static/` at `/`. The build verifies the inventory before copying only `index.html`, `404.html` and `nova/`, then adjusts the recovery links for the root mount. Both entry paths on the same host share progress. The Classic HTML is retained as a regression fixture, not the home page. Do not run a live backend write as a frontend test.

**Build integrity:** Any change to `index.html`, `404.html` or any file under `nova/` (including an untracked macOS `.DS_Store`) stops the Render build before it replaces the last good output. Check the diff and unexpected files first. Never accept an unexplained hash. After an intentional release, verify the new asset directory and references, then update the inventory SHA-256 in **both** `scripts/render-static-build.mjs` and `backend/frontend-tests/nova-public.test.ts`. Update the tested asset ID, imports and file count if applicable. Rerun `npm --prefix backend run test:coverage` and the static build.

See [Nova Quest release and recovery](docs/nova-release.md) before publishing or rolling back. An older edition may overwrite newer unfinished games.

## Key Docs

| Doc | Purpose |
|---|---|
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Multi-agent workflow, branch naming, local dev, merge checklist, test expectations |
| [`docs/README.md`](docs/README.md) | Documentation index and purpose of each repo doc |
| [`docs/product-spec.md`](docs/product-spec.md) | Classic reference only: mission flow, scoring and parent controls |
| [`docs/architecture.md`](docs/architecture.md) | Nova Quest static hosting and Classic backend release workflow |
| [`docs/backlog.md`](docs/backlog.md) | Live backlog of open work only |
| [`docs/backend-api-spec.md`](docs/backend-api-spec.md) | Current backend API reference |
