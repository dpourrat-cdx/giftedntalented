# Nova Quest

Choose a grade (1-5) for Quick Practice or five illustrated adventures. The 25 stories and books are available in English and French; questions and explanations are in English. Full Adventure has eight chapters, 64 puzzles and five endings. Finish both opening stories, then each next adventure to unlock the following one.

**Live app:** `https://dpourrat-cdx.github.io/giftedntalented/`
**Backend health:** `https://giftedntalented.onrender.com/api/v1/health`

## Architecture

| Layer | Technology | Location |
|---|---|---|
| Frontend | Static HTML/CSS/JS | GitHub Pages - repo root |
| Backend | Node.js 22 + Express 5 + TypeScript | Render - `backend/` |
| Database | Supabase (Postgres) | Managed service |

Nova Quest is a static guest game. It reads its versioned assets and question bank from the same origin, and never calls the Classic API. My scores shows last and best results for each activity and difficulty. Unfinished games retain question and choice IDs, picks and any timer in this browser profile on this origin. Resuming verifies the question bank again. Finishing discards individual picks from storage. A bank revision invalidates unfinished attempts but retains totals. Parents can clear scores and unfinished games without relocking books. There are no accounts: people sharing a browser profile share progress. Switching hosts, private browsing or clearing site data can make previous results unavailable. [Safari tracking prevention](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) can also erase scores, unfinished games and unlocked books after seven days of Safari use without interacting with this site. The browser can retain language, completed titles and the latest illustrated ending. The Parents reading code opens books only for this document. It is a convenience feature, not authentication; the public content and answers are downloadable. Do not put codes or private materials in this repository.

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

GitHub Pages uses the project root under `/giftedntalented/`. `_config.yml` excludes the Classic scripts, tests, tools and backend. Render serves `render-static/` at `/`. The build verifies the inventory before copying only `index.html`, `404.html` and `nova/`, then adjusts the recovery links for the root mount. Both entry paths on the same host share progress. The Classic HTML is retained as a regression fixture, not the home page. Do not run a live backend write as a frontend test.

**Build integrity:** Any change to `index.html`, `404.html` or any file under `nova/` (including an untracked macOS `.DS_Store`) stops the Render build before it replaces the last good output. Check the diff and unexpected files first. Never accept an unexplained hash. After an intentional release, verify the new asset directory and references, then update the inventory SHA-256 in **both** `scripts/render-static-build.mjs` and `backend/frontend-tests/nova-public.test.ts`. Update the tested asset ID, imports and file count if applicable. Rerun `npm --prefix backend run test:coverage` and the static build.

## Key Docs

| Doc | Purpose |
|---|---|
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Multi-agent workflow, branch naming, local dev, merge checklist, test expectations |
| [`docs/README.md`](docs/README.md) | Documentation index and purpose of each repo doc |
| [`docs/product-spec.md`](docs/product-spec.md) | Classic reference only: mission flow, scoring and parent controls |
| [`docs/architecture.md`](docs/architecture.md) | Nova Quest static hosting and Classic backend release workflow |
| [`docs/backlog.md`](docs/backlog.md) | Live backlog of open work only |
| [`docs/backend-api-spec.md`](docs/backend-api-spec.md) | Current backend API reference |
