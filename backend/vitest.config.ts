import path from "node:path";
import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import { fixtureRoot, oldAssets } from "./scripts/nova-v33.js";

const repoRoot = path.resolve(import.meta.dirname, "..");
const v33 = fixtureRoot();
const { assetId } = JSON.parse(readFileSync(path.join(repoRoot, "nova/data/catalog.json"), "utf8"));
if (!/^[a-f0-9]{64}$/.test(assetId)) throw new Error("Unknown asset directory");

export default defineConfig({
  root: repoRoot,
  resolve: {
    alias: [{
      find: /^@delivered\//,
      replacement: path.join(repoRoot, "nova/v", assetId) + "/",
    }, {
      find: new RegExp(String.raw`^(?:\.\./)+${oldAssets}/`),
      replacement: path.join(v33, oldAssets) + "/",
    }],
  },
  server: {
    fs: {
      allow: [".."],
    },
  },
  test: {
    globals: true,
    env: { NOVA_V33_ROOT: v33 },
    environment: "node",
    include: ["backend/src/**/*.test.ts", "backend/frontend-tests/**/*.test.ts"],
    setupFiles: ["backend/src/test/setup.ts"],
    mockReset: true,
    typecheck: {
      tsconfig: "backend/tsconfig.test.json",
    },
    coverage: {
      provider: "v8",
      reporter: ["lcov", "text"],
      reportsDirectory: "backend/coverage",
      allowExternal: true,
      include: [
        "backend/src/**/*.ts",
        "nova/v/*/js/**/*.js",
        "app.js",
        "content.js",
        "frame-bust.js",
        "gamification.js",
        "question-bank.js",
        "scoreboard.js",
        "shared-random.js",
      ],
      exclude: ["**/*.test.ts", "**/test/**", "**/scripts/**", "**/frontend-tests/**"],
    },
  },
});
