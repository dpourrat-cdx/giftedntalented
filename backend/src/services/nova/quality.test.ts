import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { configuredWriter, qualityDatabase, RECORD, recordParams, type Observation } from "./quality.js";

const migration = readFileSync(new URL("../../../supabase/migrations/20261219235255_nova_question_quality.sql", import.meta.url), "utf8");
const base: Observation = {
  token: "a".repeat(64), catalog: "b".repeat(64), itemId: "nq-demo", revision: 1, lang: "fr",
  grade: 3, challenge: "standard", skill: "Logic", result: "correct",
};
const report = "select * from nova_quality.report(30)";

describe("private question counts", () => {
  it("requires an explicit switch and isolated role", () => {
    expect(configuredWriter({ NOVA_QUALITY_WRITER_URL: "not-used" })).toBeUndefined();
    expect(configuredWriter({ NOVA_QUALITY_ENABLED: "true" })).toBeUndefined();
    for (const login of ["postgres", "nova_quality_reader", "service_role"]) {
      expect(() => qualityDatabase("postgres://" + login + ":test@localhost/db", "writer")).toThrow();
    }
    expect(() => qualityDatabase("postgres://nova_quality_reader:test@localhost/db?sslmode=disable", "reader")).toThrow();
    expect(configuredWriter({ NOVA_QUALITY_ENABLED: "true",
      NOVA_QUALITY_WRITER_URL: "postgres://nova_quality_writer.project:test@localhost/db" })).toBeTypeOf("function");
  });

  it("separates roles, deduplicates retries atomically and expires counts with their keys", async () => {
    const db = new PGlite();
    const add = (key: string, change: Partial<Observation> = {}) =>
      db.query(RECORD, recordParams({ ...base, token: key.repeat(64), ...change }));
    try {
      await db.exec(migration);
      await db.exec("create role guest; set role guest");
      await expect(add("a")).rejects.toThrow(/permission denied/);
      await expect(db.query(report)).rejects.toThrow(/permission denied/);
      await db.exec("set role nova_quality_writer");
      await expect(db.query(report)).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from nova_quality.seen")).rejects.toThrow(/permission denied/);
      await expect(add("a", { grade: 6 })).rejects.toThrow();
      await Promise.all([add("a"), add("a", { lang: "es", result: "incorrect" }), add("b", { result: "incorrect" }),
        add("c", { result: "timeout" }), add("d", { revision: 2 }), add("e", { lang: "es" }), add("f", { catalog: "0".repeat(64) })]);
      await db.exec("set role nova_quality_reader");
      await expect(add("1")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from nova_quality.seen")).rejects.toThrow(/permission denied/);
      await expect(db.query("select nova_quality.prune()")).rejects.toThrow(/permission denied/);
      const rows = (await db.query(report)).rows;
      expect(rows).toHaveLength(4);
      expect(rows).toContainEqual(expect.objectContaining({ catalog: base.catalog, revision: 1, lang: "fr",
        correct: 1, incorrect: 1, timeouts: 1 }));
      await db.exec("reset role; update nova_quality.daily set day=day-90; update nova_quality.seen set day=day-90");
      expect((await db.query(report)).rows).toHaveLength(0);
      await db.query("select nova_quality.prune()");
      for (const name of ["seen", "daily"]) expect((await db.query("select * from nova_quality." + name)).rows).toHaveLength(0);
    } finally {
      await db.close();
    }
  }, 20000);
});
