const sectors = [
 ["IDXENERGY","Energy"],["IDXBASIC","Basic Materials"],["IDXINDUST","Industrials"],
 ["IDXNONCYC","Consumer Non-Cyclicals"],["IDXCYCLIC","Consumer Cyclicals"],
 ["IDXHEALTH","Healthcare"],["IDXFINANCE","Financials"],["IDXPROPERT","Properties & Real Estate"],
 ["IDXTECHNO","Technology"],["IDXINFRA","Infrastructures"],["IDXTRANS","Transportation & Logistics"]
];
export default async function handler(req,res){
 res.setHeader("Content-Type","application/json; charset=utf-8");
 res.setHeader("Cache-Control","s-maxage=60, stale-while-revalidate=180");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
 try{
  const response=await fetch("https://scanner.tradingview.com/indonesia/scan",{
   method:"POST",signal:controller.signal,
   headers:{"content-type":"application/json","accept":"application/json","origin":"https://www.tradingview.com","referer":"https://www.tradingview.com/"},
   body:JSON.stringify({symbols:{tickers:sectors.map(x=>"IDX:"+x[0]),query:{types:[]}},columns:["name","close","change","change_abs","volume"]})
  });
  if(!response.ok)throw new Error("TradingView scanner HTTP "+response.status);
  const payload=await response.json(),lookup=new Map((payload.data||[]).map(row=>[String(row.s||"").replace(/^IDX:/,""),row.d||[]]));
  const numeric=value=>value===null||value===undefined||value===""?null:(Number.isFinite(Number(value))?Number(value):null);
  const data=sectors.map(([code,name])=>{
   const row=lookup.get(code)||[];
   const price=numeric(row[1]);
   const changePct=numeric(row[2]);
   const changeAbs=numeric(row[3]);
   const volume=numeric(row[4]);
   return {code,name,price,changePct,changeAbs,volume,available:price!==null,source:"TradingView IDX market scanner",sourceUrl:"https://www.tradingview.com/symbols/IDX-"+code+"/"};
  });
  const available=data.filter(x=>x.available).length;
  res.status(available?200:502).json({status:available===data.length?"ok":available?"partial":"unavailable",provider:"TradingView",updatedAt:new Date().toISOString(),count:available,total:data.length,data,note:"Data indeks sektoral IDX-IC; waktu dan keterlambatan mengikuti cakupan data TradingView."});
 }catch(error){
  console.error("[api/market/sectors]",error);
  res.setHeader("Cache-Control","no-store");
  res.status(502).json({status:"unavailable",provider:"TradingView",message:"Data indeks sektoral belum dapat diambil dari penyedia.",data:[]});
 }finally{clearTimeout(timer)}
}