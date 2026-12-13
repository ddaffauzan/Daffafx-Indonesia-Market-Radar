// Public IDX-listed company directory proxy.
// IDXAPI documents GET /companies as a public discovery route (no API key).
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=21600");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let upstream;
    try {
      upstream = await fetch("https://api.idxapi.io/companies", {
        signal: controller.signal,
        headers: { accept: "application/json", "user-agent": "DaffaFxIndonesiaMarketRadar/1.2" }
      });
    } finally {
      clearTimeout(timer);
    }
    if (!upstream.ok) throw new Error("IDXAPI HTTP " + upstream.status);
    const body = await upstream.json();
    const raw = Array.isArray(body) ? body : (body.companies || body.data || body.items || []);
    if (!Array.isArray(raw) || raw.length === 0) throw new Error("Unexpected/empty IDXAPI company response");
    const companies = raw.map(row => ({
      ticker: String(row.ticker || row.code || row.symbol || "").trim().toUpperCase(),
      name: String(row.name || row.companyName || row.company_name || "").trim()
    })).filter(row => /^[A-Z0-9]{2,8}$/.test(row.ticker) && row.name)
      .sort((a, b) => a.ticker.localeCompare(b.ticker));
    if (!companies.length) throw new Error("No valid company records in IDXAPI response");
    res.status(200).json({
      status: "ok",
      source: "IDXAPI public company directory",
      sourceUrl: "https://idxapi.io/docs",
      count: companies.length,
      updatedAt: new Date().toISOString(),
      data: companies,
      coverage: { identity: true, sector: false, board: false, quotes: false }
    });
  } catch (error) {
    console.error("[api/stocks] directory fetch failed:", error);
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({
      status: "unavailable",
      source: "IDXAPI public company directory",
      data: [],
      message: "Direktori emiten sementara tidak dapat diakses. Coba muat ulang."
    });
  }
}
