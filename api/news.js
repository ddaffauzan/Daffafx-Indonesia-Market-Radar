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
  const settled = await Promise.allSettled(feeds.map(readFeed));
  const good = settled.filter(result => result.status === "fulfilled").flatMap(result => result.value);
  const seen = new Set();
  const items = good
    .filter(item => item.title && item.url && !seen.has(item.url) && seen.add(item.url))
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
    .slice(0, 60);
  const failed = settled.filter(result => result.status === "rejected").length;

  if (failed) {
    settled.forEach((result, index) => {
      if (result.status === "rejected") console.error("[api/news] feed failed:", feeds[index].category, result.reason);
    });
  }

  res.setHeader("Cache-Control", items.length ? "s-maxage=180, stale-while-revalidate=300" : "no-store");
  res.status(items.length ? 200 : 502).json({
    status: items.length ? (failed ? "partial" : "ok") : "news_feed_unavailable",
    source: "Google News RSS",
    items,
    feedsAvailable: feeds.length - failed,
    feedsTotal: feeds.length,
    updatedAt: new Date().toISOString(),
    message: items.length ? "" : "Feed berita sementara tidak tersedia.",
    note: "RSS berita sekunder; validasi pengumuman melalui penerbit atau dokumen resmi."
  });
}
