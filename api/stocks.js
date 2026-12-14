// IDX issuer directory with public API + official IDX fallback.
const clean = value => String(value ?? "").trim();
function field(row, names) {
  if (!row || typeof row !== "object") return "";
  const entries = Object.entries(row);
  for (const name of names) {
    const hit = entries.find(([key, value]) =>
      key.toLowerCase() === name.toLowerCase() && value !== undefined && value !== null && value !== ""
    );
    if (hit) return hit[1];
  }
  return "";
}
function extractRows(body) {
  if (Array.isArray(body)) return body;
  const queue = [body];
  const seen = new Set();
  while (queue.length) {
    const value = queue.shift();
    if (!value || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    if (Array.isArray(value)) {
      if (value.length && value.some(item => item && typeof item === "object")) return value;
      continue;
    }
    for (const [key, child] of Object.entries(value)) {
      if (Array.isArray(child) && child.length && child.some(item => item && typeof item === "object")) return child;
      if (child && typeof child === "object") queue.push(child);
    }
  }
  return [];
}
function normalize(rows) {
  return rows.map(row => ({
    ticker: clean(field(row, ["ticker","symbol","code","stockCode","stock_code","tickerCode","ticker_code","KodeEmiten","kodeEmiten","kode_emiten","EmitenCode","StockCode","secCode"])).toUpperCase(),
    name: clean(field(row, ["name","companyName","company_name","company","issuerName","issuer_name","NamaEmiten","namaEmiten","nama_emiten","EmitenName","StockName","issuer"])),
    sector: clean(field(row, ["sector","sectorName","industry","industryName","Sektor","sektor","SubSektor","subSector"]))
  }))
  .filter(x => /^[A-Z0-9]{2,8}$/.test(x.ticker) && x.name)
  .filter((x, i, all) => all.findIndex(y => y.ticker === x.ticker) === i)
  .sort((a, b) => a.ticker.localeCompare(b.ticker));
}
async function fetchJson(url, headers = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers, signal: controller.signal, redirect: "follow" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}
async function idxApiDirectory() {
  const body = await fetchJson("https://api.idxapi.io/companies", {
    accept: "application/json",
    "user-agent": "DaffaFxIndonesiaMarketRadar/3.1"
  });
  const data = normalize(extractRows(body));
  if (!data.length) throw new Error("IDXAPI /companies mengembalikan format kosong/tidak dikenal");
  return { data, source: "IDXAPI public company directory" };
}
async function idxOfficialDirectory() {
  // The supported IDX route is GetCompanyProfiles, not the obsolete /Get route.
  const url = "https://www.idx.co.id/primary/ListedCompany/GetCompanyProfiles?start=0&length=10000&code=";
  const body = await fetchJson(url, {
    accept: "application/json, text/plain, */*",
    "user-agent": "Mozilla/5.0 (compatible; DaffaFxMarketRadar/3.1)",
    referer: "https://www.idx.co.id/"
  });
  const data = normalize(extractRows(body));
  if (!data.length) throw new Error("IDX GetCompanyProfiles mengembalikan format kosong/tidak dikenal");
  return { data, source: "IDX Listed Company Profiles" };
}
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=3600");
  const attempts = await Promise.allSettled([idxApiDirectory(), idxOfficialDirectory()]);
  const success = attempts.find(x => x.status === "fulfilled");
  if (success) {
    const result = success.value;
    return res.status(200).json({
      status: "ok",
      source: result.source,
      count: result.data.length,
      updatedAt: new Date().toISOString(),
      data: result.data,
      coverage: { identity: true, sector: result.data.some(x => x.sector), quotes: false }
    });
  }
  const providers = attempts.map(x => x.status === "rejected" ? String(x.reason?.message || x.reason) : "");
  providers.forEach(message => console.error("[api/stocks] provider failed:", message));
  res.setHeader("Cache-Control", "no-store");
  return res.status(502).json({
    status: "unavailable",
    source: "IDX issuer directory providers",
    data: [],
    count: 0,
    updatedAt: new Date().toISOString(),
    message: "Direktori emiten tidak berhasil diambil.",
    providers
  });
}
