const CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_CACHE_SIZE = 200;
const videoCache = new Map();

function isValidTiktokUrl(raw) {
  try {
    const parsed = new URL(String(raw || "").trim());
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      (host === "tiktok.com" || host.endsWith(".tiktok.com"))
    );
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
  const isDownload = String(req.query?.download || "") === "1";
  if (!rawUrl || !isValidTiktokUrl(rawUrl)) {
    return res.status(400).json({ ok: false, error: "URL TikTok tidak valid." });
  }

  const sendAsDownload = async (targetPlayUrl, videoId) => {
    const vidRes = await fetch(targetPlayUrl, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Referer: "https://www.tiktok.com/",
      },
    });
    if (!vidRes.ok) {
      return res.status(vidRes.status).json({
        ok: false,
        error: "Gagal mengunduh stream video TikTok.",
      });
    }
    const safeId = String(videoId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "");
    const arrBuf = await vidRes.arrayBuffer();
    res.setHeader("Content-Type", vidRes.headers.get("content-type") || "video/mp4");
    res.setHeader("Content-Disposition", `attachment; filename="referensi-tiktok-${safeId}.mp4"`);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(Buffer.from(arrBuf));
  };

  const now = Date.now();
  const cached = videoCache.get(rawUrl);
  if (cached && now - cached.savedAt < CACHE_TTL_MS) {
    if (isDownload && cached.payload?.playUrl) {
      return await sendAsDownload(cached.payload.playUrl, cached.payload.videoId);
    }
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({ ...cached.payload, cached: true });
  }

  try {
    // Use free public TikWM endpoint so RapidAPI quota (300/month) stays 100% for account monitoring
    const endpoint = `https://www.tikwm.com/api/?url=${encodeURIComponent(rawUrl)}`;
    const apiRes = await fetch(endpoint, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    const json = await apiRes.json().catch(() => ({}));
    if (!apiRes.ok || json?.code !== 0) {
      return res.status(apiRes.ok ? 400 : apiRes.status).json({
        ok: false,
        error: json?.msg || json?.message || "Gagal mengambil video referensi TikTok.",
      });
    }

    const data = json?.data || {};
    // Prefer standard H.264 `play` stream, then `wmplay`, avoiding HEVC `hdplay`
    // which can fail in non-HEVC supported browsers/WebViews. Only fallback to `hdplay`
    // as a last resort if standard play streams are absent.
    const playUrl = String(data?.play || data?.wmplay || data?.hdplay || "").trim();
    const videoId = String(data?.id || data?.video_id || data?.aweme_id || "").trim();
    if (!playUrl && !videoId) {
      return res.status(404).json({
        ok: false,
        error: "URL video MP4 TikTok tidak ditemukan.",
      });
    }

    const payload = {
      ok: true,
      playUrl,
      videoId,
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

    if (isDownload && playUrl) {
      return await sendAsDownload(playUrl, videoId);
    }

    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(payload);
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err?.message || "Gagal menghubungi layanan TikWM API.",
    });
  }
}
