const feeds=[
  {category:"market",q:"IHSG saham Indonesia BEI indeks pasar modal"},
  {category:"corporate",q:"emiten BEI dividen rights issue buyback akuisisi merger RUPS"},
  {category:"monetary",q:"Bank Indonesia BI Rate inflasi rupiah cadangan devisa"},
  {category:"economy",q:"BPS Indonesia PDB inflasi neraca perdagangan pengangguran APBN"},
  {category:"global",q:"Federal Reserve FOMC CPI NFP DXY US Treasury gold oil Indonesia"}
];
const decode=s=>String(s||"").replace(/<!\\[CDATA\\[|\\]\\]>/g,"").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">");
const tag=(x,n)=>{const m=x.match(new RegExp("<"+n+"[^>]*>([\\s\\S]*?)</"+n+">"));return m?decode(m[1].trim()):""};
export default async function handler(req,res){
 try{
  const results=await Promise.all(feeds.map(async f=>{
   const url="https://news.google.com/rss/search?q="+encodeURIComponent(f.q+" when:7d")+"&hl=id&gl=ID&ceid=ID:id";
   const r=await fetch(url,{headers:{"user-agent":"DaffaFxMarketRadar/2.0"}});
   if(!r.ok)throw new Error("RSS upstream "+r.status);
   const xml=await r.text();
   return (xml.match(/<item>[\\s\\S]*?<\\/item>/g)||[]).map(x=>({title:tag(x,"title"),url:tag(x,"link"),published:tag(x,"pubDate"),source:tag(x,"source")||"Google News RSS",category:f.category}));
  }));
  const seen=new Set();
  const items=results.flat().filter(x=>x.title&&x.url&&!seen.has(x.url)&&seen.add(x.url)).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published)).slice(0,60);
  res.setHeader("Cache-Control","s-maxage=180, stale-while-revalidate=300");
  res.status(200).json({status:"aggregated_rss_unverified",source:"Google News RSS",items,updatedAt:new Date().toISOString(),note:"RSS berita sekunder; validasi setiap pengumuman melalui penerbit atau dokumen resmi."});
 }catch(e){
  res.setHeader("Cache-Control","no-store");
  res.status(502).json({status:"news_feed_unavailable",items:[],message:"Feed berita sementara tidak tersedia."});
 }
}