export default async function handler(req,res){
 res.setHeader("Content-Type","application/json; charset=utf-8");
 res.setHeader("Cache-Control","s-maxage=90, stale-while-revalidate=180");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
 try{
  const response=await fetch("https://scanner.tradingview.com/indonesia/scan",{
   method:"POST",signal:controller.signal,
   headers:{"content-type":"application/json","accept":"application/json","origin":"https://www.tradingview.com","referer":"https://www.tradingview.com/"},
   body:JSON.stringify({
    filter:[{left:"exchange","operation":"equal","right":"IDX"}],
    options:{lang:"en"},
    symbols:{query:{types:["stock"]},tickers:[]},
    columns:["name","close","change","volume"],
    range:[0,1000]
   })
  });
  if(!response.ok)throw new Error("TradingView scanner HTTP "+response.status);
  const payload=await response.json(),rows=(payload.data||[]).map(x=>({symbol:x.s,rawChange:x.d?.[2],change:Number(x.d?.[2])})).filter(x=>x.rawChange!==null&&x.rawChange!==undefined&&Number.isFinite(x.change));
  const advances=rows.filter(x=>x.change>0).length,declines=rows.filter(x=>x.change<0).length,unchanged=rows.filter(x=>x.change===0).length,total=rows.length;
  if(!total)throw new Error("No IDX stocks returned by scanner");
  return res.status(200).json({status:"ok",source:"TradingView market scanner",updatedAt:new Date().toISOString(),total,advances,declines,unchanged,advancePct:advances/total*100,declinePct:declines/total*100,note:"Breadth dihitung dari saham IDX yang tersedia pada scanner; cakupan dapat berbeda dari seluruh efek tercatat."});
 }catch(error){
  console.error("[api/market/breadth]",error);res.setHeader("Cache-Control","no-store");
  return res.status(502).json({status:"unavailable",message:"Market breadth belum dapat diambil dari penyedia.",total:0,advances:null,declines:null,unchanged:null});
 }finally{clearTimeout(timer)}
}