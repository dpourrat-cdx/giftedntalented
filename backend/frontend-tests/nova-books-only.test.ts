// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { webcrypto,createHash } from "node:crypto";
import { parents } from "../../nova/v/5f3a4e3688873d576e70986b720a6e91fbe8abbba14b7ff89d6ec744add5e1ed/js/views/dialog.js";

const code="example-test-only";
const hash=createHash("sha256").update("nova-story-only:v1:"+code).digest("hex");
const open=vi.fn();
const by=(selector:string)=>document.querySelector<HTMLElement>(selector)!;
const submit=()=>by(".reading-access button").click();
const field=()=>by(".reading-access input") as HTMLInputElement;
beforeEach(()=>{
  vi.stubGlobal("crypto",webcrypto);
  document.body.innerHTML='<dialog aria-labelledby="dialog-title"></dialog>';
  const modal=document.querySelector("dialog")!;
  modal.showModal=()=>modal.open=true;
  modal.close=()=>{modal.open=false;modal.dispatchEvent(new Event("close"));};
  open.mockClear();
});
afterEach(()=>vi.unstubAllGlobals());

it("offers no password in regular help or the private invitation shell",()=>{
  parents(true,false,"en",false);
  expect(by("input")).toBeNull();
  expect(by(".reading-access")).toBeNull();
});
it.each(["en","fr"])("accepts a local reading code only inside the %s parent dialog",async language=>{
  parents(true,false,language,false,{hash,open});
  expect(field().type).toBe("password");
  expect(field().getAttribute("autocomplete")).toBe("off");
  expect(field().labels![0].textContent).toContain(language==="fr"?"Code de lecture":"Reading code");
  field().value="wrong";
  submit();
  await vi.waitFor(()=>expect(by(".reading-access [role=status]").textContent).toBeTruthy());
  expect(open).not.toHaveBeenCalled();
  expect(field().value).toBe("");
  field().value="  "+code+" ";
  field().dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  await vi.waitFor(()=>expect(open).toHaveBeenCalledTimes(1));
  expect(field().value).toBe("");
  expect(document.querySelector("dialog")!.open).toBe(false);
  expect(localStorage.length+sessionStorage.length).toEqual(0);
});
it("does not turn on reading after a dismissed request",async()=>{
  parents(true,false,"en",false,{hash,open});
  field().value=code;
  submit();
  document.querySelector("dialog")!.close();
  parents(true,false,"en",false,{hash,open});
  await new Promise(resolve=>setTimeout(resolve,15));
  expect(open).not.toHaveBeenCalled();
});
