function toNum(val) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function normalizeHandle(raw) {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9._]/g, "");
}

function normalizeTikwmProfile(infoPayload, username) {
  const root = infoPayload?.data || infoPayload || {};
  const user = root?.user || root?.author || {};
  const stats = root?.stats || root?.statsV2 || {};
  const handle = normalizeHandle(user?.uniqueId || user?.unique_id || username);

  return {
    username: handle,
    nickname: String(user?.nickname || handle || "").trim(),
    avatar: String(
      user?.avatarLarger || user?.avatarMedium || user?.avatarThumb || user?.avatar || ""
    ).trim(),
    bio: String(user?.signature || "").trim(),
    verified: Boolean(user?.verified),
    followers: toNum(stats?.followerCount ?? stats?.follower_count ?? user?.followerCount),
    following: toNum(stats?.followingCount ?? stats?.following_count ?? user?.followingCount),
    likes: toNum(stats?.heartCount ?? stats?.heart ?? stats?.diggCount ?? user?.totalFavorited),
    videoCount: toNum(stats?.videoCount ?? stats?.video_count),
  };
}

function detectTikwmYellowBasket(v = {}) {
  if (!v || typeof v !== "object") return false;
  if (v.is_commerce === true || v.has_yellow_basket === true) return true;
  if (Array.isArray(v.product_ids) && v.product_ids.length > 0) return true;
  if (Array.isArray(v.products) && v.products.length > 0) return true;
  if (
    v.commerce_info &&
    (v.commerce_info.item_id || v.commerce_info.product_id || v.commerce_info.adv_promotable)
  ) {
    return true;
  }

  const checkAnchorStr = (rawStr) => {
    const s = String(rawStr || "").toLowerCase();
    if (!s) return false;
    return (
      s.includes('"is_ec_video":1') ||
      s.includes('"is_ec_video": 1') ||
      s.includes("ec_anchor_info") ||
      s.includes("video_cart_tag") ||
      s.includes("orange_shopping_cart_icon") ||
      s.includes("product") ||
      s.includes("shop") ||
      s.includes("seller") ||
      s.includes("goods")
    );
  };

  if (typeof v.anchors_extras === "string" && checkAnchorStr(v.anchors_extras)) {
    return true;
  }

  const anchorsRaw = v.anchors || v.anchor_info;
  if (Array.isArray(anchorsRaw) && anchorsRaw.length > 0) {
    return anchorsRaw.some((a) => {
      const t = Number(a?.type);
      const kw = String(a?.keyword || a?.title || a?.extra || "").toLowerCase();
      return t === 35 || t === 33 || kw.includes("shop") || kw.includes("product") || kw.includes("keranjang");
    });
  }
  if (typeof anchorsRaw === "string" && checkAnchorStr(anchorsRaw)) {
    return true;
  }
  return false;
}

function normalizeTikwmVideos(postsPayload, username) {
  const root = postsPayload?.data || postsPayload || {};
  const rawVideos = Array.isArray(root?.videos)
    ? root.videos
    : Array.isArray(root?.itemList)
    ? root.itemList
    : Array.isArray(root)
    ? root
    : [];

  return rawVideos.slice(0, 24).map((v) => {
    const id = String(v?.video_id || v?.aweme_id || v?.id || "").trim();
    const authorHandle = normalizeHandle(v?.author?.unique_id || v?.author?.uniqueId || username);
    return {
      id,
      title: String(v?.title || v?.desc || "").trim(),
      cover: String(v?.cover || v?.origin_cover || v?.ai_dynamic_cover || "").trim(),
      playUrl: String(v?.play || v?.wmplay || "").trim(),
      tiktokUrl:
        authorHandle && id ? `https://www.tiktok.com/@${authorHandle}/video/${id}` : "",
      views: toNum(v?.play_count ?? v?.stats?.playCount),
      likes: toNum(v?.digg_count ?? v?.stats?.diggCount),
      comments: toNum(v?.comment_count ?? v?.stats?.commentCount),
      saves: toNum(v?.collect_count ?? v?.stats?.collectCount),
      shares: toNum(v?.share_count ?? v?.stats?.shareCount),
      duration: toNum(v?.duration),
      createdAtSec: toNum(v?.create_time ?? v?.createTime),
      hasYellowBasket: detectTikwmYellowBasket(v),
    };
  });
}

