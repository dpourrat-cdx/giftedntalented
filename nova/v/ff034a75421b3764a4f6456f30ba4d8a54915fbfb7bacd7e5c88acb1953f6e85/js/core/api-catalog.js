// Guest API edition only (US19): re-read the public catalog pointer, never a
// question partition. Split from bank.js so the API build ships no bank loader.
// Only the trusted release module supplies the base and capability check.
// Re-read the public pointer, never a question partition, on start or resume.
export async function verifyApiCatalog(config, signal, mount, validateRelease) {
  if(!config.guestApi || config.parts!==undefined)throw new Error("Not an API catalog");
  const {boundedJson}=await import("./question-api.js");
  const response=await fetch(new URL("data/catalog.json",mount),{
    signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",
  });
  if(response.status!==200 || response.redirected)throw new Error("Unavailable catalog");
  const current=await boundedJson(response,8192);
  const capabilities=validateRelease(current,config.assetId!==undefined,mount);
  if(!capabilities.guestApi || current.releaseId!==config.releaseId || current.digest!==config.digest ||
     current.assetId!==config.assetId || current.readingHash!==config.readingHash ||
     current.rehearsal!==config.rehearsal || JSON.stringify(current.grades)!==JSON.stringify(config.grades) ||
     JSON.stringify(current.locales)!==JSON.stringify(config.locales))throw new Error("Catalog changed");
}
