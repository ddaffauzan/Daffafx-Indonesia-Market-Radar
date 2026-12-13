const feeds=[
  {category:"market",q:"IHSG saham Indonesia BEI indeks pasar modal"},
  {category:"corporate",q:"emiten BEI dividen rights issue buyback akuisisi merger RUPS"},
  {category:"monetary",q:"Bank Indonesia BI Rate inflasi rupiah cadangan devisa"},
  {category:"economy",q:"BPS Indonesia PDB inflasi neraca perdagangan pengangguran APBN"},
  {category:"global",q:"Federal Reserve FOMC CPI NFP DXY US Treasury gold oil Indonesia"}
];
const decode=s=>String(s||"").replace(/<!\\[CDATA\\[|\\]\\]>/g,"").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">");
const tag=(x,n)=>{const m=x.match(new RegExp("<"+n+"[^>]*>([\\s\\S]*?)</"+n+">"));return m?decode(m[1].trim()):""};
async function readFeed(f){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{
  const url="https://news.google.com/rss/search?q="+encodeURIComponent(f.q+" when:7d")+"&hl=id&gl=ID&ceid=ID:id";
  const r=await fetch(url,{signal:controller.signal,headers:{"user-agent":"DaffaFxMarketRadar/2.1"}});
  if(!r.ok)throw new Error("RSS HTTP "+r.status);
  const xml=await r.text();
  return (xml.match(/<item>[\\s\\S]*?<\\/item>/g)||[]).map(x=>({title:tag(x,"title"),url:tag(x,"link"),published:tag(x,"pubDate"),source:tag(x,"source")||"Google News RSS",category:f.category}));
 }finally{clearTimeout(timer)}
}
export default async function handler(req,res){
 const settled=await Promise.allSettled(feeds.map(readFeed));
 const good=settled.filter(x=>x.status==="fulfilled").flatMap(x=>x.value);
 const seen=new Set();
 const items=good.filter(x=>x.title&&x.url&&!seen.has(x.url)&&seen.add(x.url)).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published)).slice(0,60);
 const failed=settled.filter(x=>x.status==="rejected").length;
 res.setHeader("Content-Type","application/json; charset=utf-8");
 res.setHeader("Cache-Control",items.length?"s-maxage=180, stale-while-revalidate=300":"no-store");
 res.status(items.length?200:502).json({status:items.length?(failed?"partial":"ok"):"news_feed_unavailable",source:"Google News RSS",items,feedsAvailable:feeds.length-failed,feedsTotal:feeds.length,updatedAt:new Date().toISOString(),message:items.length?"":"Feed berita sementara tidak tersedia.",note:"RSS berita sekunder; validasi pengumuman melalui penerbit atau dokumen resmi."});
}
