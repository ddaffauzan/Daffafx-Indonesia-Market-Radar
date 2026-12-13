const feeds = [
  { category: "market", q: "IHSG saham Indonesia BEI indeks pasar modal" },
  { category: "corporate", q: "emiten BEI dividen rights issue buyback akuisisi merger RUPS" },
  { category: "monetary", q: "Bank Indonesia BI Rate inflasi rupiah cadangan devisa" },
  { category: "economy", q: "BPS Indonesia PDB inflasi neraca perdagangan pengangguran APBN" },
  { category: "global", q: "Federal Reserve FOMC CPI NFP DXY US Treasury gold oil Indonesia" }
];

const decode = value => String(value || "")
  .replace(/<!\[CDATA\[|\]\]>/g, "")
  .replace(/&amp;/g, "&")
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">");

function tag(xml, name) {
  const match = xml.match(new RegExp("<" + name + "[^>]*>([\\s\\S]*?)</" + name + ">"));
  return match ? decode(match[1].trim()) : "";
}

async function readBpsPressReleases(keyword) {
  const key = process.env.BPS_API_KEY;
  if (!key) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = "https://webapi.bps.go.id/v1/api/list/model/pressrelease/domain/0000/key/" +
      encodeURIComponent(key) + "?keyword=" + encodeURIComponent(keyword) + "&page=1&lang=ind";
    const response = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("BPS API HTTP " + response.status);
    const body = await response.json();
    const rows = Array.isArray(body.data?.[1]) ? body.data[1] : (Array.isArray(body.data) ? body.data : []);
    return rows.map(row => ({
      title: String(row.title || "").trim(),
      url: String(row.pdf || row.url || "").trim(),
      published: row.rl_date || row.updt_date || "",
      source: "Badan Pusat Statistik (BPS)",
      category: "economy"
    })).filter(item => item.title && item.url);
  } finally { clearTimeout(timer); }
}
async function readFeed(feed) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = "https://news.google.com/rss/search?q=" +
      encodeURIComponent(feed.q + " when:7d") + "&hl=id&gl=ID&ceid=ID:id";
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "DaffaFxMarketRadar/2.2" }
    });
    if (!response.ok) throw new Error("Google News RSS HTTP " + response.status);
    const xml = await response.text();
    return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).map(item => ({
      title: tag(item, "title"),
      url: tag(item, "link"),
      published: tag(item, "pubDate"),
      source: tag(item, "source") || "Google News RSS",
      category: feed.category
    }));
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const jobs = [...feeds.map(readFeed), ...["inflasi","kemiskinan","pertumbuhan ekonomi","ketenagakerjaan"].map(readBpsPressReleases)];
  const settled = await Promise.allSettled(jobs);
  const good = settled.filter(result => result.status === "fulfilled").flatMap(result => result.value);
  const seen = new Set();
  const items = good
    .filter(item => item.title && item.url && !seen.has(item.url) && seen.add(item.url))
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
    .slice(0, 60);
  const failed = settled.slice(0, feeds.length).filter(result => result.status === "rejected").length;
  const bpsReleaseCount = settled.slice(feeds.length).filter(result => result.status === "fulfilled").flatMap(result => result.value).length;

  if (failed) {
    settled.forEach((result, index) => {
      if (result.status === "rejected") console.error("[api/news] feed failed:", index < feeds.length ? feeds[index].category : "BPS press releases", result.reason);
    });
  }

  res.setHeader("Cache-Control", items.length ? "s-maxage=180, stale-while-revalidate=300" : "no-store");
  res.status(items.length ? 200 : 502).json({
    status: items.length ? (failed ? "partial" : "ok") : "news_feed_unavailable",
    source: "Google News RSS",
    items,
    feedsAvailable: feeds.length - failed,
    feedsTotal: feeds.length,
    bpsReleaseCount,
    updatedAt: new Date().toISOString(),
    message: items.length ? "" : "Feed berita sementara tidak tersedia.",
    note: "RSS berita sekunder; validasi pengumuman melalui penerbit atau dokumen resmi."
  });
}
