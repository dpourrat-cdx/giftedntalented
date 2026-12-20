import * as voice from "./device.js";
import {languages} from "./core/text.js";
const expected={"api":"https://giftedntalented.onrender.com","digest":"8f3184cc6fe13c83d170ce8692fab5923cf8c43d55db99363866fe7e6a6e572f","grades":[1,2,3,4,5],"locales":["en","fr","es"],"readingHash":"17d5267627e16720c7d4a264f19bf88c3f6b22bbfeb760abdf55f5a54fec962b","rehearsal":false,"releaseId":"practice-2026-12-es-beta1"};
const previous={"digest":"1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40","locales":["en","fr"],"releaseId":"practice-2026-12-v2"};
const legacy={"family-2026-12":"fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a","practice-2026-12-v2":"cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d"};
export function validateRelease(settings,versioned,mount){
  const {assetId,...actual}=settings;
  const same=k=>Object.hasOwn(actual,k)&&JSON.stringify(actual[k])===JSON.stringify(expected[k]);
  if(!versioned || !["https://dpourrat-cdx.github.io/giftedntalented/nova/","https://giftedntalented-frontend-preview.onrender.com/nova/"].includes(mount.href) || typeof assetId!=="string" ||
     !/^[0-9a-f]{64}$/.test(assetId) || Object.keys(actual).length!==Object.keys(expected).length ||
     !Object.keys(expected).every(same) || languages.join()!==expected.locales.join())
    throw new Error("Unrecognized Nova Quest release");
  return {voice,saveGames:true,bilingual:true,profiles:true,previous,legacyTarget:"1b23373f8be2b072b28ada68c07099c0e7fe9b37378c98aad74abf3b1d530a40",
    guestApi:new URL("/api/v2/nova/",expected.api).href,
    adminUrl:new URL("/nova-admin/",expected.api).href,
    canMigrate:(game,destination)=>destination===expected.digest && Object.hasOwn(legacy,game.releaseId) &&
      game.digest===legacy[game.releaseId] && Array.isArray(game.pending?.order)};
}