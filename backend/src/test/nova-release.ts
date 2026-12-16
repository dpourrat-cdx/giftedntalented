// In-memory LoadedRelease builders for Nova backend tests.
import { readFileSync } from "node:fs";
import path from "node:path";
import { type CatalogExport, type Expectation, type SourceRelease, V33_EXPECTATION, canonicalJson, exportRelease } from "../services/nova/catalog-release.js";
import { type CatalogSource, DEFAULT_LOAD, type LoadedRelease, loadRelease } from "../services/nova/catalog-provider.js";

export function memorySource(...exports: CatalogExport[]): CatalogSource {
  const objects = new Map<string, Buffer>();
  for (const e of exports) {
    const base = `${e.manifest.releaseId}/${e.manifestHash}/`;
    objects.set(base + "manifest.json", Buffer.from(canonicalJson(e.manifest)));
    for (const [key, body] of e.files) objects.set(base + e.manifest.partitions[key].sha256 + ".json", body);
  }
  return {
    async read(p) {
      const body = objects.get(p);
      if (!body) throw new Error("missing object");
      return body;
    },
  };
}

export function loadExport(e: CatalogExport, expectation: Expectation): Promise<LoadedRelease> {
  return loadRelease(memorySource(e), { releaseId: e.manifest.releaseId, manifestHash: e.manifestHash, state: "active" }, { ...DEFAULT_LOAD, expectation });
}

/** The already-published v33 practice partitions as a source release (tests only). */
export function publishedV33Source(): SourceRelease {
  const dataDir = path.resolve(import.meta.dirname, "../../../nova/data");
  const manifest = JSON.parse(readFileSync(path.join(dataDir, "catalog.json"), "utf8"));
  const bodies = new Map<string, Buffer>(Object.values<string>(manifest.parts).map(h => [h, readFileSync(path.join(dataDir, h + ".json"))]));
  return { manifest, bodies };
}

/** The already-published v33 practice partitions, exported (tests only). */
export function publishedV33Export(): CatalogExport {
  return exportRelease(publishedV33Source(), V33_EXPECTATION);
}
