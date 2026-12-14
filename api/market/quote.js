// IDX stock quotes via Zapi stock-summary. API key remains on the server.
const clean = v => String(v ?? "").trim();
function pick(row, names) {
  if (!row || typeof row !== "object") return null;
  for (const name of names) {
    const item = Object.entries(row).find(([key, value]) =>
      key.toLowerCase() === name.toLowerCase() && value !== null && value !== undefined && value !== ""
    );
    if (item) return item[1];
  }
  return null;
}
function numberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}
function rowsFrom(payload) {
  const candidates = [payload?.data?.data, payload?.data?.items, payload?.data?.results, payload?.data, payload?.items, payload];
  return candidates.find(Array.isArray) || [];
}
async function fetchSummary() {
  const key = process.env.ZAPI_API_KEY;
  if (!key) throw new Error("ZAPI_API_KEY belum ditemukan di Vercel.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const url = "https://api.zapi.ink/v1/finance:idx/stock-summary?length=5000&start=0";
    const response = await fetch(url, { headers: { "x-api-key": key, accept: "application/json" }, signal: controller.signal });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error("Zapi HTTP " + response.status + ": " + String(payload.message || payload.error || "permintaan ditolak").slice(0, 180));
    return { payload, rows: rowsFrom(payload) };
  } finally { clearTimeout(timer); }
}
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=180");
  if (req.method !== "GET") return res.status(405).json({ status: "error", message: "Gunakan GET." });
  const symbols = String(req.query?.symbol || "").toUpperCase().split(",")
    .map(s => s.replace(/\.JK$/, "").trim()).filter(s => /^[A-Z0-9]{2,8}$/.test(s)).slice(0, 10);
  if (!symbols.length) return res.status(400).json({ status: "error", message: "Kode saham tidak valid." });
  try {
    const { payload, rows } = await fetchSummary();
    const wanted = new Set(symbols);
    const found = rows.filter(row => wanted.has(clean(pick(row, ["StockCode","Code","ticker","symbol"])).toUpperCase()));
    const data = symbols.map(symbol => {
      const row = found.find(x => clean(pick(x, ["StockCode","Code","ticker","symbol"])).toUpperCase() === symbol);
      if (!row) return { status: "unavailable", symbol: symbol + ".JK", message: "Belum ada baris quote untuk kode ini pada ringkasan perdagangan Zapi." };
      const price = numberOrNull(pick(row, ["Close","Last","Price","LastPrice"]));
      const previous = numberOrNull(pick(row, ["Previous","PreviousClose","PrevClose"]));
      let changePct = numberOrNull(pick(row, ["percentage","Percentage","ChangePercent","ChangePct","persen"]));
      if (changePct === null && price !== null && previous) changePct = (price - previous) / previous * 100;
      return {
        status: price === null ? "unavailable" : "ok", symbol: symbol + ".JK",
        price, previousClose: previous, changePct,
        open: numberOrNull(pick(row, ["OpenPrice","Open"])),
        dayHigh: numberOrNull(pick(row, ["High","DayHigh"])),
        dayLow: numberOrNull(pick(row, ["Low","DayLow"])),
        volume: numberOrNull(pick(row, ["Volume","TradeVolume"])),
        currency: "IDR",
        marketTime: pick(row, ["Date","TradeDate","UpdatedAt"]) || payload.timestamp || null,
        source: "Zapi · IDX stock-summary",
        sourceUrl: "https://zapi.ink/api/finance/idx/stock-summary"
      };
    });
    return res.status(200).json({
      status: data.some(x => x.status === "ok") ? "ok" : "unavailable",
      source: "Zapi · IDX stock-summary", updatedAt: payload.timestamp || new Date().toISOString(),
      data, note: "Snapshot ringkasan perdagangan BEI dari Zapi. Waktu dan keterlambatan mengikuti sumber IDX."
    });
  } catch (error) {
    console.error("[api/market/quote] Zapi:", error);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({
      status: "unavailable", source: "Zapi · IDX stock-summary",
      message: String(error.message || error),
      hint: "Periksa ZAPI_API_KEY di Vercel Production lalu redeploy.",
      updatedAt: new Date().toISOString(),
      data: symbols.map(symbol => ({ status: "unavailable", symbol: symbol + ".JK", message: String(error.message || error) }))
    });
  }
}
