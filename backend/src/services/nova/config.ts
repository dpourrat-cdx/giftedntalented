// Nova v2 runtime configuration (US04). Read separately from config/env.ts so
// the existing v1 service never requires these variables. Disabled by default.
import { z } from "zod";

export const NOVA_MODES = ["disabled", "ready", "drain"] as const;
export type NovaMode = (typeof NOVA_MODES)[number];
export type ReleaseState = "active" | "resume-only" | "revoked";
export type ReleaseRef = { releaseId: string; manifestHash: string; state: ReleaseState };

export type NovaConfig =
  | { mode: "disabled" }
  | {
      mode: "ready" | "drain";
      releases: ReleaseRef[];
      source: { kind: "storage"; bucket: string } | { kind: "file"; dir: string };
    };

const releaseEntry = /^([a-z0-9][a-z0-9.-]{2,63})@([a-f0-9]{64}):(active|resume-only|revoked)$/;

/** `NOVA_RELEASES=practice-2026-12-v2@<manifestHash>:active,<id>@<hash>:resume-only` */
export function parseReleases(value: string): ReleaseRef[] {
  const refs = value.split(",").map(s => s.trim()).filter(Boolean).map(entry => {
    const match = releaseEntry.exec(entry);
    if (!match) throw new Error("NOVA_RELEASES has an invalid entry");
    return { releaseId: match[1], manifestHash: match[2], state: match[3] as ReleaseState };
  });
  if (refs.filter(r => r.state === "active").length !== 1) throw new Error("NOVA_RELEASES needs exactly one active release");
  if (new Set(refs.map(r => r.manifestHash)).size !== refs.length) throw new Error("NOVA_RELEASES repeats a manifest");
  return refs;
}

const schema = z.object({
  NODE_ENV: z.string().optional(),
  NOVA_API_MODE: z.enum(NOVA_MODES).default("disabled"),
  NOVA_RELEASES: z.string().optional(),
  NOVA_CATALOG_SOURCE: z.enum(["storage", "file"]).default("storage"),
  NOVA_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{2,62}$/).default("nova-question-releases"),
  NOVA_CATALOG_DIR: z.string().optional(),
});

export function parseNovaConfig(source: Record<string, string | undefined>): NovaConfig {
  const parsed = schema.safeParse(source);
  if (!parsed.success) throw new Error("Invalid Nova v2 configuration: " + Object.keys(parsed.error.flatten().fieldErrors).join(", "));
  const env = parsed.data;
  if (env.NOVA_API_MODE === "disabled") return { mode: "disabled" };
  if (!env.NOVA_RELEASES) throw new Error("NOVA_RELEASES is required when Nova v2 is enabled");
  const releases = parseReleases(env.NOVA_RELEASES);
  if (env.NOVA_CATALOG_SOURCE === "file") {
    // Local fixtures only: never a production catalog source.
    if (env.NODE_ENV === "production") throw new Error("The file catalog source is not allowed in production");
    if (!env.NOVA_CATALOG_DIR) throw new Error("NOVA_CATALOG_DIR is required for the file catalog source");
    return { mode: env.NOVA_API_MODE, releases, source: { kind: "file", dir: env.NOVA_CATALOG_DIR } };
  }
  return { mode: env.NOVA_API_MODE, releases, source: { kind: "storage", bucket: env.NOVA_BUCKET } };
}
