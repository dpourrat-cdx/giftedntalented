// Owner utility, never mounted in the game server or included in Pages.
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { join } from "node:path";
import express from "express";
import helmet from "helmet";
import { dashboard, REPORT, reportRoutes } from "../../dist/routes/quality.js";
import { qualityDatabase } from "../../dist/services/nova/quality.js";
import { DEFAULT_LOAD, FileCatalogSource, loadRelease } from "../../dist/services/nova/catalog-provider.js";

const dir = import.meta.dirname;
export { REPORT };
const live = process.argv[1] === join(dir, "serve.mjs");

export async function serveReport({ sources, release, port = 4211, game, digest }) {
  const app = express();
  app.enable("case sensitive routing");
  const access = randomBytes(24).toString("hex");
  const data = { sources, release: () => release, game };
  let host;
  app.disable("x-powered-by");
  app.use(helmet({ strictTransportSecurity: false, contentSecurityPolicy: {
    directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"],
      frameAncestors: ["'none'"], upgradeInsecureRequests: null },
  } }));
  if (digest) {
    if (!port) throw Error("Owner preview requires a fixed loopback port");
    app.use("/nova-admin", dashboard({ origin: "http://127.0.0.1:" + port, digest, data }));
    app.use((_req, res) => res.sendStatus(404));
  }
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    const site = req.get("Sec-Fetch-Site");
    const launch = req.path === "/" && req.get("Sec-Fetch-Mode") === "navigate";
    if (req.get("Host") !== host || (req.get("Origin") && req.get("Origin") !== "http://" + host) ||
        (!launch && site && !["same-origin","none"].includes(site)) || req.method !== "GET") return res.sendStatus(403);
    next();
  });
  app.use("/api", (req,res,next) => {
    if (req.get("X-Report") !== access) return res.sendStatus(403);
    next();
  });
  app.use("/api", reportRoutes(data));
  app.use("/icons", express.static(join(dir, "../../node_modules/lucide-static/icons"), { index: false }));
  app.use(express.static(join(dir, "ui")));
  const server = app.listen(port, "127.0.0.1");
  await once(server, "listening");
  host = "127.0.0.1:" + server.address().port;
  // Fragment is never sent to HTTP logs. Only the local launcher receives this session link.
  return { url: "http://" + host + (digest ? "/nova-admin/" : "/#" + access), close: () => server.close() };
}

if (live) {
  try {
    const sql = qualityDatabase(process.env.NOVA_QUALITY_READER_URL, "reader");
    await sql.unsafe(REPORT, [1]);
    const manifestHash = "8f3184cc6fe13c83d170ce8692fab5923cf8c43d55db99363866fe7e6a6e572f";
    const releaseId = "practice-2026-12-es-beta1";
    const release = process.env.NOVA_REPORT_CATALOG_DIR && await loadRelease(
      new FileCatalogSource(process.env.NOVA_REPORT_CATALOG_DIR), { manifestHash, releaseId, state: "active" },
      { ...DEFAULT_LOAD, expectation: { ...DEFAULT_LOAD.expectation, locales: ["en","fr","es"],
        source: { releaseId, digest: "25ff92605b083a4bba084962c2ee7d697654387bd0afb5ca3f441ccef02dd169" },
        historicalManifests: [manifestHash] } });
    const { url } = await serveReport({ sources: { Live: days => sql.unsafe(REPORT, [days]) }, release });
    console.log("Open privately on this computer:", url);
  } catch {
    console.error("Owner report unavailable. Check the read-only login, migration, catalog and local port.");
    process.exitCode = 1;
  }
}
