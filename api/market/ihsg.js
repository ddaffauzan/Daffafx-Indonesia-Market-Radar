// IDX index snapshots via TradingView's public Indonesia market scanner.
const INDEXES = [
  { code: "COMPOSITE", symbol: "IDX:COMPOSITE", label: "IHSG" },
  { code: "LQ45", symbol: "IDX:LQ45", label: "LQ45" },
  { code: "IDX30", symbol: "IDX:IDX30", label: "IDX30" }
];
const num = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch("https://scanner.tradingview.com/indonesia/scan", {
      method: "POST", signal: controller.signal,
      headers: { "content-type": "application/json", "accept": "application/json", "origin": "https://www.tradingview.com", "referer": "https://www.tradingview.com/" },
      body: JSON.stringify({ symbols: { tickers: INDEXES.map(x => x.symbol), query: { types: [] } }, columns: ["name", "close", "change", "change_abs", "volume"] })
    });
    if (!response.ok) throw new Error("TradingView scanner HTTP " + response.status);
    const payload = await response.json();
    const rows = new Map((payload.data || []).map(row => [String(row.s || "").toUpperCase(), row.d || []]));
    const data = INDEXES.map(index => {
      const row = rows.get(index.symbol) || [];
      const price = num(row[1]);
      return { code: index.code, label: index.label, symbol: index.symbol, price, changePct: num(row[2]), changeAbs: num(row[3]), volume: num(row[4]), status: price === null ? "unavailable" : "ok", source: "TradingView Indonesia market scanner", sourceUrl: "https://www.tradingview.com/symbols/" + index.symbol.replace(":", "-") + "/" };
    });
    const available = data.filter(x => x.status === "ok").length;
    return res.status(available ? 200 : 502).json({ status: available === data.length ? "ok" : available ? "partial" : "unavailable", provider: "TradingView", updatedAt: new Date().toISOString(), data, message: available ? "" : "Snapshot indeks tidak dikembalikan oleh scanner. Chart IHSG tetap tersedia melalui widget TradingView.", note: "Snapshot indeks mengikuti cakupan dan keterlambatan data TradingView; bukan jaminan feed real-time BEI." });
  } catch (error) {
    console.error("[api/market/ihsg]", error);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ status: "unavailable", provider: "TradingView", updatedAt: new Date().toISOString(), data: INDEXES.map(x => ({ code: x.code, label: x.label, symbol: x.symbol, price: null, changePct: null, status: "unavailable" })), message: "Snapshot indeks belum dapat diambil: " + String(error.message || error) });
  } finally { clearTimeout(timer); }
}
