// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://dpourrat-cdx.github.io/giftedntalented/nova/"}
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deliveryBank } from "./helpers/nova-delivery";
import { createRunState, layoutOf, publicQuestion, type RunState } from "../src/services/nova/selection.js";
import { gradeAnswer } from "../src/services/nova/grading.js";
import { resumeView, timeoutRun } from "../src/services/nova/resume.js";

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
  const answerCorrectly = (state: RunState, slot: number) => state.setup.mode === "quick"
    ? slot % 4 !== 0 : slot < (state.setup.challenge === "advanced" ? 25 : 26);
  const failures: string[] = [];
  let fault: "malformed" | "conflict" | "retired" | undefined;
  const answerIds: string[] = [];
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
      nextChoice = (correct + (answerCorrectly(state, cursor) ? 0 : 1)) % 4 + 1;
      return q;
    }
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal("fetch", async (url: URL | string, options: RequestInit) => {
      try {
        const target = new URL(String(url), document.baseURI);
        if (target.origin === location.origin) {
          // Vite resolves new URL("../../", import.meta.url) relative to its test server.
          const path = target.pathname.replace(/^\/giftedntalented\/nova\//, "/")
            .replace(/^\/nova\/v\//, "/" + base).slice(1);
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
          expect(body.chapterSize).toBe(setup.mode === "full" ? 4 : undefined);
          expect(setup.timed).toBe(setup.mode === "full");
          const state = createRunState(catalog, runId, setup, hints, Buffer.from("test-only"), body.chapterSize);
          return Response.json({protocol, runId, setup, release, total: state.slots.length, status: "active",
            layout: layoutOf(state), families: state.slots.map(slot => slot.familyId), cursor: 0,
            receipt: sign(state), question: show(state)});
        }
        if (target.pathname === "/api/v2/nova/resume") {
          const saved = receipts.get(body.receipt)!;
          if (fault === "retired") {
            fault = undefined;
            return Response.json({error:{code:"RELEASE_REVOKED",retryable:false,traceId:"test-retired"}},{status:410});
          }
          return Response.json({...resumeView(catalog, saved), protocol, receipt:sign(saved)});
        }
        if (target.pathname === "/api/v2/nova/timeout") {
          const {state, view} = timeoutRun(catalog, receipts.get(body.receipt)!);
          const {status, cursor, totals, unanswered} = view;
          return Response.json({protocol, runId:view.runId, status, cursor, totals, unanswered, receipt:sign(state)});
        }
        expect(target.pathname).toBe("/api/v2/nova/answers");
        answerIds.push(body.requestId);
        if (fault === "malformed") {
          fault = undefined;
          return Response.json({protocol, runId});
        }
        const {state, ...result} = gradeAnswer(catalog, receipts.get(body.receipt)!, body);
        expect(result.accepted.correct).toBe(answerCorrectly(state, body.slot));
        expect(result.next).toEqual(show(state));
        if (fault === "conflict") {
          fault = undefined;
          receipts.set(body.receipt, state);
          return Response.json({error:{code:"SLOT_MISMATCH",retryable:false,traceId:"test-conflict"}},{status:409});
        }
        const focused = state.setup.focus ? {setup:state.setup} : {};
        return Response.json({protocol, runId, ...focused, ...result, receipt: sign(state)});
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
    await wait(".gift-arrival");
    expect(get(".gift-arrival.snowy")).toBeTruthy();
    expect(document.body.dataset.sky).toBe("winter");
    expect(document.querySelectorAll(".gift-arrival button")).toHaveLength(1);
    expect(document.querySelectorAll(".story-language option")).toHaveLength(3);
    click(".season");
    expect(document.body.dataset.sky).toBe("islands");
    expect(get(".gift-arrival.snowy")).toBeNull();
    expect(document.querySelectorAll(".gift-arrival button")).toHaveLength(1);
    click(".season");
    click(".gift-open");
    expect(document.querySelectorAll(".portraits input")).toHaveLength(12);
    const field = get(".nickname") as HTMLInputElement;
    field.value = "Alex";
    field.dispatchEvent(new Event("input", {bubbles:true}));
    language("fr");
    expect(get(".nickname")).toHaveProperty("value", "Alex");
    click("header .back");
    expect(get(".gift-arrival.snowy")).toBeTruthy();
    language("en");
    expect(JSON.stringify(localStorage)).not.toContain("Alex");
    click(".gift-open");
    const restored = get(".nickname") as HTMLInputElement;
    expect(restored.value).toBe("Alex");
    restored.value = "";
    restored.dispatchEvent(new Event("input", {bubbles:true}));
    click(".save-player");
    await wait(".grade");
    expect(document.querySelectorAll(".base-camp .grade:enabled")).toHaveLength(5);
    expect(document.body.dataset.sky).toBe("winter");
    expect(JSON.stringify(localStorage)).not.toContain("Alex");
    expect(requests).toHaveLength(0);
  }, 15000);

  afterAll(() => {
    window.dispatchEvent(new Event("pagehide"));
    localStorage.clear();
    vi.unstubAllGlobals();
    expect(failures).toEqual([]);
  });

  it.each([1, 2, 3, 4, 5])("opens story 3 after both grade %i starters, in either order", async grade => {
    const worlds: {grade: number; id: string}[] = JSON.parse(read(base + "data/worlds.json"));
    const ids = worlds.filter(w => w.grade === grade).map(w => w.id);
    expect(ids).toHaveLength(5);
    const key = (i: number) => "nova-quest:reader:v1:" + ids[i];
    const shelf = "grade/" + grade;
    const enabled = () => Array.from(document.querySelectorAll<HTMLButtonElement>(".story:enabled"), b => b.dataset.world);
    const finish = (i: number) => {
      localStorage.setItem(key(i), "finale-1");
      window.dispatchEvent(new StorageEvent("storage", {key: key(i)}));
    };
    const before = requests.length;
    for (const first of [0, 1]) {
      try {
        go(shelf);
        await wait('.story[data-world="' + ids[0] + '"]');
        expect(enabled()).toEqual(ids.slice(0, 2));
        finish(first);
        expect(enabled()).toEqual(ids.slice(0, 2));
        go("setup/" + ids[2] + "/full");
        await vi.waitFor(() => expect(location.hash).toBe("#/" + shelf));
        await wait(".stories");
        expect(get(".configure")).toBeNull();
        finish(1 - first);
        expect(enabled()).toEqual(ids.slice(0, 3));
        click('.story[data-world="' + ids[2] + '"]');
        await wait(".mode.reader:disabled");
        expect(get("[data-mode=full]")).toHaveProperty("disabled", false);
        go(shelf);
        await wait(".stories");
        finish(2);
        expect(enabled()).toEqual(ids.slice(0, 4));
        finish(3);
        expect(enabled()).toEqual(ids);
      } finally {
        ids.forEach((_, i) => localStorage.removeItem(key(i)));
        go("grades");
        await wait(".grade");
      }
    }
    expect(requests).toHaveLength(before);
  });

  it.each([["en","My Collection"],["fr","Ma collection"],["es","Mi colección"]])("pairs Bookshelf with Passport and My Look with Missions in %s", async (lang,label) => {
    language(lang);
    expect(get("header .closet-link,header .wardrobe-link")).toBeNull();
    expect(get(".mail-link")).toBeNull();
    const control = get("header .scores");
    expect(control.textContent).toBe(label);
    expect(control.getAttribute("aria-label")).toBe(label);
    control.click();
    expect(get("#dialog-title").textContent).toBe(label);
    expect(get(".panel-switch,.collection-tab,.score-tab,.score-owner .score-list")).toBeNull();
    expect(document.querySelectorAll(".passport-nav button")).toHaveLength(4);
    expect(get(".passport-nav button:first-child")).toBe(get(".shelf-link[aria-pressed=true]"));
    expect(get(".empty-shelf")).toBeTruthy();
    expect(get(".souvenir")).toBeNull();
    const hints = Array.from(document.querySelectorAll(".passport-nav small"),n=>n.textContent);
    expect(hints).toEqual({
      en:["Read books","Unlock books","Try on items","Unlock items"],
      fr:["Lire","Gagner des livres","Essayer","Gagner des objets"],
      es:["Leer","Ganar libros","Probar","Ganar objetos"],
    }[lang]);
    click(".empty-shelf button");
    expect(document.activeElement).toBe(get(".passport-nav button:nth-child(2).passport-link[aria-pressed=true]"));
    expect(get(".book-goal").textContent).toMatch(/26.*32/);
    const look = get(".passport-nav button:nth-child(3).wardrobe-link");
    expect(look.querySelector("strong")!.textContent).toBe(lang==="es"?"Mi estilo":lang==="fr"?"Mon style":"My look");
    look.click();
    expect(look.getAttribute("aria-pressed")).toBe("true");
    expect(get("dialog .look-total").textContent).toContain("0/24");
    click(".wardrobe .earn-items");
    expect(document.activeElement).toBe(get(".missions-link[aria-pressed=true]"));
    expect(get(".mission-practice")).toBeTruthy();
    click(".passport-link");
    expect(document.querySelectorAll(".souvenir")).toHaveLength(25);
    expect(document.querySelectorAll(".souvenir:not([hidden])")).toHaveLength(5);
    expect(get(".star-total").textContent).toBe("0/75");
    click(".shelf-link");
    expect(get(".empty-shelf")).toBeTruthy();
    click(".missions-link");
    expect(get(".mission-practice")).toBeTruthy();
    expect(get(".claim")).toBeNull();
    click(".passport-link");
    expect(get(".souvenir a")).toBeNull();
    expect(get(".today,.camp-resume,.camp-mission")).toBeNull();
    document.querySelector("dialog")!.close();
    click(".passport-shortcut");
    expect(get(".passport-link[aria-pressed=true]")).toBeTruthy();
    expect(get(".prizes")).toBeTruthy();
    expect(get(".score-tab,.collection-tab,.score-list")).toBeNull();
    document.querySelector("dialog")!.close();
    click(".parents");
    click(".score-tab");
    expect(get(".family-scores")).toBeTruthy();
    expect(get(".collection-page")).toBeNull();
    document.querySelector("dialog")!.close();
    language("en");
  });

  it("plays quick and full, awards the earned finale, and opens scores and reader offline", async () => {
    click(".parents");
    click(".family-settings");
    document.querySelector("dialog")!.dispatchEvent(new Event("cancel", {cancelable:true}));
    for (const [full,challenge,correct] of [[false,"standard",6],[true,"advanced",25],[true,"standard",26]] as const) {
      const count = full ? 32 : 8;
      const passing = correct >= 26;
      const before = requests.length;
      if (full) {
        go("read/space-mission/1");
        await wait(".mode.reader:disabled");
        click("[data-mode=full]");
      } else go("practice/3");
      await wait(".configure .primary");
      click('.configure input[value="' + challenge + '"]');
      click(".configure .primary");
      for (let slot = 0; slot < count; slot++) {
        if (full && slot % 4 === 0) {
          await wait(".spread .primary");
          click(".spread .primary");
        }
        await wait(".answer:not(:disabled)");
        expect(Boolean(get("time"))).toBe(full);
        click(".answer:nth-child(" + nextChoice + ")");
        await wait(".feedback");
        expect(document.querySelectorAll(".answer:disabled")).toHaveLength(4);
        if (full && slot % 4 === 3) {
          click(".feedback .secondary");
          await wait(".journey");
          click(".journey .secondary");
        }
        if (passing && slot === count - 1) await verifyQueuedCompletion();
        else click(".feedback .primary");
      }
      if (full) {
        await wait(".finale .primary:enabled");
        expect(get(".chapter-label").textContent).toBe(passing ? "Ending 3 of 5" : "Ending 2 of 5");
        expect(get(".ending-tip").textContent).toContain(passing ? "Advanced" : "Try again");
        expect(localStorage.getItem("nova-quest:reader:v1:space-mission")).toBe(passing ? "finale-3" : null);
        expect(document.querySelectorAll(".finale .prize")).toHaveLength(Number(passing));
        click(".finale .primary");
      }
      await wait(".results");
      expect(Boolean(get(".level-up"))).toBe(passing);
      if (!full) expect(get(".result-treasure").textContent).toContain("Ocean scarf");
      else if (passing) expect(get(".result-treasure").textContent).toContain("Snowflake pin");
      else expect(get(".result-treasure")).toBeNull();
      const key = "nova-quest:game:v1:3:" + (full ? "space-mission" : "practice") + ":" + challenge;
      expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({last: correct, lastTotal: count, pending: null});
      expect(document.querySelectorAll(".review-row")).toHaveLength(count - correct);
      expect(document.querySelectorAll(".read-story")).toHaveLength(Number(passing));
      expect(document.querySelectorAll(".badge-goal")).toHaveLength(Number(full && !passing));
      expect(requests.length - before).toBe(count + 1);
      if (!full) {
        click(".result-treasure");
        await wait(".claim");
        click(".claim");
        click(".try-on");
        await wait(".outfit .kit-crown");
        expect(get(".look-total").textContent).toContain("2/24");
        click(".save-look");
        await wait(".base-camp");
      }
    }
    click(".result-treasure");
    await wait(".outfit .kit-snowflake");
    expect(get(".look-total").textContent).toContain("3/24");
    document.querySelector("dialog")!.close();
    go("grades");
    await wait(".player-switch .kit-crown");
    click(".player-switch");
    click(".pick-player");
    await wait(".grade");
    click(".scores");
    await wait("dialog[open]");
    expect(document.querySelectorAll(".book-spine")).toHaveLength(1);
    click(".missions-link");
    expect(get(".milestone:has(.kit-compass)").textContent).toContain("1/2");
    click(".passport-link");
    expect(document.querySelectorAll(".souvenir.earned")).toHaveLength(1);
    expect(document.querySelectorAll(".souvenir .filled")).toHaveLength(1);
    expect(get(".star-total").textContent).toBe("1/75");
    expect(get(".souvenir:not(.earned) a")).toBeNull();
    expect(get(".souvenir.earned a").getAttribute("href")).toBe("#/read/space-mission/1");
    const countBeforeRead = requests.length;
    click(".souvenir.earned img");
    await wait(".book-page");
    expect(get("dialog[open]")).toBeNull();
    expect(location.hash).toBe("#/read/space-mission/1");
    expect(requests.length).toBe(countBeforeRead);
    click(".spread .primary");
    expect(location.hash).toBe("#/read/space-mission/2");
    expect(requests).toHaveLength(75);
  }, 30000);

  async function verifyQueuedCompletion() {
    const score = "nova-quest:game:v1:3:space-mission:standard";
    const book = "nova-quest:reader:v1:space-mission";
    let release: (() => void) | undefined;
    const request = vi.fn((_name: string, _mode: object, callback: () => void) => {
      release = callback;
      return Promise.resolve();
    });
    const original = Object.getOwnPropertyDescriptor(navigator, "locks");
    Object.defineProperty(navigator, "locks", {value: {request}, configurable: true});
    try {
      click(".feedback .primary");
      await wait(".finale");
      expect(request).toHaveBeenCalledOnce();
      language("fr");
      expect(get(".finale .primary")).toHaveProperty("disabled", true);
      click(".finale .primary");
      expect(get(".results")).toBeNull();
      language("en");
      click("header [title=Pause]");
      await wait("dialog[open]");
      expect(JSON.parse(localStorage.getItem(score)!)).toMatchObject({last: null});
      expect(localStorage.getItem(book)).toBeNull();
      document.querySelector("dialog")!.close();
      release!();
      await wait(".finale .primary:enabled");
      expect(JSON.parse(localStorage.getItem(score)!)).toMatchObject({last: 26, lastTotal: 32});
      expect(localStorage.getItem(book)).toBe("finale-3");
    } finally {
      if (original) Object.defineProperty(navigator, "locks", original);
      else Reflect.deleteProperty(navigator, "locks");
    }
  }

  function language(code: string) {
    const picker = get(".story-language") as HTMLSelectElement;
    picker.value = code;
    picker.dispatchEvent(new Event("change", {bubbles:true}));
    expect(document.documentElement.lang).toBe(code);
  }

  it("keeps the earned chapter through language changes and isolates sibling books", async () => {
    go("read/space-mission/7");
    await vi.waitFor(() => expect(get("main").inert).toBe(false));
    await wait(".book-page");
    const chapter = get("h1").textContent;
    language("fr");
    await vi.waitFor(() => expect(get("h1").textContent).not.toBe(chapter));
    expect(location.hash).toBe("#/read/space-mission/7");
    language("en");
    await vi.waitFor(() => expect(get("h1").textContent).toBe(chapter));
    click("[title='Previous page']");
    await vi.waitFor(() => expect(location.hash).toBe("#/read/space-mission/6"));
    go("grades");
    await wait(".player-switch");
    click(".player-switch");
    click(".new-player");
    (get("#nickname") as HTMLInputElement).value = "Player 1";
    click(".save-player");
    expect(get(".profile-error").textContent).toBeTruthy();
    (get("#nickname") as HTMLInputElement).value = "Comet";
    click(".save-player");
    await vi.waitFor(() => expect(get(".player-switch").textContent).toContain("Comet"));
    go("read/space-mission/7");
    await wait(".mode.reader:disabled");
    expect(get(".spread")).toBeNull();
    go("grades");
    await wait(".player-switch");
    click(".player-switch");
    click(".pick-player");
    await vi.waitFor(() => expect(get(".player-switch").textContent).not.toContain("Comet"));
    expect(requests).toHaveLength(75);
  });

  it("keeps the best reader ending across legacy replays, language changes and lower selections", async () => {
    const before = requests.length;
    const book = "nova-quest:reader:v1:space-mission";
    const mark = "nova-quest:stars:v1:space-mission:advanced";
    expect(localStorage.getItem(book)).toBe("finale-3");
    for (const best of [3,4,5]) {
      if (best === 4) localStorage.setItem(mark,"1");
      if (best === 5) localStorage.setItem(book,"finale-5");
      go("read/space-mission/8");
      await wait(".book-page:not(.finale) .primary");
      click(".book-page .primary");
      expect(get(".ending-picker [aria-pressed=true]").textContent).toBe(String(best));
      expect(document.querySelectorAll(".ending-picker button:enabled")).toHaveLength(best);
      for (let i=1; i<=5; i++) {
        click(".ending-picker button:nth-child("+i+")");
        expect(get(".ending-picker [aria-pressed=true]").textContent).toBe(String(Math.min(i,best)));
      }
      click(".ending-picker button");
      language("fr");
      expect(get(".chapter-label").textContent).toBe("Fin 1 sur 5");
      language("en");
      expect(localStorage.getItem(book)).toBe(best===5 ? "finale-5" : "finale-3");
      go("grades");
      await wait(".grade");
    }
    localStorage.removeItem(mark);
    localStorage.setItem(book,"finale-3");
    expect(requests.length).toBe(before);
  });

  it("persists the same choice on manual retry and resumes a server-accepted conflict once", async () => {
    go("practice/3");
    await wait(".configure .primary");
    click(".configure .primary");
    await wait(".answer:enabled");
    const first = get(".answer").textContent;
    language("fr");
    await wait(".answer:enabled");
    language("en");
    await wait(".answer:enabled");
    expect(get(".answer").textContent).toBe(first);
    const count = requests.length;
    fault = "malformed";
    click(".answer:nth-child(" + nextChoice + ")");
    await wait("dialog[open] .secondary");
    expect(requests.length).toBe(count + 1);
    expect(get(".feedback")).toBeNull();
    fault = "conflict";
    click("dialog .secondary");
    await wait(".feedback");
    expect(answerIds.at(-1)).toBe(answerIds.at(-2));
    expect(requests.slice(count)).toEqual(["/api/v2/nova/answers", "/api/v2/nova/answers", "/api/v2/nova/resume"]);
    const feedback = get(".feedback").textContent;
    click("[title=Pause]");
    click("dialog .secondary");
    await wait(".story");
    go("grades");
    await wait(".scores");
    click(".parents");
    click(".score-tab");
    click("dialog .resume-game");
    await wait(".feedback");
    expect(get(".feedback").textContent).toBe(feedback);
    expect(requests.slice(count + 3)).toEqual(["/api/v2/nova/resume"]);
    click(".feedback .primary");
    await wait(".answer:enabled");
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
    go("grades");
    await wait("dialog[open]");
    click("dialog .secondary");
    await wait(".grade");
  });

  it("lets a player restart a retired run without losing the previous best", async () => {
    go("practice/3");
    await wait(".resume-game");
    fault = "retired";
    click(".resume-game");
    await wait("dialog[open] .restart-game");
    click(".restart-game");
    await wait(".answer:enabled");
    const key = "nova-quest:game:v1:3:practice:standard";
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({last:6,best:6});
    localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent("storage",{key}));
    expect(document.body.textContent).toContain("Scores were cleared");
    click("[title=Pause]");
    click("dialog .secondary");
    await wait(".story");
  });

  it("scores a single skill separately from mixed practice and shows it in parent scores", async () => {
    go("practice/3");
    await wait(".configure select[name=focus]");
    const picker = get(".configure select[name=focus]") as HTMLSelectElement;
    expect(picker.options).toHaveLength(9);
    expect(picker.hidden).toBe(true);
    expect(document.querySelectorAll(".skill-tile")).toHaveLength(9);
    click(".skill-tile[value=Logic]");
    expect(picker.value).toBe("Logic");
    expect(get(".skill-tile[aria-pressed=true]")).toHaveProperty("value", "Logic");
    click(".configure .primary");
    for (let i=0; i<8; i++) {
      await wait(".answer:enabled");
      expect(get(".skill").textContent).toBe("Logic");
      expect(get("time")).toBeNull();
      click(".answer:nth-child(" + nextChoice + ")");
      await wait(".feedback");
      click(".feedback .primary");
    }
    await wait(".practice-results");
    expect(get(".practice-results").textContent).toContain("Logic");
    expect(get(".story-stars,.read-story,.next-story")).toBeNull();
    const key = "nova-quest:game:v1:3:practice-Logic:standard";
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({focus:"Logic",last:6,best:6,pending:null});
    go("grades");
    await wait(".scores");
    click(".parents");
    click(".score-tab");
    await wait("dialog[open] .score-list");
    expect(get(".score-list").textContent).toContain("Logic");
    document.querySelector("dialog")!.dispatchEvent(new Event("cancel", {cancelable:true}));
  });

  it("waits on mistakes, advances correct feedback once at 700 ms and defers while paused", async () => {
    go("practice/4");
    await wait(".configure .primary");
    click(".configure .primary");
    await wait(".answer:enabled");
    const before = requests.length;
    vi.useFakeTimers({toFake:["setTimeout","clearTimeout"]});
    const answer = async () => {
      click(".answer:nth-child(" + nextChoice + ")");
      await vi.advanceTimersByTimeAsync(0);
      expect(get(".feedback")).toBeTruthy();
    };
    try {
      await answer(); // Quick slot zero is an incorrect pick in this fixture.
      await vi.advanceTimersByTimeAsync(2000);
      expect(get(".feedback")).toBeTruthy();
      click(".feedback .primary");
      await answer();
      await vi.advanceTimersByTimeAsync(699);
      expect(get(".feedback")).toBeTruthy();
      await vi.advanceTimersByTimeAsync(1);
      expect(get(".answer:enabled")).toBeTruthy();
      await answer();
      await vi.advanceTimersByTimeAsync(500);
      click("header [title=Pause]");
      await vi.advanceTimersByTimeAsync(1500);
      expect(get(".feedback")).toBeTruthy();
      document.querySelector("dialog")!.close();
      await vi.advanceTimersByTimeAsync(699);
      expect(get(".feedback")).toBeTruthy();
      await vi.advanceTimersByTimeAsync(1);
      expect(get(".answer:enabled")).toBeTruthy();
      await answer();
      await vi.advanceTimersByTimeAsync(699);
      click(".feedback .primary");
      await answer(); // Slot four is wrong. No stale timer may advance it.
      await vi.advanceTimersByTimeAsync(1500);
      expect(get(".feedback")).toBeTruthy();
      expect(requests.slice(before)).toEqual(Array(5).fill("/api/v2/nova/answers"));
    } finally {
      vi.useRealTimers();
    }
    go("grades");
    await wait("dialog[open]");
    click("dialog .secondary");
    await wait(".grade");
  });

  it("saves the clock on Back, resumes the question and handles timeout only once", async () => {
    go("setup/egyptian-pyramid/full");
    await wait(".clock");
    expect(get(".clock input")).toBeNull();
    click(".configure .primary");
    await wait(".spread .primary");
    click(".spread .primary");
    await wait(".answer:enabled");
    const order = () => Array.from(document.querySelectorAll(".answer"), b => b.textContent);
    const prior = order();
    const clock = vi.spyOn(performance,"now").mockReturnValue(performance.now()+24*60000);
    try { click("header .back"); } finally { clock.mockRestore(); }
    await wait(".resume-game");
    expect(get("dialog[open]")).toBeNull();
    expect(get(".resume-game .remaining").textContent).toContain("8:00");
    click(".resume-game");
    await wait(".answer:enabled");
    expect(order()).toEqual(prior);
    expect(get("time").textContent).toBe("8:00");
    const now = performance.now();
    const spy = vi.spyOn(performance,"now").mockReturnValue(now + 480001);
    try {
      click("[title=Pause]");
      expect(get("dialog[open]")).toBeNull();
      await wait(".results");
      expect(requests.filter(path=>path.endsWith("/timeout"))).toHaveLength(1);
      expect(localStorage.getItem("nova-quest:reader:v1:egyptian-pyramid")).toBeNull();
      window.dispatchEvent(new Event("beforeprint"));
      expect(get("details.review[open]")).toBeTruthy();
      window.dispatchEvent(new Event("afterprint"));
      expect(get("details.review[open]")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
