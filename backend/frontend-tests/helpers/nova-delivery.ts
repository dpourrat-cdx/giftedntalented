import { loadExport, publishedV33Source } from "../../src/test/nova-release.js";
import { exportRelease, V33_EXPECTATION } from "../../src/services/nova/catalog-release.js";
import { NOVA_LEGACY_EDITIONS } from "../../src/validators/nova.validators.js";

export function deliveryBank(digest: string) {
  const source = publishedV33Source();
  const { releaseId, digest: historical } = NOVA_LEGACY_EDITIONS[1];
  const items = [...source.bodies.values()].flatMap(bytes => JSON.parse(bytes.toString("utf8")).questions)
    .filter(q => q.itemId.startsWith("nq-g" + q.grade + "-")).map(q => q.itemId).sort();
  const exported = exportRelease(source, V33_EXPECTATION, undefined, [{releaseId, digest: historical, items}]);
  if (exported.manifestHash !== digest) throw Error("Delivery needs the exact v32-compatible manifest");
  return loadExport(exported, V33_EXPECTATION);
}
