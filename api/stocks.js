// Company directory with bounded timeouts and independent fallbacks.
const clean = (v) => String(v ?? "").trim();
function normalize(rows) {
  return rows.map(row => ({
    ticker: clean(row.ticker || row.code || row.symbol || row.Code || row.kodeEmiten || row.KodeEmiten || row.kode_emiten || row.EmitenCode || row.StockCode).toUpperCase(),
    name: clean(row.name || row.companyName || row.company_name || row.Name || row.namaEmiten || row.NamaEmiten || row.nama_emiten || row.EmitenName || row.StockName),
    sector: clean(row.sector || row.Sector || row.sectorName || row.Sektor || row.sektor || row.industry || "")
  })).filter(x => /^[A-Z0-9]{2,8}$/.test(x.ticker) && x.name)
    .filter((x, i, a) => a.findIndex(y => y.ticker === x.ticker) === i)
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}
async function timedFetch(url, options = {}, ms = 3500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(url, { ...options, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}
async function idxApiDirectory() {
  const r = await timedFetch("https://api.idxapi.io/companies", {
    headers: { accept: "application/json", "user-agent": "DaffaFxIndonesiaMarketRadar/2.0" }
  });
  if (!r.ok) throw new Error("IDXAPI HTTP " + r.status);
  const body = await r.json();
  const rows = Array.isArray(body) ? body : (body.companies || body.data?.companies || body.data || body.items || body.replies || []);
  const data = normalize(rows);
  if (!data.length) throw new Error("IDXAPI returned no valid issuers");
  return { data, source: "IDXAPI public company directory" };
}
async function idxOfficialDirectory() {
  const url = "https://www.idx.co.id/primary/ListedCompany/Get?length=10000&start=0&search=";
  const r = await timedFetch(url, {
    headers: {
      accept: "application/json, text/plain, */*",
      "user-agent": "Mozilla/5.0 DaffaFxMarketRadar/2.0",
      referer: "https://www.idx.co.id/"
    }
  });
  if (!r.ok) throw new Error("IDX directory HTTP " + r.status);
  const body = await r.json();
  const rows = Array.isArray(body) ? body : (body.data || body.Data || body.items || body.replies || []);
  const data = normalize(rows);
  if (!data.length) throw new Error("IDX directory returned no valid issuers");
  return { data, source: "IDX Listed Company Directory" };
}
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=21600");
  // Run fallbacks concurrently so the slowest provider cannot exceed the function timeout.
  const attempts = await Promise.allSettled([idxApiDirectory(), idxOfficialDirectory()]);
  const success = attempts.find(x => x.status === "fulfilled");
  if (success) {
    const result = success.value;
    return res.status(200).json({
      status: "ok", source: result.source, count: result.data.length,
      updatedAt: new Date().toISOString(), data: result.data,
      coverage: { identity: true, sector: result.data.some(x => x.sector), quotes: false }
    });
  }
  const errors = attempts.map(x => x.status === "rejected" ? String(x.reason?.message || x.reason) : "");
  errors.forEach(message => message && console.error("[api/stocks] provider failed:", message));
  res.setHeader("Cache-Control", "no-store");
  return res.status(502).json({
    status: "unavailable", source: "IDX issuer directory providers", data: [],
    message: "Direktori emiten belum dapat diambil dari penyedia yang tersedia.",
    providers: errors.filter(Boolean)
  });
}
