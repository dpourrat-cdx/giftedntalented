// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

it("clears the Nova shell without fetching game data when framed",async()=>{
  const source=readFileSync(resolve(process.env.NOVA_V33_ROOT!,"nova/index.html"),"utf8");
  const shell=new DOMParser().parseFromString(source,"text/html");
  document.body.replaceChildren(...shell.body.childNodes);
  expect(document.querySelector("main")).toBeTruthy();
  const request=vi.fn();
  vi.stubGlobal("fetch",request);
  vi.stubGlobal("window",{self:window,top:{},addEventListener:vi.fn()});
  try{
    await import("../../nova/v/20f8108aecf3b9aac2b23bb9773a178be2cc475edcc5b0aa7a12144c063926b9/js/main.js");
    expect(document.body.childNodes).toHaveLength(0);
    expect(request).not.toHaveBeenCalled();
  }finally{
    vi.unstubAllGlobals();
  }
});
