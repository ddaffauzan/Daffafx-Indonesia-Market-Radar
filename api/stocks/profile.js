// Lazy IDX issuer profiles. Each unique symbol costs 5 Zapi Zap; cache for six hours.
const clean = value => String(value ?? "").trim();
const pick = (obj, names) => {
  if (!obj || typeof obj !== "object") return null;
  for (const name of names) {
    const found = Object.entries(obj).find(([key, value]) => key.toLowerCase() === name.toLowerCase() && value !== null && value !== undefined && value !== "");
    if (found) return found[1];
  }
  return null;
};
async function fetchProfile(code, key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let response;
  try {
    response = await fetch("https://api.zapi.ink/v1/finance:idx/company-profile?code=" + encodeURIComponent(code), {
      headers: { "x-api-key": key, accept: "application/json" }, signal: controller.signal
    });
  } finally { clearTimeout(timer); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Zapi HTTP " + response.status + " untuk " + code);
  const p = body?.data?.data && !Array.isArray(body.data.data) ? body.data.data : body?.data;
  if (!p || typeof p !== "object") throw new Error("Profil " + code + " kosong.");
  return {
    ticker: code,
    name: clean(pick(p, ["name","companyName","NamaEmiten","StockName"])),
    sector: clean(pick(p, ["sector","Sector","sectorName","SectorName","sektor"])) || null,
    subsector: clean(pick(p, ["subsector","subSector","SubSector","industry","Industry"])) || null,
    businessDescription: clean(pick(p, ["businessDescription","business","BusinessActivity","KegiatanUsaha","description"])) || null,
    board: clean(pick(p, ["board","ListingBoard","listingBoard"])) || null,
    address: clean(pick(p, ["address","Alamat"])) || null,
    source: "Zapi · IDX Company Profile",
    updatedAt: body.timestamp || new Date().toISOString()
  };
}
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=21600, stale-while-revalidate=43200");
  if (req.method !== "GET") return res.status(405).json({ status: "error", message: "Gunakan GET." });
  const symbols = [...new Set(String(req.query?.symbols || "").toUpperCase().split(",").map(x => x.trim()).filter(x => /^[A-Z0-9]{2,8}$/.test(x)))].slice(0, 12);
  if (!symbols.length) return res.status(400).json({ status: "error", message: "Parameter symbols wajib berisi kode emiten." });
  const key = process.env.ZAPI_API_KEY;
  if (!key) return res.status(503).json({ status: "unavailable", message: "ZAPI_API_KEY belum disetel di Vercel." });
  const results = await Promise.all(symbols.map(async ticker => {
    try { return { ...await fetchProfile(ticker, key), status: "ok" }; }
    catch (error) { return { ticker, status: "unavailable", sector: null, message: String(error.message || error) }; }
  }));
  return res.status(200).json({
    status: results.some(x => x.status === "ok") ? "ok" : "unavailable",
    source: "Zapi · IDX Company Profile",
    count: results.filter(x => x.status === "ok").length,
    data: results,
    note: "Profil sektor dimuat secara bertahap per emiten dan disimpan cache 6 jam. Kode yang tidak memiliki profil tetap ditandai belum tersedia."
  });
}
