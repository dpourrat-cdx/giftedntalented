// Regenerate docs/api/nova-v2.openapi.json from the Zod contract.
// Usage: npx --prefix backend tsx backend/scripts/write-nova-openapi.ts
import { writeFileSync } from "node:fs";
import path from "node:path";
import { buildNovaOpenApi } from "../src/validators/nova.openapi.js";

const target = path.resolve(import.meta.dirname, "../../docs/api/nova-v2.openapi.json");
writeFileSync(target, JSON.stringify(buildNovaOpenApi(), null, 2) + "\n");
console.log("Wrote", target);
