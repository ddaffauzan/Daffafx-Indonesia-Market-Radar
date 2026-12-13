async function getFundamentals(symbol){
 const key=process.env.IDXAPI_API_KEY;
 if(!key)return {status:"not_configured",message:"IDXAPI_API_KEY belum diatur; data fundamental tidak diambil."};
 const endpoints=["ratios","key-metrics","financial-growth","income-statement","balance-sheet-statement","cash-flow-statement"];
 const results=await Promise.all(endpoints.map(async endpoint=>{
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2500);
  try{
   const url="https://api.idxapi.io/v1/"+endpoint+"?symbol="+encodeURIComponent(symbol)+"&period=quarter&limit=4";
   const response=await fetch(url,{signal:controller.signal,headers:{accept:"application/json",authorization:"Bearer "+key}});
   if(!response.ok)throw new Error("HTTP "+response.status);
   const data=await response.json();
   return {endpoint,status:"available",data};
  }catch(error){return {endpoint,status:"unavailable",message:String(error.message||error)}}
  finally{clearTimeout(timer)}
 }));
 return {status:results.some(x=>x.status==="available")?"partial_or_ok":"unavailable",source:"IDXAPI financial filings and analytics",results};
}
async function getQuote(symbol) {
 const ticker=symbol.endsWith(".JK")?symbol:symbol+".JK";
 const c=new AbortController(),t=setTimeout(()=>c.abort(),2500);
 try {
  const r=await fetch("https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(ticker)+"?range=1mo&interval=1d",{signal:c.signal,headers:{"user-agent":"Mozilla/5.0 DaffaFxMarketRadar/2.0"}});
  if(!r.ok)throw Error("Yahoo Finance HTTP "+r.status);
  const j=await r.json(),x=j?.chart?.result?.[0];if(!x)throw Error(j?.chart?.error?.description||"Quote tidak tersedia");
  const m=x.meta||{},cl=(x.indicators?.quote?.[0]?.close||[]).filter(Number.isFinite),price=m.regularMarketPrice??cl.at(-1)??null,prev=m.chartPreviousClose??cl.at(-2)??null;
  return {symbol:m.symbol||ticker,price,previousClose:prev,changePct:price!=null&&prev?(price-prev)/prev*100:null,currency:m.currency||"IDR",marketTime:m.regularMarketTime?new Date(m.regularMarketTime*1000).toISOString():null,source:"Yahoo Finance",sourceUrl:"https://finance.yahoo.com/quote/"+ticker};
 } finally {clearTimeout(t)}
}
export default async function handler(req,res){
 res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","no-store");
 if(req.method!=="POST")return res.status(405).json({message:"Gunakan POST."});
 const key=process.env.GEMINI_API_KEY;
 if(!key)return res.status(503).json({status:"ai_not_configured",message:"AI belum aktif. Tambahkan GEMINI_API_KEY di Vercel Environment Variables."});
 const b=typeof req.body==="string"?JSON.parse(req.body||"{}"):(req.body||{});
 if(b.mode==="discover"){
  const query=String(b.question||"").slice(0,1200);
  const companies=(Array.isArray(b.companies)?b.companies:[]).slice(0,1200).map(x=>({ticker:String(x.ticker||"").slice(0,10),name:String(x.name||"").slice(0,140),sector:String(x.sector||"").slice(0,80)})).filter(x=>x.ticker&&x.name);
  if(!query.trim())return res.status(400).json({message:"Tulis kriteria emiten yang ingin dicari."});
  if(!companies.length)return res.status(409).json({message:"Direktori emiten belum tersedia. Muat direktori terlebih dahulu."});
  const model=process.env.GEMINI_MODEL||"gemini-3.5-flash-lite";
  const discoveryPrompt="Anda asisten pencarian emiten BEI. Pilih emiten yang paling relevan HANYA dari daftar kode/nama/sektor berikut. Jangan mengarang rasio, harga, kinerja, atau fundamental. Jika kriteria tidak dapat dinilai dari metadata, katakan keterbatasannya. Beri shortlist maksimal 10 emiten dengan kode, nama, alasan kecocokan berdasarkan nama/sektor saja, dan data lanjutan yang perlu diverifikasi. Pertanyaan: "+query+"\nDaftar kandidat: "+JSON.stringify(companies);
  try{
   const c=new AbortController(),t=setTimeout(()=>c.abort(),7000);let r,j;
   try{r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(key),{method:"POST",signal:c.signal,headers:{"content-type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts:[{text:discoveryPrompt}]}],generationConfig:{temperature:0.2,maxOutputTokens:1000}})});j=await r.json()}finally{clearTimeout(t)}
   if(!r.ok){console.error("[api/ai] Gemini discovery",r.status,j?.error?.message);return res.status(502).json({message:"AI pencarian emiten gagal merespons. Periksa konfigurasi Gemini."})}
   const answer=j?.candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("\n").trim();
   if(!answer)throw Error("Respons AI kosong");
   return res.status(200).json({status:"ok",mode:"discover",model,answer,candidates:companies.length,updatedAt:new Date().toISOString(),note:"Pencarian berdasarkan metadata direktori, bukan rekomendasi atau penilaian fundamental."});
  }catch(e){console.error("[api/ai] discovery failed",e);return res.status(502).json({message:"Pencarian AI gagal diproses."})}
 }
 const symbol=String(b.symbol||"").toUpperCase().replace(/[^A-Z0-9.]/g,"").slice(0,12);
 const company=String(b.company||"").slice(0,200),question=String(b.question||"Jelaskan prospek dan risiko emiten ini.").slice(0,1500);
 if(!/^[A-Z0-9]{2,8}(\.JK)?$/.test(symbol))return res.status(400).json({message:"Kode emiten tidak valid."});
 const [quoteState,fundamentals]=await Promise.all([
  getQuote(symbol).then(value=>({quote:value,quoteError:null})).catch(error=>({quote:null,quoteError:String(error.message||error)})),
  getFundamentals(symbol)
 ]);
 const {quote,quoteError}=quoteState;
 const model=process.env.GEMINI_MODEL||"gemini-3.5-flash-lite";
 const prompt=[
 "Anda analis riset pasar modal Indonesia untuk DaffaFx Indonesia Market Radar. Jawab Bahasa Indonesia, jelas, netral, berbasis data.",
 "Jangan mengarang harga, rasio, laporan keuangan, aksi korporasi, berita atau katalis. Pisahkan FAKTA DATA, INTERPRETASI, RISIKO, dan DATA BELUM TERSEDIA.",
 "Jika data harga tidak tersedia, jangan membuat tren teknikal atau target harga. Jangan menjanjikan profit. Ini analisis edukasi, bukan rekomendasi personal.",
 "Kode: "+symbol,"Nama dari direktori: "+(company||"tidak diketahui"),
 "Harga referensi yang berhasil diambil: "+JSON.stringify(quote),"Kesalahan harga: "+(quoteError||"tidak ada"),"Data fundamental resmi yang berhasil diambil: "+JSON.stringify(fundamentals),
 "Pertanyaan: "+question,
 "Susun ringkasan emiten, kondisi data dan waktu, interpretasi yang benar-benar didukung, faktor fundamental yang masih perlu diperiksa (laporan keuangan, valuasi, utang, arus kas, sektor, aksi korporasi), risiko, dan kesimpulan."
 ].join("\n");
 try{
  const c=new AbortController(),t=setTimeout(()=>c.abort(),18000);let r,j;
  try{r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(key),{method:"POST",signal:c.signal,headers:{"content-type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{temperature:0.2,maxOutputTokens:1200}})});j=await r.json()}finally{clearTimeout(t)}
  if(!r.ok){console.error("[api/ai] Gemini",r.status,j?.error?.message);return res.status(502).json({status:"ai_provider_error",message:"Gemini gagal merespons. Periksa GEMINI_API_KEY dan GEMINI_MODEL di Vercel."})}
  const answer=j?.candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("\n").trim();if(!answer)throw Error("Respons AI kosong");
  return res.status(200).json({status:"ok",symbol,company,quote,quoteError,fundamentals,model,sourceNote:(quote?"Harga referensi Yahoo Finance; dapat tertunda dan bukan feed resmi BEI.":"Harga belum tersedia; AI tidak membuat angka.")+(fundamentals.status==="not_configured"?" IDXAPI fundamental belum dikonfigurasi.":" Data fundamental dari IDXAPI sesuai ketersediaan laporan."),answer,updatedAt:new Date().toISOString()});
 }catch(e){console.error("[api/ai]",e);return res.status(502).json({status:"ai_error",message:"Analisis AI gagal diproses. Coba kembali."})}
}
