// IDX listed securities directory through Zapi. Keep API key server-side only.
const clean = value => String(value ?? "").trim();
function rowsFrom(payload) {
  const candidates = [
    payload?.data?.data,
    payload?.data?.items,
    payload?.data?.companies,
    payload?.data?.results,
    payload?.data,
    payload?.items,
    payload?.results,
    payload
  ];
  return candidates.find(Array.isArray) || [];
}
function pick(row, names) {
  if (!row || typeof row !== "object") return "";
  for (const name of names) {
    const found = Object.entries(row).find(([key, value]) =>
      key.toLowerCase() === name.toLowerCase() && value !== null && value !== undefined && value !== ""
    );
    if (found) return found[1];
  }
  return "";
}
function normalize(rows) {
  return rows.map(row => ({
    ticker: clean(pick(row, ["Code","StockCode","ticker","symbol","code","KodeEmiten"])).toUpperCase(),
    name: clean(pick(row, ["Name","StockName","companyName","company_name","name","NamaEmiten"])),
    sector: clean(pick(row, ["Sector","SectorName","Industry","IndustryName","sektor","SubSector"])),
    board: clean(pick(row, ["ListingBoard","Board"," papan"])),
    listingDate: clean(pick(row, ["ListingDate","listingDate"]))
  })).filter(x => /^[A-Z0-9]{2,8}$/.test(x.ticker) && x.name)
    .filter((x, i, all) => all.findIndex(y => y.ticker === x.ticker) === i)
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}
async function fetchZapi(path, timeoutMs = 12000) {
  const key = process.env.ZAPI_API_KEY;
  if (!key) throw new Error("ZAPI_API_KEY belum ditemukan di Environment Variables Vercel. Tambahkan key lalu redeploy.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("https://api.zapi.ink/v1/finance:idx/" + path, {
      headers: { "x-api-key": key, accept: "application/json" },
      signal: controller.signal
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = body?.message || body?.error || body?.detail || "HTTP " + response.status;
      throw new Error("Zapi " + response.status + ": " + String(detail).slice(0, 220));
    }
    if (body?.error || body?.status === "error") throw new Error(String(body.message || body.error));
    return body;
  } finally { clearTimeout(timer); }
}
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=86400, stale-while-revalidate=172800");
  if (req.method !== "GET") return res.status(405).json({ status: "error", message: "Gunakan GET." });
  try {
    const payload = await fetchZapi("securities?length=1000&start=0");
    const data = normalize(rowsFrom(payload));
    if (!data.length) throw new Error("Zapi berhasil dihubungi tetapi format daftar securities kosong/tidak dikenali.");
    const meta = payload?.data || {};
    return res.status(200).json({
      status: "ok", source: "Zapi · IDX Securities", count: data.length,
      recordsTotal: meta.recordsTotal ?? data.length,
      updatedAt: payload.timestamp || new Date().toISOString(),
      data,
      coverage: { identity: true, sector: data.some(x => x.sector), quotes: false },
      note: "Direktori kode dan nama emiten BEI. Zapi Securities tidak menyediakan sektor pada seluruh baris."
    });
  } catch (error) {
    console.error("[api/stocks] Zapi:", error);
    res.setHeader("Cache-Control", "no-store");
    const message = String(error.message || error);
    const status = message.includes("belum ditemukan") ? 503 : 502;
    return res.status(status).json({
      status: "unavailable", source: "Zapi · IDX Securities", data: [], count: 0,
      updatedAt: new Date().toISOString(), message,
      hint: "Pastikan ZAPI_API_KEY tersimpan pada Production Environment Vercel dan lakukan redeploy."
    });
  }
}
