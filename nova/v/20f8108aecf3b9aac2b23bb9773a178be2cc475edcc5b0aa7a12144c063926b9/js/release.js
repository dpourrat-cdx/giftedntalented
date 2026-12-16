// Family practice is a fixed, versioned catalog, separate from assessments.
import * as voice from "./device.js";

export const practiceId="practice-2026-12-v2";
export const practiceDigest="cdf034dba2d7225fd35f80aa7426ac0b5c0d6e67e80b8c729ef2b986908aa36d";
const parts=Object.freeze({
  "1/standard": "2beb64fbb82b5c443cdfb17e093737b1601f5317226e656c12b0469a83dc088a",
  "1/advanced": "c3483fe821615458935c85a980e5828bb49bddf25fad415301622273592a7574",
  "1/gifted-challenge": "8a47df1d7215b4448c8f2bee39d98728ca1523335bc05faaef543447907d9cf3",
  "2/standard": "f2f83f7ad7aefdcdce6b27df2269024668c80dd9e20c419235a69c94059c9c6f",
  "2/advanced": "e91ecf6e95b358010b63c6a5299287107eeebc910bf6204b0c00499d45320b98",
  "2/gifted-challenge": "f349e6f476f946a052f98f29fe3ab528d547b33c623e1acac1544b45aaf973da",
  "3/standard": "bd9de40de8aafb00db77f99d164808e070064bfc762a6c35b540314928a3ee9c",
  "3/advanced": "dd0d3a45e3c13164a93edf8ea797d0179719d617da7f7e35272703283e5547a0",
  "3/gifted-challenge": "b6caa42ecf9ed0678762bea3ca95aa3c2c0a46695bf601bfc819e767762efd6d",
  "4/standard": "36cfab3789b9772a0c41a61968546b99cd0a005797007f4c8e87486b14be2759",
  "4/advanced": "a5ce39cda582945c1d39bae6feb4cf74f1d609350be5a567663745928c34d5aa",
  "4/gifted-challenge": "57da976d97902e7675bcf67dde22df371db6f7b6bda79d6528ae944d0f3a690e",
  "5/standard": "84a580d21e1d7d6d70edd0d302edcb2c944888c5e98681b51daeff620435567e",
  "5/advanced": "727ea6e64c3117b20cfd10dc7e7b537de4e7268c912a86131b7199e78c3bb107",
  "5/gifted-challenge": "aca9ec33f7b7db26f9d1727f3496942f65438b1b45e4b7596a620235ee9ecf7c"
});
const fields=["assetId","digest","grades","parts","readingHash","rehearsal","releaseId"];
const v32="fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a";

// Only existing guest games have v32 records. The save decoder separately
// checks scope, shape and order, then re-scores against these exact bytes.
function canMigrate(game,destination){
  const order=game.pending?.order;
  return destination===practiceDigest && game.releaseId==="family-2026-12" &&
    game.digest===v32 && Array.isArray(order) && order.length>0 &&
    order.every(row=>Array.isArray(row) && typeof row[0]==="string" &&
      row[0].startsWith("nq-g"+game.grade+"-"));
}

function sameParts(actual){
  return actual && typeof actual==="object" && !Array.isArray(actual) &&
    Object.keys(actual).length===Object.keys(parts).length &&
    Object.keys(parts).every(key=>actual[key]===parts[key]);
}

export function validateRelease(settings,versioned){
  if(!versioned || settings.rehearsal!==false || settings.releaseId!==practiceId ||
    Object.keys(settings).length!==fields.length || !fields.every(key=>Object.hasOwn(settings,key)) ||
    typeof settings.assetId!=="string" || !/^[a-f0-9]{64}$/.test(settings.assetId) ||
    JSON.stringify(settings.grades)!=="[1,2,3,4,5]" ||
    settings.digest!==practiceDigest || settings.readingHash!=="17d5267627e16720c7d4a264f19bf88c3f6b22bbfeb760abdf55f5a54fec962b" ||
    !sameParts(settings.parts))throw new Error("Unknown practice release");
  return {saveGames:true,bilingual:true,profiles:true,voice,canMigrate};
}
