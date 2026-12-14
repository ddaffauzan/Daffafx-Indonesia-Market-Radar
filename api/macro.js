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
  {country:"USA",group:"Global",name:"Utang pemerintah AS",code:"GC.DOD.TOTL.GD.ZS",unit:"% PDB"},
  {country:"CHN",group:"Global",name:"Inflasi China",code:"FP.CPI.TOTL.ZG",unit:"%"},
  {country:"JPN",group:"Global",name:"Inflasi Jepang",code:"FP.CPI.TOTL.ZG",unit:"%"},
  {country:"IND",group:"Global",name:"Inflasi India",code:"FP.CPI.TOTL.ZG",unit:"%"}
];
const fmt = (v,u) => {
  if(v===null || !Number.isFinite(Number(v))) return "—";
  const n=Number(v);
  if(u==="USD") return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",notation:"compact",maximumFractionDigits:2}).format(n);
  return new Intl.NumberFormat("id-ID",{maximumFractionDigits:2}).format(n)+(u==="%"?"%":u==="% PDB"?"% PDB":"");
};
export default async function handler(req,res){
  res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("Cache-Control","s-maxage=21600, stale-while-revalidate=43200");
  const results=await Promise.all(series.map(async s=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),5000);
    try{
      const url="https://api.worldbank.org/v2/country/"+s.country+"/indicator/"+s.code+"?format=json&mrnev=1&per_page=100";
      const r=await fetch(url,{signal:controller.signal,headers:{"accept":"application/json","user-agent":"DaffaFxIndonesiaMarketRadar/1.0"}});
      if(!r.ok) throw new Error("World Bank HTTP "+r.status);
      const body=await r.json();
      const rows=Array.isArray(body)&&Array.isArray(body[1])?body[1]:[];
      const latest=rows.find(x=>x.value!==null&&x.value!==undefined&&Number.isFinite(Number(x.value)));
      return {...s,value:latest?.value??null,period:latest?.date??null,display:fmt(latest?.value??null,s.unit),source:"World Bank Open Data",sourceUrl:"https://data.worldbank.org/indicator/"+s.code+"?locations="+s.country,status:latest?"available":"no_observation"};
    }catch(e){
      return {...s,value:null,period:null,display:"—",source:"World Bank Open Data",sourceUrl:"https://data.worldbank.org/indicator/"+s.code+"?locations="+s.country,status:e.name==="AbortError"?"timeout":"temporarily_unavailable"};
    }finally{clearTimeout(timeout)}
  }));
  const available=results.filter(x=>x.status==="available").length;
  res.status(200).json({status:available?"partial_or_ok":"upstream_unavailable",provider:"World Bank Open Data API",updatedAt:new Date().toISOString(),frequency:"Tahunan; bukan data intraday",available,total:results.length,data:results,note:"Nilai menampilkan observasi non-kosong terbaru yang tersedia dari World Bank. Untuk inflasi bulanan, kemiskinan resmi terbaru, BI-Rate, pengangguran per rilis BPS, dan statistik nasional rinci, aktifkan BPS_API_KEY serta verifikasi seri BI/BPS."});
}
