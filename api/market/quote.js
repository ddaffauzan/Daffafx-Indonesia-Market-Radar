async function quote(symbol){
 const ticker=symbol.startsWith("^")?symbol:(symbol.endsWith(".JK")?symbol:symbol+".JK");
 const c=new AbortController(),t=setTimeout(()=>c.abort(),5000);
 try{
  const r=await fetch("https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(ticker)+"?range=5d&interval=1d",{signal:c.signal,headers:{"user-agent":"Mozilla/5.0 DaffaFxMarketRadar/2.0"}});
  if(!r.ok)throw Error("Yahoo Finance HTTP "+r.status);
  const j=await r.json(),x=j?.chart?.result?.[0];if(!x)throw Error(j?.chart?.error?.description||"Quote tidak tersedia");
  const m=x.meta||{},raw=x.indicators?.quote?.[0]||{},cl=(raw.close||[]).filter(Number.isFinite),price=m.regularMarketPrice??cl.at(-1)??null,prev=m.chartPreviousClose??cl.at(-2)??null,vol=(raw.volume||[]).filter(Number.isFinite).at(-1)??null;
  return {status:"ok",symbol:m.symbol||ticker,price,previousClose:prev,changePct:price!=null&&prev?(price-prev)/prev*100:null,open:m.regularMarketOpen??null,dayHigh:m.regularMarketDayHigh??null,dayLow:m.regularMarketDayLow??null,volume:vol,currency:m.currency||"IDR",marketTime:m.regularMarketTime?new Date(m.regularMarketTime*1000).toISOString():null,source:"Yahoo Finance",sourceUrl:"https://finance.yahoo.com/quote/"+ticker};
 }finally{clearTimeout(t)}
}
export default async function handler(req,res){
 res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","s-maxage=60, stale-while-revalidate=120");
 const symbols=String(req.query?.symbol||"^JKSE").toUpperCase().split(",").slice(0,10).filter(s=>/^\^?[A-Z0-9.]{1,12}$/.test(s));
 if(!symbols.length)return res.status(400).json({status:"error",message:"Kode simbol tidak valid."});
 const data=await Promise.all(symbols.map(async s=>{try{return await quote(s)}catch(e){return {status:"unavailable",symbol:s,message:String(e.message||e)}}}));
 res.status(200).json({status:data.some(x=>x.status==="ok")?"partial_or_ok":"unavailable",source:"Yahoo Finance chart",updatedAt:new Date().toISOString(),data,note:"Harga dapat tertunda; bukan feed real-time resmi BEI."});
}