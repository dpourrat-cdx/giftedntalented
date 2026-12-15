// The public player accepts only this exact five-grade practice release.
const fields=["assetId","digest","grades","readingHash","rehearsal","releaseId"];

export function validateRelease(settings,versioned){
  const {grades,digest,releaseId,readingHash}=settings;
  if(!versioned || releaseId!=="family-2026-12" || settings.rehearsal!==false ||
     Object.keys(settings).length!==fields.length || !fields.every(key=>Object.hasOwn(settings,key)) ||
     grades.join(",")!=="1,2,3,4,5" || typeof readingHash!=="string" || !/^[a-f0-9]{64}$/.test(readingHash) ||
     digest!=="fb04676ff0ac7e838eae08ed16c3f25ffa7bab1eef89c4cf597804df38bede1a"){
    throw new Error("Unknown game release");
  }
  return {saveGames:true};
}
