// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deliveryBank } from "./helpers/nova-delivery";
import { createRunState, layoutOf, publicQuestion, type RunState } from "../src/services/nova/selection.js";
import { gradeAnswer } from "../src/services/nova/grading.js";

const root = resolve(import.meta.dirname, "../../nova");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const settings = JSON.parse(read("data/catalog.json"));
const base = "v/" + settings.assetId + "/";
const get = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const click = (selector: string) => get(selector).click();
const wait = (selector: string) => vi.waitFor(() => {
  if (!get(selector)) throw new Error(selector + " not found: " + document.body.textContent?.slice(-240));
}, {timeout: 3000, interval: 10});
const go = (route: string) => {
  history.pushState(null, "", "#/" + route);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};

it("uses the current delivery mode, not the historical fixture", () => {
  expect(Boolean(settings.api)).toBe(process.env.NOVA_V33_ROOT !== resolve(root, ".."));
});

if (settings.api) describe("packaged guest API app", () => {
  const requests: string[] = [];
  let nextChoice: number;
  const failures: string[] = [];
  beforeAll(async () => {
    const catalog = await deliveryBank(settings.digest);
    const receipts = new Map<string, RunState>();
    function sign(state: RunState) {
      const key = "mock." + receipts.size + ".test";
      receipts.set(key, state);
      return key;
    }
    function show(state: RunState) {
      const cursor = state.picks.length;
      if (cursor === state.slots.length) return null;
      const planned = state.slots[cursor];
      const q = publicQuestion(catalog, cursor, planned);
      const answer = catalog.items.get(q.itemId)!.answerId;
      const correct = q.choiceIds.indexOf(answer);
      nextChoice = (correct + (cursor % 4 === 0 ? 1 : 0)) % 4 + 1;
      return q;
    }
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal("fetch", async (url: URL | string, options: RequestInit) => {
      try {
        const target = new URL(String(url), document.baseURI);
        if (target.origin === location.origin) {
          // Vite resolves new URL("../../", import.meta.url) relative to its test server.
          const path = target.pathname.replace(/^\/nova\/v\//, "/" + base).slice(1);
          if (path !== "data/catalog.json" && !path.startsWith(base)) throw Error("unexpected file " + path);
          return Response.json(JSON.parse(read(path)));
        }
        expect(target.origin).toBe(settings.api);
        expect(options).toMatchObject({method: "POST", credentials: "omit", redirect: "error", cache: "no-store"});
        const body = JSON.parse(String(options.body));
        const {protocol, setup, runId, release, hints} = body;
        requests.push(target.pathname);
        if (target.pathname === "/api/v2/nova/runs") {
          expect(release.digest).toBe(settings.digest);
          const state = createRunState(catalog, runId, setup, hints, Buffer.from("test-only"));
          return Response.json({protocol, runId, setup, release, total: state.slots.length, status: "active",
            layout: layoutOf(setup), families: state.slots.map(slot => slot.familyId), cursor: 0,
            receipt: sign(state), question: show(state)});
        }
        expect(target.pathname).toBe("/api/v2/nova/answers");
        const {state, ...result} = gradeAnswer(catalog, receipts.get(body.receipt)!, body);
        expect(result.accepted.correct).toBe(body.slot % 4 !== 0);
        expect(result.next).toEqual(show(state));
        return Response.json({protocol, runId, ...result, receipt: sign(state)});
      } catch (error) {
        failures.push(String(error));
        throw error;
      }
    });
    const dom = resolve(root, base, "js/views/dom.js");
    vi.doMock(dom, async original => ({...await original<object>(),
      asset: (file: string) => new URL(base + file, document.baseURI).href}));
    const shell = new DOMParser().parseFromString(read("index.html"), "text/html");
    document.body.replaceChildren(...shell.body.childNodes);
    window.scrollTo = vi.fn();
    HTMLElement.prototype.scrollIntoView = vi.fn();
    const dialog = document.querySelector("dialog")!;
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event("close")); };
    await import(resolve(root, base, "js/main.js"));
    await wait(".grade");
  }, 15000);

  afterAll(() => {
    window.dispatchEvent(new Event("pagehide"));
    localStorage.clear();
    vi.unstubAllGlobals();
    expect(failures).toEqual([]);
  });

  it("plays quick and full, awards the earned finale, and opens scores and reader offline", async () => {
    click(".parents");
    click(".family-settings");
    document.querySelector("dialog")!.dispatchEvent(new Event("cancel", {cancelable:true}));
    for (const full of [false, true]) {
      const count = full ? 64 : 8;
      const before = requests.length;
      if (full) {
        go("read/space-mission/1");
        await wait(".mode.reader:disabled");
        click("[data-mode=full]");
      } else go("practice/3");
      await wait(".configure .primary");
      click(".configure .primary");
      for (let slot = 0; slot < count; slot++) {
        if (full && slot % 8 === 0) {
          await wait(".spread .primary");
          click(".spread .primary");
        }
        await wait(".answer:not(:disabled)");
        click(".answer:nth-child(" + nextChoice + ")");
        await wait(".feedback");
        expect(document.querySelectorAll(".answer:disabled")).toHaveLength(4);
        if (full && slot % 8 === 7) {
          click(".feedback .secondary");
          await wait(".journey");
          click(".journey .secondary");
        }
        click(".feedback .primary");
      }
      if (full) {
        await wait(".finale");
        expect(localStorage.getItem("nova-quest:reader:v1:space-mission")).toBe("finale-3");
        click(".finale .primary");
      }
      await wait(".results");
      const key = "nova-quest:game:v1:3:" + (full ? "space-mission" : "practice") + ":standard";
      expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({last: count * 3 / 4, pending: null});
      expect(document.querySelectorAll(".review-row")).toHaveLength(count / 4);
      expect(requests.length - before).toBe(count + 1);
    }
    go("grades");
    await wait(".grade");
    click(".scores");
    await wait("dialog[open]");
    document.querySelector("dialog")!.close();
    go("read/space-mission/1");
    await wait(".spread");
    click(".spread .primary");
    expect(location.hash).toBe("#/read/space-mission/2");
    expect(requests).toHaveLength(74);
  }, 30000);
});
