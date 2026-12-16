// In-memory receipt codec for router tests (NovaReceiptCodec is the signed one).
import type { RunState } from "../services/nova/selection.js";
import type { ReceiptCodec } from "../routes/nova.routes.js";
import { ReceiptError } from "../services/nova/receipt.js";

export function memoryCodec(): ReceiptCodec & { issued: RunState[] } {
  const store = new Map<string, RunState>();
  const issued: RunState[] = [];
  return {
    issued,
    async sign(state) {
      const token = `eyJ0ZXN0IjoxfQ.${Buffer.from(String(store.size)).toString("base64url")}.c2ln`;
      store.set(token, structuredClone(state));
      issued.push(state);
      return token;
    },
    async verify(receipt) {
      const state = store.get(receipt);
      if (!state) throw new ReceiptError("INVALID_RECEIPT");
      return structuredClone(state);
    },
  };
}
