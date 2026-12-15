export async function loadBank(config, signal, mount=document.baseURI) {
  const local = ["localhost","127.0.0.1","[::1]"].includes(location.hostname);
  if (config.rehearsal && !local) throw new Error("Local rehearsal only");
  if (!/^[a-f0-9]{64}$/.test(config.digest)) throw new Error("No approved manifest");
  // Revalidate only at the start of a run. An open tab must not start a withdrawn bank.
  const current=await fetch(new URL("data/catalog.json",mount),{signal,cache:"no-store"});
  if (!current.ok) throw new Error("Catalog unavailable");
  const manifest=await current.json();
  if (manifest.digest!==config.digest || manifest.releaseId!==config.releaseId || manifest.assetId!==config.assetId ||
      manifest.readingHash!==config.readingHash || manifest.rehearsal!==config.rehearsal || manifest.allStories!==config.allStories || JSON.stringify(manifest.grades)!==JSON.stringify(config.grades)) {
    throw new Error("Catalog changed");
  }
  const url = new URL("data/"+config.digest+".json",mount);
  const res = await fetch(url,{signal,cache:"no-store"});
  if (!res.ok) throw new Error("Missing bank");
  const bytes = await res.arrayBuffer();
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  const digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  if (digest !== config.digest) throw new Error("Stale bank");
  const bank=JSON.parse(new TextDecoder().decode(bytes));
  if (bank.releaseId!==config.releaseId || !Array.isArray(bank.questions)) throw new Error("Wrong release");
  return bank.questions;
}
