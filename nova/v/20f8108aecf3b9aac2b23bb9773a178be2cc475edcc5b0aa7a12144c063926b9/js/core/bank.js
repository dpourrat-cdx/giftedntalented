function sameParts(parts,current){
  return current && typeof current==="object" && !Array.isArray(current) &&
    Object.keys(parts).length===Object.keys(current).length &&
    Object.keys(parts).every(key=>parts[key]===current[key]);
}

async function sha256(bytes){
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}

async function partition(config,manifest,selection){
  if(!selection || !sameParts(config.parts,manifest.parts))throw new Error("Changed partition");
  // Verify the complete map before trusting one of its individual file hashes.
  const canonical=JSON.stringify(config.parts,Object.keys(config.parts).sort((a,b)=>a.localeCompare(b,"en")));
  if(await sha256(new TextEncoder().encode(canonical))!==config.digest)throw new Error("Invalid partition map");
  return config.parts[selection.grade+"/"+selection.challenge];
}

export async function loadBank(config, signal, mount, selection) {
  if(mount===undefined)mount=document.baseURI;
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
  const divided=config.parts!==undefined;
  if(divided!==(manifest.parts!==undefined))throw new Error("Changed partition");
  const expected=divided?await partition(config,manifest,selection):config.digest;
  if(typeof expected!=="string" || !/^[a-f0-9]{64}$/.test(expected))throw new Error("Missing partition");
  const url = new URL("data/"+expected+".json",mount);
  const res = await fetch(url,{signal,cache:"no-store"});
  if (!res.ok) throw new Error("Missing bank");
  const bytes = await res.arrayBuffer();
  const digest=await sha256(bytes);
  if (digest !== expected) throw new Error("Stale bank");
  const bank=JSON.parse(new TextDecoder().decode(bytes));
  if (bank.releaseId!==config.releaseId || !Array.isArray(bank.questions)) throw new Error("Wrong release");
  if(divided && bank.questions.some(q=>q.grade!==selection.grade || q.challenge!==selection.challenge))
    throw new Error("Wrong partition");
  return bank.questions;
}
