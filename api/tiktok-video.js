const CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_CACHE_SIZE = 200;
const videoCache = new Map();

function isValidTiktokUrl(raw) {
  try {
    const parsed = new URL(String(raw || "").trim());
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === "https:" || parsed.protocol === "http:"
    ) && (host === "tiktok.com" || host.endsWith(".tiktok.com"));
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const rawUrl = String(
    (req.method === "POST" ? req.body?.url : req.query?.url) || ""
  ).trim();
  if (!rawUrl || !isValidTiktokUrl(rawUrl)) {
    return res.status(400).json({ ok: false, error: "URL TikTok tidak valid." });
  }

  const now = Date.now();
  const cached = videoCache.get(rawUrl);
  if (cached && now - cached.savedAt < CACHE_TTL_MS) {
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({ ...cached.payload, cached: true });
  }

  const apiKey = String(
    process.env.RAPIDAPI_KEY || process.env.TIKTOK_RAPIDAPI_KEY || ""
  ).trim();
  const apiHost = String(
    process.env.RAPIDAPI_TIKTOK_HOST || "tiktok-scraper7.p.rapidapi.com"
  ).trim();

  if (!apiKey) {
    return res.status(500).json({
      ok: false,
      error: "RAPIDAPI_KEY belum dikonfigurasi di Environment Variables Vercel.",
    });
  }

  try {
    const endpoint = `https://${apiHost}/?url=${encodeURIComponent(rawUrl)}&hd=1`;
    const apiRes = await fetch(endpoint, {
      method: "GET",
      headers: {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": apiHost,
      },
    });
    const json = await apiRes.json().catch(() => ({}));
    if (!apiRes.ok || json?.code === -1) {
      return res.status(apiRes.ok ? 400 : apiRes.status).json({
        ok: false,
        error: json?.msg || json?.message || "Gagal mengambil video referensi TikTok.",
      });
    }

    const data = json?.data || {};
    const playUrl = String(data?.hdplay || data?.play || data?.wmplay || "").trim();
    if (!playUrl) {
      return res.status(404).json({
        ok: false,
        error: "URL video MP4 TikTok tidak ditemukan.",
      });
    }

    const payload = {
      ok: true,
      playUrl,
      cover: String(data?.cover || data?.origin_cover || "").trim(),
      title: String(data?.title || "").trim(),
      duration: Number(data?.duration || 0) || 0,
      fetchedAtMs: now,
    };

    if (videoCache.size >= MAX_CACHE_SIZE) {
      const oldestKey = videoCache.keys().next().value;
      if (oldestKey) videoCache.delete(oldestKey);
    }
    videoCache.set(rawUrl, { savedAt: now, payload });

    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(payload);
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err?.message || "Gagal menghubungi layanan TikTok API.",
    });
  }
}
