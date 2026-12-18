import { resolve } from "node:path";

// v33 view functions used a French flag. The API edition uses a language code.
const legacy = process.env.NOVA_V33_ROOT === resolve(import.meta.dirname, "../../..");
export function languageArg(fr: boolean) {
  if (legacy) return fr;
  return fr ? "fr" : "en";
}
