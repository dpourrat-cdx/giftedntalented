import { loadExport, publishedV33Source } from "../../src/test/nova-release.js";
import { exportRelease, V33_EXPECTATION } from "../../src/services/nova/catalog-release.js";
import { NOVA_LEGACY_EDITIONS } from "../../src/validators/nova.validators.js";

import type { LoadedRelease } from "../../src/services/nova/catalog-provider.js";

const retained = "1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40";
const beta = "8f3184cc6fe13c83d170ce8692fab5923cf8c43d55db99363866fe7e6a6e572f";

export async function deliveryBank(digest: string): Promise<LoadedRelease> {
  const source = publishedV33Source();
  const { releaseId, digest: historical } = NOVA_LEGACY_EDITIONS[1];
  const items = [...source.bodies.values()].flatMap(bytes => JSON.parse(bytes.toString("utf8")).questions)
    .filter(q => q.itemId.startsWith("nq-g" + q.grade + "-")).map(q => q.itemId);
  const exported = exportRelease(source, V33_EXPECTATION, undefined, [{releaseId, digest: historical, items}]);
  if (exported.manifestHash !== retained) throw new Error("Delivery needs the exact v32-compatible manifest");
  const bank = await loadExport(exported, V33_EXPECTATION);
  if (digest === retained) return bank;
  if (digest !== beta) throw new Error("Unexpected delivery digest");
  // Public CI tests the wire contract, not private content. Use the verified
  // historical item IDs and inject synthetic Spanish copy only in this mock.
  const data = new Map(Array.from(bank.items.values(), item => [item.itemId, {
    ...item, locales: { ...item.locales, es: {
      prompt: "¿Qué opción eliges?", stimulus: null,
      choices: { c01: "Uno", c02: "Dos", c03: "Tres", c04: "Cuatro" },
      explanation: "Explicación de prueba.",
    } },
  }]));
  const betaId = "practice-2026-12-es-beta1";
  return {
    ...bank, items: data,
    ref: { ...bank.ref, releaseId: betaId, manifestHash: digest },
    manifest: { ...bank.manifest, legacy: undefined, releaseId: betaId, locales: ["en", "fr", "es"] },
  };
}
