// Public IDX issuer directory with response-shape normalization and independent fallbacks.
const clean = value => String(value ?? "").trim();
function field(row, names) {
  if (!row || typeof row !== "object") return "";
  for (const name of names) {
    if (row[name] !== undefined && row[name] !== null && row[name] !== "") return row[name];
  }
  const entries = Object.entries(row);
  for (const name of names) {
    const found = entries.find(([key, value]) => key.toLowerCase() === name.toLowerCase() && value !== undefined && value !== null && value !== "");
    if (found) return found[1];
  }
  return "";
}
function extractRows(body) {
  if (Array.isArray(body)) return body;
  const candidates = [
    body?.data, body?.companies, body?.items, body?.results, body?.rows,
    body?.Data, body?.Companies, body?.result, body?.payload,
    body?.data?.companies, body?.data?.items, body?.data?.results,
    body?.result?.data, body?.payload?.data
  ];
  return candidates.find(Array.isArray) || [];
}
function normalize(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map(row => ({
    ticker: clean(field(row, [
      "ticker","symbol","code","stockCode","stock_code","tickerCode","ticker_code",
      "KodeEmiten","kodeEmiten","kode_emiten","EmitenCode","StockCode","secCode"
    ])).toUpperCase(),
    name: clean(field(row, [
      "name","companyName","company_name","company","issuerName","issuer_name",
      "NamaEmiten","namaEmiten","nama_emiten","EmitenName","StockName","issuer"
    ])),
    sector: clean(field(row, [
      "sector","sectorName","industry","industryName","Sektor","sektor","SubSektor","subSector"
    ]))
  }))
  .filter(item => /^[A-Z0-9]{2,8}$/.test(item.ticker) && item.name)
  .filter((item, index, all) => all.findIndex(other => other.ticker === item.ticker) === index)
  .sort((a, b) => a.ticker.localeCompare(b.ticker));
}
async function timedFetch(url, options = {}, ms = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response;
  } finally {
    clearTimeout(timer);
  }
}
async function idxApiDirectory() {
  const response = await timedFetch("https://api.idxapi.io/companies", {
    headers: { accept: "application/json", "user-agent": "DaffaFxIndonesiaMarketRadar/3.0" }
  });
  const body = await response.json();
  const rows = extractRows(body);
  const data = normalize(rows);
  if (!data.length) throw new Error("IDXAPI /companies: format respons tidak dikenali atau tidak ada emiten valid");
  return { data, source: "IDXAPI public company directory" };
}
async function idxOfficialDirectory() {
  const url = "https://www.idx.co.id/primary/ListedCompany/Get?length=10000&start=0&search=";
  const response = await timedFetch(url, {
    headers: {
      accept: "application/json, text/plain, */*",
      "user-agent": "Mozilla/5.0 DaffaFxMarketRadar/3.0",
      referer: "https://www.idx.co.id/"
    }
  });
  const body = await response.json();
  const rows = extractRows(body);
  const data = normalize(rows);
  if (!data.length) throw new Error("IDX official directory: format respons tidak dikenali atau tidak ada emiten valid");
  return { data, source: "IDX Listed Company Directory" };
}
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=21600");
  const attempts = await Promise.allSettled([idxApiDirectory(), idxOfficialDirectory()]);
  const success = attempts.find(result => result.status === "fulfilled");
  if (success) {
    const result = success.value;
    return res.status(200).json({
      status: "ok",
      source: result.source,
      count: result.data.length,
      updatedAt: new Date().toISOString(),
      data: result.data,
      coverage: { identity: true, sector: result.data.some(item => item.sector), quotes: false }
    });
  }
  const providers = attempts.map(result => result.status === "rejected"
    ? String(result.reason?.message || result.reason)
    : "").filter(Boolean);
  providers.forEach(message => console.error("[api/stocks] provider failed:", message));
  res.setHeader("Cache-Control", "no-store");
  return res.status(502).json({
    status: "unavailable",
    source: "IDX issuer directory providers",
    data: [],
    count: 0,
    updatedAt: new Date().toISOString(),
    message: "Direktori emiten tidak berhasil diambil. Detail kegagalan sumber tersedia untuk diagnosis.",
    providers
  });
}
