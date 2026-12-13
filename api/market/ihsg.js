// IHSG chart data endpoint.
// Intentionally returns no price series until a licensed intraday provider is configured.
// Expected provider response: { data: [{ time: 'YYYY-MM-DD' or unix seconds, value: number }], last, changePct, source, dataStatus, updatedAt }.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const range = String(req.query?.range || '1D').toUpperCase();
  const allowed = new Set(['1D', '1W', '1M', '3M', '6M', '1Y']);
  if (!allowed.has(range)) {
    return res.status(400).json({ status: 'error', message: 'Timeframe tidak valid.' });
  }
  // Do not fabricate or substitute delayed values while a live-data provider is absent.
  return res.status(200).json({
    status: 'unavailable',
    message: 'Provider data IHSG belum dikonfigurasi. Tidak ada harga atau candle buatan yang ditampilkan.',
    source: 'Belum terhubung',
    dataStatus: 'not_connected',
    range,
    data: [],
    updatedAt: null
  });
}
