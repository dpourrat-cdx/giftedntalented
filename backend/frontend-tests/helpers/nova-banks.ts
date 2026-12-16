import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root=resolve(import.meta.dirname,"../../../nova/data");
const read=(name:string)=>readFileSync(resolve(root,name),"utf8");
export const config=JSON.parse(read("catalog.json"));
export const bodies=new Map(Object.values<string>(config.parts).map(sha=>{
  if(!/^[a-f0-9]{64}$/.test(sha))throw new Error("Invalid practice path");
  return [sha+".json",read(sha+".json")];
}));
export const bank={
  releaseId:config.releaseId,
  questions:[...bodies.values()].flatMap(body=>JSON.parse(body).questions),
};
