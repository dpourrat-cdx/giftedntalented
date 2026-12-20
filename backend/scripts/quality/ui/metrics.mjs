export const languages = { en: "English", fr: "French", es: "Spanish", unknown: "Unknown" };
export const levels = { standard: "Standard", advanced: "Advanced", "gifted-challenge": "Gifted Challenge" };
export const statuses = { small: "Small sample", review: "For review", normal: "Not flagged" };
export const number = n => n.toLocaleString("en-US");
export const percent = (right, n) => n ? (100 * right / n).toLocaleString("en-US", { maximumFractionDigits: 1 }) + "%" : "N/A";

export function prepare(row) {
  const count = row.correct + row.incorrect;
  const rate = count ? row.correct / count : null;
  const status = count < 20 ? "small" : rate < 0.4 ? "review" : "normal";
  return { ...row, count, rate, status };
}

// Compare before filtering so choosing a single language keeps its reference.
export function assess(data) {
  const rows=data.map(prepare);
  const best=new Map();
  const key=r=>[r.catalog,r.item_id,r.revision,r.grade,r.skill,r.challenge].join("/");
  const eligible=r=>r.count>=20 && r.lang!=="unknown";
  for (const row of rows) {
    if (!eligible(row)) continue;
    const id=key(row);
    const top=best.get(id);
    if (!top || row.rate>top.rate) best.set(id,row);
  }
  for (const row of rows) {
    if (!eligible(row)) continue;
    const top=best.get(key(row));
    if (top.lang===row.lang) continue;
    const points=(top.rate-row.rate)*100;
    if (points+1e-10<25) continue;
    row.gap={lang:top.lang,points:Math.round(points*10)/10};
    row.status="review";
  }
  return rows;
}

function low(a,b) {
  return (a.rate ?? 2) - (b.rate ?? 2) || b.count - a.count;
}
const priority = { review: 0, normal: 1, small: 2 };
const sorts = {
  priority: (a,b) => priority[a.status] - priority[b.status] || low(a,b),
  low, high: (a,b) => (b.rate ?? -1) - (a.rate ?? -1) || b.count - a.count,
  volume: (a,b) => b.count - a.count || low(a,b),
  gap: (a,b) => (b.gap?.points??0) - (a.gap?.points??0) || low(a,b),
  timeouts: (a,b) => b.timeouts - a.timeouts || low(a,b),
};

export function filtered(rows, { query, sort, filters }) {
  const text = query.trim().toLowerCase();
  return rows.filter(row => Object.entries(filters).every(([key, val]) => !val || String(row[key]) === val) &&
    (!text || [row.item_id,row.prompt].some(s => s?.toLowerCase().includes(text)))).sort(sorts[sort]);
}

export function summary(rows) {
  const add = key => rows.reduce((n,r) => n + r[key], 0);
  const answers = add("count");
  return { count: number(rows.length), answers: number(answers), percent: percent(add("correct"), answers),
    timeouts: number(add("timeouts")), flagged: number(rows.filter(r => r.status === "review").length) };
}

export function comparison(rows,item) {
  const peers = rows.filter(r=>r.catalog===item.catalog && r.item_id!==item.item_id &&
    r.lang===item.lang && r.challenge===item.challenge && r.grade===item.grade && r.skill===item.skill);
  const count = peers.reduce((sum,row)=>sum+row.count,0);
  if (count < 20) return null;
  return { rate: percent(peers.reduce((sum,row)=>sum+row.correct,0), count), count };
}

export function csv(rows) {
  // Only constrained identifiers and counters; never include prompts, solutions or free-form text.
  const fields = ["catalog","item_id","revision","lang","grade","skill","challenge","correct","incorrect","count","timeouts","success_percent","gap_vs","gap_points","status"];
  return [fields.join(","), ...rows.map(row => {
    const record = { ...row, success_percent: row.count ? (100 * row.rate).toFixed(2) : "",
      gap_vs:row.gap?.lang??"", gap_points:row.gap?.points??"" };
    return fields.map(key => '"' + String(record[key]).replaceAll('"','""') + '"').join(",");
  })].join("\r\n");
}
