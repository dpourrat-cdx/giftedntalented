// Publishable guest API release gate (US19). stage.mjs --api-candidate copies
// this file as js/release.js. Unlike the loopback rehearsal gate it requires a
// versioned build, a pinned catalog manifest and an exact HTTPS API origin.
import * as voice from "./device.js";
import { languages } from "./core/text.js";

const legacy = {
  "practice-2026-12-v2":"cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d",
  "family-2026-12":"fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a",
};
// nova-catalog-1 manifest: the v33 practice release with the verified v32 list.
export const apiDigest="1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40";
const fields=["api","assetId","digest","grades","locales","readingHash","rehearsal","releaseId"];
const origin=/^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export function validateRelease(settings,versioned){
  if(!versioned || settings.rehearsal!==false ||
     Object.keys(settings).length!==fields.length || !fields.every(k=>Object.hasOwn(settings,k)) ||
     settings.releaseId!=="practice-2026-12-v2" || settings.digest!==apiDigest ||
     typeof settings.assetId!=="string" || !/^[a-f0-9]{64}$/.test(settings.assetId) ||
     settings.readingHash!=="17d5267627e16720c7d4a264f19bf88c3f6b22bbfeb760abdf55f5a54fec962b" ||
     JSON.stringify(settings.grades)!=="[1,2,3,4,5]" ||
     JSON.stringify(settings.locales)!==JSON.stringify(languages) ||
     typeof settings.api!=="string" || !origin.test(settings.api))throw new Error("Unknown guest API release");
  return {voice,saveGames:true,bilingual:true,profiles:true,
    guestApi:new URL("/api/v2/nova/",settings.api).href,
    canMigrate:(game,destination)=>destination===apiDigest && Object.hasOwn(legacy,game.releaseId) &&
      game.digest===legacy[game.releaseId] && Array.isArray(game.pending?.order)};
}
