const decode = value => String(value || "")
 .replace(/<[^>]*>/g," ")
 .replace(/&nbsp;|&#160;/gi," ")
 .replace(/&amp;/gi,"&").replace(/&quot;/gi,'"')
 .replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<").replace(/&gt;/gi,">")
 .replace(/\s+/g," ").trim();
function extractRows(html){
 return [...String(html||"").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>
  [...match[1].matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)].map(cell=>decode(cell[1]))
 ).filter(row=>row.length);
}
async function bpsFetch(url,key){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
 try{
  const r=await fetch(url,{signal:controller.signal,headers:{accept:"application/json","user-agent":"DaffaFxIndonesiaMarketRadar/2.0"}});
  if(!r.ok)throw new Error("BPS API HTTP "+r.status);
  const body=await r.json();
  if(body.status&&body.status!=="OK")throw new Error("BPS API status "+body.status);
  return body;
 }finally{clearTimeout(timer)}
}
export default async function handler(req,res){
 res.setHeader("Content-Type","application/json; charset=utf-8");
 res.setHeader("Cache-Control","s-maxage=1800, stale-while-revalidate=3600");
 const key=process.env.BPS_API_KEY;
 if(!key)return res.status(503).json({status:"not_configured",message:"BPS_API_KEY belum diatur di Vercel Environment Variables."});
 try{
  const id=String(req.query?.id||"").trim(),q=String(req.query?.q||"").trim().slice(0,80);
  if(id){
   if(!/^\d{1,12}$/.test(id))return res.status(400).json({message:"ID tabel BPS tidak valid."});
   const url="https://webapi.bps.go.id/v1/view/domain/0000/model/statictable/lang/ind/id/"+encodeURIComponent(id)+"/key/"+encodeURIComponent(key);
   const body=await bpsFetch(url,key),item=body.data||{};
   const rows=extractRows(item.table||"");
   return res.status(200).json({status:"ok",source:"Badan Pusat Statistik (BPS) WebAPI",id:item.table_id||id,title:item.title||item.table||"Tabel BPS",updatedAt:item.updt_date||null,createdAt:item.cr_date||null,rows,tableAvailable:rows.length>0,note:"Periksa judul, satuan, wilayah, dan periode tabel sebelum membandingkan angka."});
  }
  if(!q)return res.status(400).json({message:"Isi kata kunci pencarian tabel BPS."});
  const url="https://webapi.bps.go.id/v1/api/list/model/statictable/domain/0000/key/"+encodeURIComponent(key)+"?keyword="+encodeURIComponent(q)+"&page=1&lang=ind";
  const body=await bpsFetch(url,key);
  const rows=Array.isArray(body.data?.[1])?body.data[1]:(Array.isArray(body.data)?body.data:[]);
  const tables=rows.map(x=>({id:String(x.table_id||""),title:String(x.title||""),subject:String(x.subj||""),updatedAt:x.updt_date||null,availableYears:Array.isArray(x.ketersediaan_tahun)?x.ketersediaan_tahun:[]})).filter(x=>x.id&&x.title);
  return res.status(200).json({status:"ok",source:"Badan Pusat Statistik (BPS) WebAPI",query:q,count:tables.length,tables,updatedAt:new Date().toISOString()});
 }catch(error){
  console.error("[api/bps]",error);
  res.setHeader("Cache-Control","no-store");
  return res.status(502).json({status:"upstream_error",message:"Pencarian data BPS gagal. Periksa API key atau coba kembali."});
 }
}