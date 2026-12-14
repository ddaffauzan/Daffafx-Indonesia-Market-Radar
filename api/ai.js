// DaffaFx Emiten Intelligence — data-first issuer research.
const MODEL = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const clip = (value, max = 12000) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? text.slice(0, max) + "…[dipotong]" : text;
};
async function fetchJson(url, options = {}, timeoutMs = 1350) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } finally { clearTimeout(timer); }
}
function compactData(value) {
  if (Array.isArray(value)) return value.slice(0, 4);
  if (!value || typeof value !== "object") return value;
  const out = { ...value };
  for (const key of ["periods", "data", "items", "results", "events", "dividends", "actions"]) {
    if (Array.isArray(out[key])) out[key] = out[key].slice(0, 4);
  }
  return out;
}
async function getFundamentals(symbol) {
  const key = process.env.IDXAPI_API_KEY;
  if (!key) return { status: "not_configured", message: "IDXAPI_API_KEY belum disetel di Vercel." };
  const base = "https://api.idxapi.io";
  const headers = { accept: "application/json", authorization: "Bearer " + key };
  const requests = [
    ["rasio", "/v1/ratios?period=quarter&limit=4"],
    ["metrik_valuasi", "/v1/key-metrics?period=quarter&limit=4"],
    ["pertumbuhan", "/v1/financial-growth?period=quarter&limit=4&comparison=yoy"],
    ["laba_rugi", "/v1/income-statement?period=quarter&limit=4&labelsVersion=normalized"],
    ["neraca", "/v1/balance-sheet-statement?period=quarter&limit=4&labelsVersion=normalized"],
    ["arus_kas", "/v1/cash-flow-statement?period=quarter&limit=4&labelsVersion=normalized"],
    ["aksi_korporasi", "/v1/corporate-actions"],
    ["dividen", "/v1/dividends"],
    ["struktur_modal", "/v1/capital-structure"]
  ];
  const results = await Promise.all(requests.map(async ([name, path]) => {
    try {
      const data = await fetchJson(base + path + (path.includes("?") ? "&" : "?") + "symbol=" + encodeURIComponent(symbol), { headers });
      return { name, status: "available", data: compactData(data) };
    } catch (error) {
      return { name, status: "unavailable", message: String(error.message || error) };
    }
  }));
  const available = results.filter(x => x.status === "available").length;
  return { status: available ? "partial_or_ok" : "unavailable", source: "IDXAPI", available, total: results.length, results };
}
async function getQuote(symbol) {
  const key = process.env.ZAPI_API_KEY;
  if (!key) throw new Error("ZAPI_API_KEY belum disetel di Vercel.");
  const code = symbol.replace(/\\.JK$/i, "").toUpperCase();
  const url = "https://api.zapi.ink/v1/finance:idx/stock-summary?length=10&start=0&code=" + encodeURIComponent(code);
  const payload = await fetchJson(url, { headers: { "x-api-key": key, accept: "application/json" } }, 5000);
  const rows = payload?.data?.data || payload?.data?.items || [];
  const row = rows.find(item => String(item.StockCode || item.Code || item.ticker || "").toUpperCase() === code);
  if (!row) throw new Error("Quote tepat untuk " + code + " tidak ditemukan; AI tidak akan memakai harga emiten lain.");
  const n = value => { const result = Number(value); return value === null || value === undefined || value === "" || !Number.isFinite(result) ? null : result; };
  const price = n(row.Close ?? row.Last ?? row.Price);
  const previousClose = n(row.Previous ?? row.PreviousClose ?? row.PrevClose);
  const change = n(row.Change ?? row.change);
  const changePct = n(row.percentage ?? row.persen ?? row.ChangePct) ?? (price !== null && previousClose !== null && previousClose !== 0 ? (price / previousClose - 1) * 100 : null);
  return {
    symbol: code + ".JK", price, previousClose, change, changePct,
    open: n(row.OpenPrice ?? row.Open), high: n(row.High), low: n(row.Low),
    volume: n(row.Volume), value: n(row.Value), frequency: n(row.Frequency),
    foreignBuy: n(row.ForeignBuy), foreignSell: n(row.ForeignSell),
    currency: "IDR", marketTime: row.Date || payload.timestamp || null,
    source: "Zapi · IDX stock-summary",
    sourceUrl: "https://zapi.ink/api/finance/idx/stock-summary",
    note: "Snapshot ringkasan perdagangan BEI. Waktu dan keterlambatan mengikuti sumber IDX."
  };
}
async function getIssuerProfile(symbol) {
  const key = process.env.ZAPI_API_KEY;
  if (!key) return { status: "not_configured" };
  const code = symbol.replace(/\\.JK$/i, "").toUpperCase();
  try {
    const payload = await fetchJson("https://api.zapi.ink/v1/finance:idx/company-profile?code=" + encodeURIComponent(code), {
      headers: { "x-api-key": key, accept: "application/json" }
    }, 4500);
    const p = payload?.data?.data && !Array.isArray(payload.data.data) ? payload.data.data : payload?.data;
    if (!p || typeof p !== "object") throw new Error("Profil emiten kosong.");
    const first = (...keys) => {
      for (const key of keys) {
        const entry = Object.entries(p).find(([k,v]) => k.toLowerCase() === key.toLowerCase() && v !== null && v !== undefined && v !== "");
        if (entry) return entry[1];
      }
      return null;
    };
    return {
      status: "available", symbol: code,
      name: first("name","companyName","NamaEmiten"),
      sector: first("sector","sectorName","Sector"),
      subsector: first("subsector","subSector","SubSector","industry"),
      businessDescription: first("businessDescription","business","BusinessActivity","KegiatanUsaha","description"),
      board: first("board","ListingBoard","listingBoard"),
      source: "Zapi · IDX Company Profile",
      updatedAt: payload.timestamp || null
    };
  } catch (error) {
    return { status: "unavailable", message: String(error.message || error) };
  }
}
async function gemini(prompt, maxTokens = 1800, timeoutMs = 6000) {
  const key = process.env.GEMINI_API_KEY;
  const model = MODEL();
  const data = await fetchJson(
    "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(key),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens }
      })
    }, timeoutMs
  );
  const answer = data?.candidates?.[0]?.content?.parts?.map(x => x.text || "").join("\n").trim();
  if (!answer) throw new Error("Respons Gemini kosong atau diblokir.");
  return { answer, model };
}
export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ message: "Gunakan POST." });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ status: "ai_not_configured", message: "AI belum aktif. Tambahkan GEMINI_API_KEY di Vercel Environment Variables." });
  let body;
  try { body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {}); }
  catch { return res.status(400).json({ message: "Format request tidak valid." }); }

  if (body.mode === "discover") {
    const question = String(body.question || "").slice(0, 1200);
    const companies = (Array.isArray(body.companies) ? body.companies : []).slice(0, 1000)
      .map(x => ({ ticker: String(x.ticker || "").slice(0, 10), name: String(x.name || "").slice(0, 140), sector: String(x.sector || "").slice(0, 80) }))
      .filter(x => x.ticker && x.name);
    if (!question.trim()) return res.status(400).json({ message: "Tulis kriteria emiten yang ingin dicari." });
    if (!companies.length) return res.status(409).json({ message: "Direktori emiten belum tersedia." });
    const prompt = [
      "Anda asisten riset dan pencarian emiten Bursa Efek Indonesia. Jawab Bahasa Indonesia.",
      "Pilih maksimal 8 kandidat HANYA dari direktori yang diberikan. Jangan mengarang data keuangan, harga, kinerja, valuasi, atau prospek.",
      "Jelaskan kriteria yang cocok berdasarkan nama dan sektor saja. Tegaskan bahwa hasil ini penyaringan awal metadata, bukan ranking kualitas investasi.",
      "Untuk setiap kandidat sebutkan kode, nama, alasan relevansi, dan data yang harus diperiksa selanjutnya.",
      "Pertanyaan pengguna: " + question,
      "Direktori kandidat: " + clip(companies, 22000)
    ].join("\n\n");
    try {
      const result = await gemini(prompt, 1100, 5500);
      return res.status(200).json({ status: "ok", mode: "discover", model: result.model, answer: result.answer, candidates: companies.length, updatedAt: new Date().toISOString(), note: "Pencarian hanya memakai metadata direktori emiten." });
    } catch (error) {
      console.error("[api/ai] discovery", error);
      return res.status(502).json({ message: "AI pencarian emiten gagal. Periksa model dan API key Gemini." });
    }
  }

  const symbol = String(body.symbol || "").toUpperCase().replace(/[^A-Z0-9.]/g, "").slice(0, 12);
  const company = String(body.company || "").slice(0, 200);
  const question = String(body.question || "Buat analisis menyeluruh mengenai kondisi, fundamental, peluang, risiko, dan hal yang perlu dipantau.").slice(0, 1500);
  if (!/^[A-Z0-9]{2,8}(\.JK)?$/.test(symbol)) return res.status(400).json({ message: "Kode emiten tidak valid." });

  const [quoteState, issuerProfile, fundamentals] = await Promise.all([
    getQuote(symbol).then(quote => ({ quote, error: null })).catch(error => ({ quote: null, error: String(error.message || error) })),
    getIssuerProfile(symbol),
    getFundamentals(symbol)
  ]);
  const { quote, error: quoteError } = quoteState;
  const prompt = [
    "PERAN: Anda adalah analis riset ekuitas Indonesia yang teliti untuk DaffaFx Indonesia Market Radar. Tulis Bahasa Indonesia profesional, informatif, mudah dipahami, dan spesifik pada emiten.",
    "ATURAN WAJIB: hanya gunakan fakta yang benar-benar ada dalam payload. Jangan mengarang angka, tanggal laporan, rasio, berita, aksi korporasi, target harga, rekomendasi, atau penyebab pergerakan. Nilai null/field yang tidak ada berarti TIDAK TERSEDIA, bukan nol. Bedakan data kuartalan dan tahunan. Perhatikan reportedCurrency, reportingScale, filingDate, calendarYear, period jika tersedia.",
    "Jangan menyamakan timestamp pemeriksaan dengan tanggal data pasar. Cantumkan waktu pasar dari marketTime dan tanggal laporan dari filingDate. Jika harga Yahoo tertunda, sebut harga referensi tertunda.",
    "Jangan menulis saran generik panjang yang menyuruh pengguna memeriksa semuanya jika data sudah ada. Baca payload dan jelaskan angka, arah perubahan antarperiode, kualitas laba, likuiditas, leverage, arus kas, valuasi, dividen, serta aksi korporasi hanya jika tersedia. Jika payload berisi struktur JSON yang tidak dikenal, jelaskan bahwa datanya diterima tetapi belum dapat diinterpretasikan dengan andal.",
    "OUTPUT WAJIB DENGAN BAGIAN BERIKUT:",
    "1. PROFIL EMITEN — nama, kode, sektor/subsektor, papan, dan kegiatan usaha berdasarkan profil resmi jika tersedia; jangan menebak sektor.",
    "2. RINGKASAN EKSEKUTIF — 3-5 poin paling penting dan status kelengkapan data.",
    "3. KONDISI SAHAM — harga, perubahan harian, return 5 sesi/1 bulan/3 bulan, rentang 6 bulan, volume dan waktu referensi jika tersedia. Jelaskan momentum tanpa mengklaim sebab yang tidak ada.",
    "4. KINERJA KEUANGAN — bandingkan maksimal 4 periode laporan; pendapatan, laba kotor/operasi/bersih, margin, pertumbuhan YoY/QoQ jika ada. Bahas apakah pertumbuhan laba sejalan dengan pendapatan.",
    "5. KESEHATAN NERACA & ARUS KAS — kas, aset, liabilitas, utang, ekuitas, current ratio, DER, arus kas operasi, capex, free cash flow bila tersedia. Soroti kualitas laba dan kemampuan membayar kewajiban.",
    "6. VALUASI & DIVIDEN — PER, PBV, EPS, ROE, ROA, dividend yield/riwayat dividen hanya jika tersedia; jangan menyebut murah/mahal tanpa pembanding sektor atau historis yang tersedia.",
    "7. KATALIS & AKSI KORPORASI — gunakan hasil aksi korporasi/dividen yang berhasil diambil; sebut jenis dan tanggal jika ada. Jangan menyebut rumor sebagai fakta.",
    "8. PELUANG — 3 poin yang ditautkan langsung ke data atau karakter bisnis yang terbukti. Jika belum ada dasar data, nyatakan belum dapat dinilai.",
    "9. RISIKO — 3-5 risiko yang relevan dan jelaskan hubungan dengan data emiten/sektor; bedakan risiko terkonfirmasi dan risiko umum sektor.",
    "10. DATA YANG BELUM TERSEDIA — daftar endpoint yang gagal/tidak berisi data, serta dampaknya terhadap tingkat keyakinan analisis.",
    "11. KESIMPULAN — gambaran kondisi saat ini, apa yang perlu dipantau pada laporan/periode berikutnya, dan batasan analisis. Bukan rekomendasi beli/jual.",
    "Gunakan tabel ringkas untuk metrik jika ada beberapa periode. Beri label FAKTA, INTERPRETASI, dan BELUM TERSEDIA. Hindari pengulangan dan hindari kalimat kosong seperti 'investor wajib melakukan analisis mendalam'.",
    "IDENTITAS: " + symbol + " | " + (company || "Nama belum tersedia dari direktori"),
    "PERTANYAAN PENGGUNA: " + question,
    "PROFIL RESMI EMITEN: " + clip(issuerProfile, 3500),
    "DATA HARGA: " + clip(quote || { status: "unavailable", error: quoteError }, 4500),
    "DATA FUNDAMENTAL, RASIO, DIVIDEN, AKSI KORPORASI, STRUKTUR MODAL: " + clip(fundamentals, 19000)
  ].join("\n\n");

  try {
    const result = await gemini(prompt, 1900, 6000);
    return res.status(200).json({
      status: "ok", symbol, company, quote, quoteError, issuerProfile, fundamentals,
      model: result.model,
      sourceNote: (quote ? "Harga ringkasan perdagangan IDX melalui Zapi; waktu data mengikuti sumber dan bukan klaim real-time resmi." : "Harga saham tidak berhasil diambil.") + (issuerProfile.status === "available" ? " Profil sektor dan kegiatan usaha diambil dari profil emiten BEI via Zapi." : " Profil sektor emiten belum berhasil diambil.") +
        (fundamentals.status === "not_configured" ? " Kredensial sumber fundamental lama belum disetel; harga referensi diambil melalui Zapi." : " Data fundamental mengikuti ketersediaan laporan dan cakupan endpoint IDXAPI."),
      answer: result.answer, updatedAt: new Date().toISOString()
    });
  } catch (error) {
    console.error("[api/ai] analysis failed", error);
    return res.status(502).json({ status: "ai_error", message: "Analisis AI gagal diproses. Periksa GEMINI_API_KEY, GEMINI_MODEL, dan batas waktu layanan." });
  }
}
