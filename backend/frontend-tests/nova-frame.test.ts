// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

it("clears the Nova shell without fetching game data when framed",async()=>{
  const source=readFileSync(resolve(import.meta.dirname,"../../nova/index.html"),"utf8");
  const shell=new DOMParser().parseFromString(source,"text/html");
  document.body.replaceChildren(...shell.body.childNodes);
  expect(document.querySelector("main")).toBeTruthy();
  const request=vi.fn();
  vi.stubGlobal("fetch",request);
  vi.stubGlobal("window",{self:window,top:{},addEventListener:vi.fn()});
  try{
    await import("../../nova/v/73348a8005a5553d4ab24c92bac570a99a004fa92ae0695b875c9fbab0cbd8af/js/main.js");
    expect(document.body.childNodes).toHaveLength(0);
    expect(request).not.toHaveBeenCalled();
  }finally{
    vi.unstubAllGlobals();
  }
});
