// Generates the committed OpenAPI document for /api/v2/nova from the Zod
// contract, so the document cannot drift from the validators (US02 #167).
import { z } from "zod";
import {
  NOVA_BASE_PATH,
  NOVA_ERRORS,
  NOVA_OPERATIONS,
  NOVA_PROTOCOL,
  novaErrorResponse,
} from "./nova.validators.js";

type Operation = { request?: z.ZodType; response: z.ZodType };

const schema = (type: z.ZodType, io: "input" | "output") =>
  z.toJSONSchema(type, { io, unrepresentable: "any", target: "openapi-3.0" });

export function buildNovaOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  const errorStatuses = [...new Set(Object.values(NOVA_ERRORS).map(e => String(e.status)))].sort();
  for (const [key, operation] of Object.entries(NOVA_OPERATIONS) as [string, Operation][]) {
    const [method, suffix] = key.split(" ");
    const responses: Record<string, unknown> = {
      200: { description: "Success", content: { "application/json": { schema: schema(operation.response, "output") } } },
    };
    for (const status of errorStatuses) {
      responses[status] = {
        description: Object.entries(NOVA_ERRORS).filter(([, e]) => String(e.status) === status).map(([code]) => code).join(", "),
        content: { "application/json": { schema: { $ref: "#/components/schemas/NovaError" } } },
      };
    }
    paths[suffix] = {
      [method.toLowerCase()]: {
        operationId: "nova" + suffix.replace(/(^|[-/])(\w)/g, (_, __, c: string) => c.toUpperCase()),
        ...(operation.request
          ? { requestBody: { required: true, content: { "application/json": { schema: schema(operation.request, "input") } } } }
          : {}),
        responses,
      },
    };
  }
  return {
    openapi: "3.0.3",
    info: {
      title: "Nova Quest guest practice API",
      version: NOVA_PROTOCOL,
      description: "Anonymous practice grading. Generated from backend/src/validators/nova.validators.ts. " +
        "Signed receipts are practice state, not authentication. Disabled by default.",
    },
    servers: [{ url: NOVA_BASE_PATH }],
    paths,
    components: { schemas: { NovaError: schema(novaErrorResponse, "output") } },
  };
}