const DAILY_CACHE_MAP = new Map();
const MAX_DAILY_CACHE = 100;

function getWibDateKey(ms = Date.now()) {
  const shifted = new Date(ms + 7 * 3600000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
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

  const rawUsername =
    req.method === "POST" ? req.body?.username : req.query?.username;
  const username = normalizeHandle(rawUsername);
  if (!username) {
    return res.status(400).json({ ok: false, error: "Username TikTok tidak valid." });
  }

  const mode = String(
    (req.method === "POST" ? req.body?.mode : req.query?.mode) || "full"
  )
    .trim()
    .toLowerCase();

  // Strict once-per-day server cache per username (WIB) so RapidAPI quota is never wasted
  const todayWibKey = getWibDateKey(Date.now());
  const dailyCacheKey = `${username.toLowerCase()}_${todayWibKey}_${mode}`;
  const cachedEntry = DAILY_CACHE_MAP.get(dailyCacheKey);
  if (cachedEntry && cachedEntry.payload) {
    res.setHeader("Cache-Control", "public, s-maxage=43200, stale-while-revalidate=43200");
    return res.status(200).json({ ...cachedEntry.payload, cached: true, cacheDate: todayWibKey });
  }

  const headers = {
    "x-rapidapi-key": apiKey,
    "x-rapidapi-host": apiHost,
  };

  try {
    let profile = null;
    if (mode !== "posts") {
      const infoRes = await fetch(
        `https://${apiHost}/user/info?unique_id=${encodeURIComponent(username)}`,
        { method: "GET", headers }
      );
      const infoJson = await infoRes.json().catch(() => ({}));
      if (!infoRes.ok || infoJson?.code === -1) {
        return res.status(infoRes.ok ? 400 : infoRes.status).json({
          ok: false,
          error: infoJson?.msg || infoJson?.message || "Gagal mengambil info profil TikTok.",
        });
      }
      profile = normalizeTikwmProfile(infoJson, username);
    }

    const postsRes = await fetch(
      `https://${apiHost}/user/posts?unique_id=${encodeURIComponent(username)}&count=30`,
      { method: "GET", headers }
    );
    const postsJson = await postsRes.json().catch(() => ({}));
    if (!postsRes.ok || postsJson?.code === -1) {
      return res.status(postsRes.ok ? 400 : postsRes.status).json({
        ok: false,
        error: postsJson?.msg || postsJson?.message || "Gagal mengambil daftar video TikTok.",
      });
    }

    const videos = normalizeTikwmVideos(postsJson, username);
    if (!profile) {
      const firstAuthor = postsJson?.data?.videos?.[0]?.author;
      if (firstAuthor) {
        profile = {
          username: normalizeHandle(firstAuthor.unique_id || username),
          nickname: String(firstAuthor.nickname || username).trim(),
          avatar: String(firstAuthor.avatar || "").trim(),
        };
      }
    }

    const responsePayload = {
      ok: true,
      username,
      mode,
      profile,
      videos,
      fetchedAtMs: Date.now(),
      cacheDate: todayWibKey,
    };

    if (DAILY_CACHE_MAP.size >= MAX_DAILY_CACHE) {
      const oldestKey = DAILY_CACHE_MAP.keys().next().value;
      if (oldestKey) DAILY_CACHE_MAP.delete(oldestKey);
    }
    DAILY_CACHE_MAP.set(dailyCacheKey, { payload: responsePayload, savedAt: Date.now() });

    res.setHeader("Cache-Control", "public, s-maxage=43200, stale-while-revalidate=43200");
    return res.status(200).json(responsePayload);
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err?.message || "Gagal menghubungi layanan TikTok API.",
    });
  }
}
