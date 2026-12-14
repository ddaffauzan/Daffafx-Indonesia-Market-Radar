const series = [
  {country:"IDN",group:"Indonesia",name:"Pertumbuhan PDB",code:"NY.GDP.MKTP.KD.ZG",unit:"%"},
  {country:"IDN",group:"Indonesia",name:"Inflasi tahunan",code:"FP.CPI.TOTL.ZG",unit:"%"},
  {country:"IDN",group:"Indonesia",name:"Pengangguran",code:"SL.UEM.TOTL.ZS",unit:"%"},
  {country:"IDN",group:"Indonesia",name:"Kemiskinan (garis kemiskinan nasional)",code:"SI.POV.NAHC",unit:"%"},
  {country:"IDN",group:"Indonesia",name:"Kemiskinan (US$ 3,00/hari PPP)",code:"SI.POV.UMIC",unit:"%"},
  {country:"IDN",group:"Indonesia",name:"PDB per kapita",code:"NY.GDP.PCAP.CD",unit:"USD"},
  {country:"IDN",group:"Indonesia",name:"Cadangan devisa",code:"FI.RES.TOTL.CD",unit:"USD"},
  {country:"IDN",group:"Indonesia",name:"FDI bersih",code:"BX.KLT.DINV.WD.GD.ZS",unit:"% PDB"},
  {country:"IDN",group:"Indonesia",name:"Neraca perdagangan barang & jasa",code:"NE.RSB.GNFS.ZS",unit:"% PDB"},
  {country:"IDN",group:"Indonesia",name:"Populasi",code:"SP.POP.TOTL",unit:"orang"},
  {country:"IDN",group:"Indonesia",name:"Neraca transaksi berjalan",code:"BN.CAB.XOKA.GD.ZS",unit:"% PDB"},
  {country:"IDN",group:"Indonesia",name:"Utang pemerintah",code:"GC.DOD.TOTL.GD.ZS",unit:"% PDB"},
  {country:"IDN",group:"Indonesia",name:"Ekspor barang & jasa",code:"NE.EXP.GNFS.ZS",unit:"% PDB"},
  {country:"IDN",group:"Indonesia",name:"Impor barang & jasa",code:"NE.IMP.GNFS.ZS",unit:"% PDB"},
  {country:"IDN",group:"Indonesia",name:"Pembentukan modal tetap bruto",code:"NE.GDI.FTOT.ZS",unit:"% PDB"},
  {country:"IDN",group:"Indonesia",name:"Kredit domestik sektor swasta",code:"FS.AST.PRVT.GD.ZS",unit:"% PDB"},
  {country:"USA",group:"Global",name:"Pertumbuhan PDB AS",code:"NY.GDP.MKTP.KD.ZG",unit:"%"},
  {country:"USA",group:"Global",name:"Inflasi AS",code:"FP.CPI.TOTL.ZG",unit:"%"},
  {country:"USA",group:"Global",name:"Pengangguran AS",code:"SL.UEM.TOTL.ZS",unit:"%"},
  {country:"USA",group:"Global",name:"Utang pemerintah AS",code:"GC.DOD.TOTL.GD.ZS",unit:"% PDB"},
  {country:"CHN",group:"Global",name:"Pertumbuhan PDB China",code:"NY.GDP.MKTP.KD.ZG",unit:"%"},
  {country:"JPN",group:"Global",name:"Pertumbuhan PDB Jepang",code:"NY.GDP.MKTP.KD.ZG",unit:"%"},
  {country:"IND",group:"Global",name:"Pertumbuhan PDB India",code:"NY.GDP.MKTP.KD.ZG",unit:"%"},
  {country:"DEU",group:"Global",name:"Pertumbuhan PDB Jerman",code:"NY.GDP.MKTP.KD.ZG",unit:"%"},
  {country:"CHN",group:"Global",name:"Inflasi China",code:"FP.CPI.TOTL.ZG",unit:"%"},
  {country:"JPN",group:"Global",name:"Inflasi Jepang",code:"FP.CPI.TOTL.ZG",unit:"%"},
  {country:"IND",group:"Global",name:"Inflasi India",code:"FP.CPI.TOTL.ZG",unit:"%"}
];

const fmt = (value, unit) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  if (unit === "USD") return new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", notation:"compact", maximumFractionDigits:2}).format(n);
  if (unit === "orang") return new Intl.NumberFormat("id-ID", {notation:"compact", maximumFractionDigits:2}).format(n);
  return new Intl.NumberFormat("id-ID", {maximumFractionDigits:2}).format(n) + (unit === "%" ? "%" : unit === "% PDB" ? "% PDB" : "");
};

async function fetchCountry(country, codes) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const path = codes.map(encodeURIComponent).join(";");
    const url = "https://api.worldbank.org/v2/country/" + country + "/indicator/" + path + "?format=json&source=2&mrnev=1&per_page=1000";
    const response = await fetch(url, {signal:controller.signal, headers:{accept:"application/json", "user-agent":"DaffaFxIndonesiaMarketRadar/3.0"}});
    if (!response.ok) throw new Error("World Bank HTTP " + response.status);
    const body = await response.json();
    if (!Array.isArray(body) || !Array.isArray(body[1])) throw new Error("World Bank mengembalikan format data yang tidak dikenal");
    const latest = new Map();
    for (const row of body[1]) {
      const code = row?.indicator?.id;
      if (code && row.value !== null && row.value !== undefined && Number.isFinite(Number(row.value)) && !latest.has(code)) {
        latest.set(code, {value:Number(row.value), period:String(row.date || "")});
      }
    }
    return {latest, error:null};
  } catch (error) {
    return {latest:new Map(), error:error.name === "AbortError" ? "timeout" : String(error.message || error)};
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=21600, stale-while-revalidate=43200");

  const groups = new Map();
  for (const item of series) {
    if (!groups.has(item.country)) groups.set(item.country, new Set());
    groups.get(item.country).add(item.code);
  }
  const countryResults = new Map(await Promise.all([...groups.entries()].map(async ([country, codes]) => [
    country, await fetchCountry(country, [...codes])
  ])));

  const data = series.map(item => {
    const result = countryResults.get(item.country);
    const observation = result?.latest.get(item.code);
    const available = Boolean(observation);
    const error = result?.error || "";
    return {
      ...item,
      value: observation?.value ?? null,
      period: observation?.period ?? null,
      display: fmt(observation?.value ?? null, item.unit),
      source: "World Bank Open Data",
      sourceUrl: "https://data.worldbank.org/indicator/" + item.code + "?locations=" + item.country,
      status: available ? "available" : error === "timeout" ? "timeout" : error ? "temporarily_unavailable" : "no_observation",
      error: available ? null : error || null
    };
  });

  const available = data.filter(item => item.status === "available").length;
  const failedCountries = [...countryResults.entries()].filter(([, result]) => result.error).map(([country, result]) => ({country, error:result.error}));
  return res.status(200).json({
    status: available ? (available === data.length ? "ok" : "partial_or_ok") : "upstream_unavailable",
    provider: "World Bank Open Data API",
    updatedAt: new Date().toISOString(),
    frequency: "Tahunan; bukan data intraday",
    available,
    total: data.length,
    countriesChecked: countryResults.size,
    failedCountries,
    data,
    note: "Mengambil observasi non-kosong terbaru per indikator. Data World Bank bersifat historis/tahunan; untuk inflasi bulanan, BI-Rate, rilis kemiskinan/pengangguran terbaru dan tabel rinci BPS, aktifkan BPS_API_KEY dan konektor BI resmi."
  });
}
