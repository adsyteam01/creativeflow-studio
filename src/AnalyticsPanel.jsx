import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Eye,
  Film,
  Pause,
  Play,
  ShoppingBag,
  TrendingUp,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { isOrderPostedStatus, isOrderReadyToPostStatus } from "./PostingSchedulePanel.jsx";
import { WORKFLOW_ROLES, normalizeWorkflowRole } from "./workflowRules.js";
import AnimatedNumber from "./AnimatedNumber.jsx";

const SEVEN_DAYS_MS = 7 * 86400000;

function getOrderTimestampMs(order = {}) {
  const candidates = [
    order?.postedAtMs,
    order?.updatedAtMs,
    order?.createdAtMs,
    order?.postedAt,
    order?.createdAt,
  ];
  for (const c of candidates) {
    if (typeof c === "number" && Number.isFinite(c) && c > 0) return c;
    if (typeof c === "string" && c.trim()) {
      const parsed = Date.parse(c);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 0;
}

export function getOrderPostedTimestampMs(order = {}) {
  const candidates = [order?.postedAtMs, order?.postedAt, order?.updatedAtMs, order?.updatedAt];
  for (const c of candidates) {
    if (typeof c === "number" && Number.isFinite(c) && c > 0) return c;
    if (typeof c === "string" && c.trim()) {
      const parsed = Date.parse(c);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 0;
}

function extractGoogleDriveId(url = "") {
  if (!url) return "";
  const matchFile = String(url).match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchFile && matchFile[1]) return matchFile[1];
  const matchId = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId && matchId[1]) return matchId[1];
  return "";
}

export function CompactVerticalVideoBox({
  previewUrl = "",
  title = "",
  platform = "TikTok",
  size = "md",
  autoPlay = false,
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const videoRef = React.useRef(null);
  const cleanUrl = String(previewUrl || "").trim();
  const driveId = useMemo(() => extractGoogleDriveId(cleanUrl), [cleanUrl]);
  const drivePreviewUrl = driveId ? `https://drive.google.com/file/d/${driveId}/preview` : "";

  useEffect(() => {
    if (!autoPlay || !cleanUrl || driveId || !videoRef.current) return;
    const vid = videoRef.current;
    vid.muted = false;
    vid
      .play()
      .then(() => {
        setIsMuted(false);
        setIsPlaying(true);
      })
      .catch(() => {
        vid.muted = true;
        setIsMuted(true);
        vid
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      });
  }, [autoPlay, cleanUrl, driveId]);

  const togglePlay = () => {
    if (!videoRef.current || !cleanUrl) return;
    if (videoRef.current.paused) {
      videoRef.current.muted = isMuted;
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = (e) => {
    e.stopPropagation();
    const next = !isMuted;
    setIsMuted(next);
    if (videoRef.current) {
      videoRef.current.muted = next;
    }
  };

  const isXl = size === "xl";
  const isLarge = size === "lg";
  return (
    <div
      className={`w-full ${
        isXl ? "max-w-[320px]" : isLarge ? "max-w-[270px]" : "max-w-[175px]"
      } mx-auto md:mx-0 flex flex-col gap-1.5`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 truncate">
          9:16 • {platform || "TikTok"}
        </span>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
          {driveId ? "Drive" : "MP4"}
        </span>
      </div>

      <div
        className={`relative ${
          isXl
            ? "w-[280px] sm:w-[320px]"
            : isLarge
            ? "w-[250px] sm:w-[270px]"
            : "w-[155px]"
        } aspect-[9/16] rounded-2xl overflow-hidden bg-slate-900 border-2 border-sky-200 shadow-xs flex items-center justify-center group`}
      >
        {cleanUrl ? (
          driveId ? (
            <iframe
              src={drivePreviewUrl}
              title={title || "Preview Video Google Drive"}
              allow="autoplay; encrypted-media"
              allowFullScreen
              style={{
                width: "310px",
                height: "551px",
                transform: "scale(0.5)",
                transformOrigin: "top left",
              }}
              className="absolute top-0 left-0 border-0 block"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                src={cleanUrl}
                muted={isMuted}
                loop
                playsInline
                onClick={togglePlay}
                className="w-full h-full object-cover cursor-pointer block"
              />
              <button
                type="button"
                onClick={togglePlay}
                title={isPlaying ? "Jeda video" : "Putar video"}
                className={`absolute inset-0 m-auto w-10 h-10 rounded-full bg-slate-950/70 hover:bg-sky-600 text-white border border-white/30 flex items-center justify-center transition cursor-pointer ${
                  isPlaying ? "opacity-0 group-hover:opacity-100" : "opacity-100"
                }`}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                title={isMuted ? "Nyalakan suara" : "Matikan suara"}
                className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-slate-950/70 hover:bg-slate-900 text-white border border-white/25 flex items-center justify-center transition cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </>
          )
        ) : (
          <div className="p-3 text-center text-slate-300 flex flex-col items-center gap-1.5">
            <div className="w-9 h-9 rounded-full bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
              <Film className="w-4 h-4" />
            </div>
            <p className="text-[11px] font-semibold text-white">Frame Vertikal 9:16</p>
            <p className="text-[10px] text-slate-400 leading-snug">Belum ada link preview</p>
          </div>
        )}
      </div>
    </div>
  );
}

function getOrderViews(order = {}) {
  const raw =
    order?.viewsCount ??
    order?.views ??
    order?.totalViews ??
    order?.tiktokViews ??
    0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function hasOrderMetricsFilled(order = {}) {
  return getOrderViews(order) > 0 || Boolean(order?.metricsUpdatedAtMs);
}

export function isOrderMetricsEligible(order = {}, nowMs = Date.now()) {
  if (!isOrderPostedStatus(order)) return false;
  const postedMs = getOrderPostedTimestampMs(order);
  if (!postedMs) return false;
  return nowMs - postedMs >= SEVEN_DAYS_MS;
}

export function resolveYellowBasketState(order = {}) {
  const rawType = String(order?.yellowBasketType || "").trim().toLowerCase();
  if (rawType === "tanpa_keranjang" || order?.hasYellowBasket === false) {
    return "without";
  }
  if (rawType === "dengan_keranjang" || order?.hasYellowBasket === true) {
    return "with";
  }
  return "unknown";
}

export function isOrderMetricsDue(order = {}, nowMs = Date.now()) {
  if (hasOrderMetricsFilled(order)) return false;
  return isOrderMetricsEligible(order, nowMs);
}

function calcEngagementRate(order = {}) {
  const views = getOrderViews(order);
  if (!views) return 0;
  const likes = Number(order?.likesCount || 0);
  const comments = Number(order?.commentsCount || 0);
  const shares = Number(order?.sharesCount || 0);
  return ((likes + comments + shares) / views) * 100;
}

function formatCompactNumber(n = 0) {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("id-ID");
}

function formatDateIdFromMs(ms = 0) {
  if (!ms) return "-";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "-";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

function resolveOrderAccountKey(order = {}, tiktokAccounts = []) {
  const accList = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
  const norm = (v) =>
    String(v || "")
      .trim()
      .toLowerCase()
      .replace(/^@+/, "");

  const orderAccId = String(order?.tiktokAccountId || order?.accountId || "")
    .trim()
    .toLowerCase();
  const orderHandles = [order?.tiktokAccountName, order?.accountName]
    .map(norm)
    .filter(Boolean);
  const orderBrands = [order?.brand, order?.brandCategory]
    .map(norm)
    .filter(Boolean);
  const orderKeys = [...orderHandles, ...orderBrands];

  // 1. Match exact account ID
  if (orderAccId) {
    const byId = accList.find((acc) => {
      if (!acc) return false;
      const accIds = [acc.id, acc.docId]
        .filter(Boolean)
        .map((v) => String(v).trim().toLowerCase());
      return accIds.includes(orderAccId);
    });
    if (byId) return String(byId.accountName || byId.brandName || "Tanpa Akun").trim();
  }

  // 2. Match exact @handle (prioritized over brandName when multiple accounts share one brand)
  if (orderHandles.length > 0) {
    const byHandle = accList.find((acc) => {
      if (!acc) return false;
      const accHandles = [acc.accountName, acc.tiktokAccountName].map(norm).filter(Boolean);
      return orderHandles.some((oh) => accHandles.includes(oh));
    });
    if (byHandle) return String(byHandle.accountName || byHandle.brandName || "Tanpa Akun").trim();
  }

  // 3. Match exact brandName / accountName
  const matchedExact = accList.find((acc) => {
    if (!acc) return false;
    const accKeys = new Set(
      [acc.accountName, acc.tiktokAccountName, acc.brandName]
        .map(norm)
        .filter(Boolean)
    );
    return orderKeys.some((k) => accKeys.has(k));
  });

  if (matchedExact) {
    return String(matchedExact.accountName || matchedExact.brandName || "Tanpa Akun").trim();
  }

  // Fallback: unique partial match (e.g. "primagold" -> "@primagoldgoatmilk" / "Susu PrimaGold")
  const partialMatches = accList.filter((acc) => {
    if (!acc) return false;
    const accKeys = [acc.accountName, acc.tiktokAccountName, acc.brandName].map(norm).filter(Boolean);
    return orderKeys.some(
      (ok) => ok.length >= 4 && accKeys.some((ak) => ak.includes(ok) || ok.includes(ak))
    );
  });
  if (partialMatches.length === 1) {
    return String(partialMatches[0].accountName || partialMatches[0].brandName || "Tanpa Akun").trim();
  }
  return String(order?.tiktokAccountName || order?.accountName || order?.brand || "Tanpa Akun").trim();
}

export default function AnalyticsPanel({
  orders = [],
  tiktokAccounts = [],
  teamUsers = [],
  scripts = [],
  pilarTypes = [],
  formatTypes = [],
  tiktokProfileCache = {},
}) {
  const [rangeFilter, setRangeFilter] = useState("month"); // "month" | "7d" | "30d" | "all"
  const [accountFilter, setAccountFilter] = useState("Semua");
  const [topVideoDetail, setTopVideoDetail] = useState(null);

  const pilarSet = useMemo(
    () => new Set((Array.isArray(pilarTypes) ? pilarTypes : []).map((t) => String(t).trim().toLowerCase())),
    [pilarTypes]
  );
  const formatSet = useMemo(
    () => new Set((Array.isArray(formatTypes) ? formatTypes : []).map((t) => String(t).trim().toLowerCase())),
    [formatTypes]
  );

  const accountOptions = useMemo(() => {
    const set = new Set();
    (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).forEach((acc) => {
      const handle = String(acc?.accountName || acc?.brandName || "").trim();
      if (handle) set.add(handle);
    });
    (Array.isArray(orders) ? orders : []).forEach((ord) => {
      const handle = resolveOrderAccountKey(ord, tiktokAccounts);
      if (handle) set.add(handle);
    });
    return Array.from(set);
  }, [tiktokAccounts, orders]);

  const filteredOrders = useMemo(() => {
    const list = Array.isArray(orders) ? orders : [];
    const now = new Date();
    const nowMs = now.getTime();
    const startOfMonthMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const startOfPrevMonthMs = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();

    return list.filter((ord) => {
      if (accountFilter !== "Semua") {
        const resolved = resolveOrderAccountKey(ord, tiktokAccounts).toLowerCase();
        const target = accountFilter.toLowerCase();
        if (resolved !== target) return false;
      }

      if (rangeFilter === "all") return true;
      const ts = getOrderTimestampMs(ord);
      if (!ts) return true;
      if (rangeFilter === "7d") return nowMs - ts <= SEVEN_DAYS_MS;
      if (rangeFilter === "30d") return nowMs - ts <= 30 * 86400000;
      if (rangeFilter === "90d") return nowMs - ts <= 90 * 86400000;
      if (rangeFilter === "month") return ts >= startOfMonthMs;
      if (rangeFilter === "prev_month") return ts >= startOfPrevMonthMs && ts < startOfMonthMs;
      return true;
    });
  }, [orders, tiktokAccounts, accountFilter, rangeFilter]);

  const filteredSyncedVideos = useMemo(() => {
    const cache = tiktokProfileCache && typeof tiktokProfileCache === "object" ? tiktokProfileCache : {};
    const now = new Date();
    const nowMs = now.getTime();
    const startOfMonthMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const startOfPrevMonthMs = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();

    const accLabelMap = new Map();
    (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).forEach((acc) => {
      const accName = String(acc?.accountName || acc?.brandName || "").trim();
      const baseHandle = accName.replace(/^@+/, "").toLowerCase();
      if (baseHandle) {
        accLabelMap.set(baseHandle, accName);
        const customH = String(cache[baseHandle]?.customHandle || "").trim().replace(/^@+/, "").toLowerCase();
        if (customH) accLabelMap.set(customH, accName);
      }
    });

    const items = [];
    Object.entries(cache).forEach(([cacheKey, docData]) => {
      const vids = Array.isArray(docData?.videos) ? docData.videos : [];
      const accountLabel =
        accLabelMap.get(cacheKey.toLowerCase()) ||
        `@${String(docData?.customHandle || docData?.username || cacheKey).replace(/^@+/, "")}`;

      if (accountFilter !== "Semua" && accountLabel.toLowerCase() !== accountFilter.toLowerCase()) {
        return;
      }

      vids.forEach((v) => {
        const tsMs = Number(v?.createdAtSec || 0) * 1000;
        if (rangeFilter !== "all" && tsMs > 0) {
          if (rangeFilter === "7d" && nowMs - tsMs > SEVEN_DAYS_MS) return;
          if (rangeFilter === "30d" && nowMs - tsMs > 30 * 86400000) return;
          if (rangeFilter === "90d" && nowMs - tsMs > 90 * 86400000) return;
          if (rangeFilter === "month" && tsMs < startOfMonthMs) return;
          if (rangeFilter === "prev_month" && (tsMs < startOfPrevMonthMs || tsMs >= startOfMonthMs)) return;
        }
        const views = Number(v?.views || 0);
        const likes = Number(v?.likes || 0);
        const comments = Number(v?.comments || 0);
        const saves = Number(v?.saves || 0);
        const shares = Number(v?.shares || 0);
        items.push({
          ...v,
          isSyncedVideo: true,
          accountLabel,
          views,
          likes,
          comments,
          saves,
          shares,
          tsMs,
          er: views > 0 ? ((likes + comments + shares + saves) / views) * 100 : 0,
        });
      });
    });

    return items;
  }, [tiktokProfileCache, tiktokAccounts, accountFilter, rangeFilter]);

  const summary = useMemo(() => {
    const total = filteredOrders.length;
    const postedOrders = filteredOrders.filter((o) => isOrderPostedStatus(o));
    const readyOrders = filteredOrders.filter((o) => !isOrderPostedStatus(o) && isOrderReadyToPostStatus(o));
    const inProcessOrders = filteredOrders.filter((o) => {
      const st = String(o?.status || "").trim();
      return ["Antrean", "Sedang Dikerjakan", "Kurasi BM", "Review", "Revisi"].includes(st);
    });
    const revisionOrders = filteredOrders.filter(
      (o) => String(o?.status || "").trim() === "Revisi" || Boolean(String(o?.revisionNote || "").trim())
    );
    const revisionRate = total > 0 ? Math.round((revisionOrders.length / total) * 100) : 0;

    const hasSynced = filteredSyncedVideos.length > 0;
    const totalViews = hasSynced
      ? filteredSyncedVideos.reduce((acc, v) => acc + v.views, 0)
      : postedOrders.reduce((acc, o) => acc + getOrderViews(o), 0);
    const avgViews = hasSynced
      ? Math.round(totalViews / filteredSyncedVideos.length)
      : postedOrders.length > 0
      ? Math.round(totalViews / postedOrders.length)
      : 0;

    const filledPosted = postedOrders.filter((o) => hasOrderMetricsFilled(o));
    const avgEr = hasSynced
      ? filteredSyncedVideos.reduce((sum, v) => sum + v.er, 0) / filteredSyncedVideos.length
      : filledPosted.length > 0
      ? filledPosted.reduce((sum, o) => sum + calcEngagementRate(o), 0) / filledPosted.length
      : 0;

    return {
      total,
      postedCount: postedOrders.length,
      syncedVideoCount: filteredSyncedVideos.length,
      readyCount: readyOrders.length,
      inProcessCount: inProcessOrders.length,
      revisionCount: revisionOrders.length,
      revisionRate,
      totalViews,
      avgViews,
      avgEr,
      postedOrders,
    };
  }, [filteredOrders, filteredSyncedVideos]);

  const basketComparison = useMemo(() => {
    if (filteredSyncedVideos.length > 0) {
      const withArr = filteredSyncedVideos.filter((v) => v.hasYellowBasket === true);
      const withoutArr = filteredSyncedVideos.filter((v) => v.hasYellowBasket !== true);
      const calcSynced = (arr) => {
        const views = arr.reduce((sum, v) => sum + v.views, 0);
        return {
          posted: arr.length,
          totalViews: views,
          avgViews: arr.length > 0 ? Math.round(views / arr.length) : 0,
        };
      };
      return {
        withBasket: calcSynced(withArr),
        withoutBasket: calcSynced(withoutArr),
        unknownPostedCount: 0,
      };
    }

    const withBasket = [];
    const withoutBasket = [];
    const unknownBasket = [];
    filteredOrders.forEach((o) => {
      const state = resolveYellowBasketState(o);
      if (state === "without") withoutBasket.push(o);
      else if (state === "with") withBasket.push(o);
      else unknownBasket.push(o);
    });

    const calcStats = (arr) => {
      const posted = arr.filter((o) => isOrderPostedStatus(o));
      const views = posted.reduce((sum, o) => sum + getOrderViews(o), 0);
      return {
        total: arr.length,
        posted: posted.length,
        totalViews: views,
        avgViews: posted.length > 0 ? Math.round(views / posted.length) : 0,
      };
    };

    return {
      withBasket: calcStats(withBasket),
      withoutBasket: calcStats(withoutBasket),
      unknownPostedCount: unknownBasket.filter((o) => isOrderPostedStatus(o)).length,
    };
  }, [filteredOrders, filteredSyncedVideos]);

  const topVideos = useMemo(() => {
    if (filteredSyncedVideos.length > 0) {
      return [...filteredSyncedVideos]
        .sort((a, b) => b.views - a.views)
        .slice(0, 3);
    }
    return [...summary.postedOrders]
      .sort((a, b) => getOrderViews(b) - getOrderViews(a))
      .slice(0, 3);
  }, [filteredSyncedVideos, summary.postedOrders]);

  const topBasketVideos = useMemo(() => {
    if (filteredSyncedVideos.length > 0) {
      return filteredSyncedVideos
        .filter((v) => v.hasYellowBasket === true)
        .sort((a, b) => b.views - a.views)
        .slice(0, 3);
    }
    return summary.postedOrders
      .filter((o) => resolveYellowBasketState(o) === "with")
      .sort((a, b) => getOrderViews(b) - getOrderViews(a))
      .slice(0, 3);
  }, [filteredSyncedVideos, summary.postedOrders]);

  const { pilarStats, formatStats, maxPilarCount, maxFormatCount } = useMemo(() => {
    const pMap = new Map();
    const fMap = new Map();

    const cleanMatchText = (raw) =>
      String(raw || "")
        .replace(/^\s*\[\d+\/\d+\]\s*/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const videoById = new Map();
    const videosByAcc = new Map();
    filteredSyncedVideos.forEach((v) => {
      if (v?.id) videoById.set(String(v.id), v);
      const accKey = String(v?.accountLabel || "").trim().toLowerCase();
      if (accKey) {
        if (!videosByAcc.has(accKey)) videosByAcc.set(accKey, []);
        videosByAcc.get(accKey).push(v);
      }
    });

    const resolveSyncedViewsForOrder = (ord) => {
      const urls = [ord?.postUrl, ord?.publishedUrl, ord?.tiktokUrl];
      for (const u of urls) {
        const m = String(u || "").match(/\/video\/(\d+)/);
        if (m && m[1] && videoById.has(m[1])) {
          return Number(videoById.get(m[1])?.views || 0);
        }
      }

      const accKey = resolveOrderAccountKey(ord, tiktokAccounts).toLowerCase();
      const candidates = videosByAcc.get(accKey) || [];
      if (candidates.length > 0) {
        const ordTitle = cleanMatchText(ord?.title);
        const ordCap = cleanMatchText(ord?.scheduledCaption);
        const ordTokens = (ordTitle || "").split(" ").filter((t) => t.length >= 3);
        const ordMs = getOrderPostedTimestampMs(ord);

        let bestMatch = null;
        let bestScore = 0;

        candidates.forEach((v) => {
          const vidText = cleanMatchText(v?.title);
          if (!vidText) return;
          let score = 0;
          if (ordCap && ordCap.length >= 8 && (vidText.includes(ordCap.slice(0, 20)) || ordCap.includes(vidText.slice(0, 20)))) {
            score = 100;
          } else if (ordTitle && ordTitle.length >= 5 && (vidText.includes(ordTitle) || ordTitle.includes(vidText))) {
            score = 90;
          } else if (ordTokens.length >= 2) {
            const hits = ordTokens.filter((t) => vidText.includes(t)).length;
            const ratio = hits / ordTokens.length;
            if (ratio >= 0.5) score = Math.round(ratio * 80);
          }

          if (score > 0 && ordMs && v?.tsMs) {
            const diffDays = Math.abs(ordMs - v.tsMs) / 86400000;
            if (diffDays <= 3) score += 10;
          }

          if (score > bestScore) {
            bestScore = score;
            bestMatch = v;
          }
        });

        if (bestMatch) return Number(bestMatch.views || 0);

        if (ordMs) {
          let closestVid = null;
          let minDiffDays = Infinity;
          candidates.forEach((v) => {
            if (!v?.tsMs) return;
            const diffDays = Math.abs(ordMs - v.tsMs) / 86400000;
            if (diffDays <= 1.2 && diffDays < minDiffDays) {
              minDiffDays = diffDays;
              closestVid = v;
            }
          });
          if (closestVid) return Number(closestVid.views || 0);
        }
      }

      return getOrderViews(ord);
    };

    filteredOrders.forEach((ord) => {
      const rawType = String(ord?.contentType || ord?.type || ord?.contentCategory || "").trim();
      if (!rawType) return;
      const parts = rawType.split(/[•,]+/).map((p) => p.trim()).filter(Boolean);
      const isPosted = isOrderPostedStatus(ord) ? 1 : 0;
      const views = isPosted ? resolveSyncedViewsForOrder(ord) : 0;

      parts.forEach((part) => {
        const keyLower = part.toLowerCase();
        const targetMap = pilarSet.has(keyLower)
          ? pMap
          : formatSet.has(keyLower)
          ? fMap
          : null;
        if (!targetMap) return;
        const curr = targetMap.get(part) || { label: part, count: 0, posted: 0, views: 0 };
        curr.count += 1;
        curr.posted += isPosted;
        curr.views += views;
        targetMap.set(part, curr);
      });
    });

    const pArr = Array.from(pMap.values()).sort((a, b) => b.count - a.count || b.views - a.views);
    const fArr = Array.from(fMap.values()).sort((a, b) => b.count - a.count || b.views - a.views);
    return {
      pilarStats: pArr,
      formatStats: fArr,
      maxPilarCount: Math.max(1, ...pArr.map((x) => x.count)),
      maxFormatCount: Math.max(1, ...fArr.map((x) => x.count)),
    };
  }, [filteredOrders, filteredSyncedVideos, tiktokAccounts, pilarSet, formatSet]);

  const accountBreakdown = useMemo(() => {
    const map = new Map();
    (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).forEach((acc) => {
      const key = String(acc?.accountName || acc?.brandName || "").trim();
      if (!key) return;
      map.set(key.toLowerCase(), {
        account: key,
        brand: String(acc?.brandName || key).trim(),
        logoUrl: String(acc?.logoUrl || acc?.brandLogo || "").trim(),
        posted: 0,
        ready: 0,
        inProcess: 0,
        views: 0,
      });
    });

    filteredOrders.forEach((ord) => {
      const accLabel = resolveOrderAccountKey(ord, tiktokAccounts);
      const key = accLabel.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          account: accLabel,
          brand: String(ord?.brandCategory || accLabel).trim(),
          logoUrl: "",
          posted: 0,
          ready: 0,
          inProcess: 0,
          views: 0,
        });
      }
      const row = map.get(key);
      if (isOrderPostedStatus(ord)) {
        row.posted += 1;
        if (filteredSyncedVideos.length === 0) {
          row.views += getOrderViews(ord);
        }
      } else if (isOrderReadyToPostStatus(ord)) {
        row.ready += 1;
      } else {
        row.inProcess += 1;
      }
    });

    if (filteredSyncedVideos.length > 0) {
      filteredSyncedVideos.forEach((v) => {
        const key = String(v.accountLabel || "").toLowerCase();
        if (map.has(key)) {
          map.get(key).views += v.views;
        }
      });
    }

    return Array.from(map.values()).sort((a, b) => b.views - a.views || b.posted - a.posted);
  }, [tiktokAccounts, filteredOrders, filteredSyncedVideos]);

  const teamBreakdown = useMemo(() => {
    const map = new Map();
    const aliasToKey = new Map();
    const tokenCandidates = new Map();
    const registerToken = (token, key) => {
      const t = String(token || "").trim().toLowerCase();
      if (t.length < 3) return;
      if (!tokenCandidates.has(t)) tokenCandidates.set(t, new Set());
      tokenCandidates.get(t).add(key);
    };

    (Array.isArray(teamUsers) ? teamUsers : []).forEach((u) => {
      const name = String(u?.name || u?.displayName || "").trim();
      if (!name) return;
      const key = name.toLowerCase();
      map.set(key, {
        name,
        role: String(u?.role || "-"),
        scriptsCreated: 0,
        takesDone: 0,
        ordersCreated: 0,
        editingInProgress: 0,
        editedDone: 0,
        scriptsApproved: 0,
        curatedOrders: 0,
        posted: 0,
      });
      aliasToKey.set(key, key);
      if (u?.email) {
        const emailLow = String(u.email).trim().toLowerCase();
        aliasToKey.set(emailLow, key);
        registerToken(emailLow.split("@")[0], key);
      }
      if (u?.uid) aliasToKey.set(String(u.uid).trim().toLowerCase(), key);
      if (u?.id) aliasToKey.set(String(u.id).trim().toLowerCase(), key);
      const firstWord = key.split(/\s+/)[0];
      registerToken(firstWord, key);
    });

    const uniqueTokenToKey = new Map();
    tokenCandidates.forEach((keysSet, token) => {
      if (keysSet.size === 1) {
        uniqueTokenToKey.set(token, Array.from(keysSet)[0]);
      }
    });
    const teamKeys = Array.from(map.keys());

    const resolveMemberKey = (raw) => {
      const low = raw.toLowerCase();
      const cleaned = low.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
      if (aliasToKey.has(low)) return aliasToKey.get(low);
      if (cleaned && aliasToKey.has(cleaned)) return aliasToKey.get(cleaned);
      if (uniqueTokenToKey.has(low)) return uniqueTokenToKey.get(low);
      if (cleaned && uniqueTokenToKey.has(cleaned)) return uniqueTokenToKey.get(cleaned);
      const probe = cleaned || low;
      if (probe.length >= 3) {
        const prefixMatches = teamKeys.filter((k) => k.startsWith(`${probe} `) || probe.startsWith(`${k} `));
        if (prefixMatches.length === 1) return prefixMatches[0];
      }
      return probe;
    };

    const bump = (rawIdentifier, field, amount = 1) => {
      const raw = String(rawIdentifier || "").trim();
      if (!raw) return;
      const targetKey = resolveMemberKey(raw);
      if (!map.has(targetKey)) {
        map.set(targetKey, {
          name: raw,
          role: "-",
          scriptsCreated: 0,
          takesDone: 0,
          ordersCreated: 0,
          editingInProgress: 0,
          editedDone: 0,
          scriptsApproved: 0,
          curatedOrders: 0,
          posted: 0,
        });
      }
      map.get(targetKey)[field] += amount;
    };

    const now = new Date();
    const nowMs = now.getTime();
    const startOfMonthMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const startOfPrevMonthMs = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();

    const filteredScripts = (Array.isArray(scripts) ? scripts : []).filter((s) => {
      if (rangeFilter === "all") return true;
      const ts = Number(s?.createdAtMs || Date.parse(s?.createdAt || "") || 0);
      if (!ts) return true;
      if (rangeFilter === "7d") return nowMs - ts <= SEVEN_DAYS_MS;
      if (rangeFilter === "30d") return nowMs - ts <= 30 * 86400000;
      if (rangeFilter === "90d") return nowMs - ts <= 90 * 86400000;
      if (rangeFilter === "month") return ts >= startOfMonthMs;
      if (rangeFilter === "prev_month") return ts >= startOfPrevMonthMs && ts < startOfMonthMs;
      return true;
    });

    filteredScripts.forEach((scr) => {
      const authorId =
        scr?.authorName || scr?.author || scr?.createdByName || scr?.createdByEmail || scr?.createdByUid;
      bump(authorId, "scriptsCreated");
      const takeMap = scr?.takeStatusByBrand && typeof scr.takeStatusByBrand === "object" ? scr.takeStatusByBrand : {};
      const takeByBrand =
        scr?.takeDoneByBrand && typeof scr.takeDoneByBrand === "object" ? scr.takeDoneByBrand : {};
      const doneBrands = Object.entries(takeMap)
        .filter(([, done]) => Boolean(done))
        .map(([brand]) => brand);
      if (doneBrands.length > 0) {
        doneBrands.forEach((brand) => {
          bump(takeByBrand[brand] || scr?.takeDoneBy || scr?.takeBy || authorId, "takesDone", 1);
        });
      } else if (String(scr?.status || "").trim() === "Selesai Take") {
        bump(scr?.takeDoneBy || scr?.takeBy || authorId, "takesDone", 1);
      }
      if (scr?.approvedBy) {
        bump(scr.approvedBy, "scriptsApproved");
      }
    });

    filteredOrders.forEach((ord) => {
      bump(ord?.requestedBy || ord?.createdByName || ord?.requestedByEmail, "ordersCreated");
      const st = String(ord?.status || "").trim();
      const editorId =
        ord?.editorName ||
        ord?.assignedEditor ||
        ord?.submittedBy ||
        ord?.claimedBy ||
        ord?.assignedEditorEmail ||
        ord?.claimedByEmail ||
        ord?.editorEmail;
      if (st === "Sedang Dikerjakan" || st === "Revisi") {
        bump(editorId, "editingInProgress");
      } else if (isOrderPostedStatus(ord) || isOrderReadyToPostStatus(ord) || st === "Kurasi BM" || st === "Review") {
        bump(editorId, "editedDone");
      }
      const curatorId =
        ord?.reviewedBy ||
        ord?.curatedBy ||
        ord?.bmName ||
        ord?.approvedBy ||
        ord?.reviewedByEmail ||
        ord?.reviewedByUid ||
        ord?.curatedByUid;
      if (curatorId) {
        bump(curatorId, "curatedOrders");
      }
      if (isOrderPostedStatus(ord)) {
        bump(ord?.postedByName || ord?.postedByEmail, "posted");
      }
    });

    return Array.from(map.values()).filter(
      (m) =>
        m.scriptsCreated +
          m.takesDone +
          m.ordersCreated +
          m.editingInProgress +
          m.editedDone +
          m.scriptsApproved +
          m.curatedOrders +
          m.posted >
          0 || m.role !== "-"
    );
  }, [teamUsers, filteredOrders, scripts, rangeFilter]);

  const preProdCount = Array.isArray(scripts) ? scripts.length : 0;

  return (
    <div className="space-y-4">
      {/* Header & Sub-Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-sky-600" />
              Analytic Performa
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau performa views realtime dari TikTok, efektivitas Pilar &amp; Format Konten, Keranjang Kuning, dan produktivitas tim.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 md:ml-auto">
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
              {[
                { id: "month", label: "Bulan Ini" },
                { id: "7d", label: "7 Hari" },
                { id: "30d", label: "30 Hari" },
                { id: "all", label: "Semua" },
                { id: "prev_month", label: "Bulan Lalu" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRangeFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    rangeFilter === opt.id
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="Semua">Semua Akun TikTok</option>
              {accountOptions.map((acc) => (
                <option key={acc} value={acc}>{acc}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="space-y-4">
          {/* 4 KPI Utama */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 uppercase">
                <span>Total Order</span>
                <Film className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                <AnimatedNumber value={summary.total} />
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                <AnimatedNumber value={summary.inProcessCount} /> proses · <AnimatedNumber value={summary.readyCount} /> siap posting
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 uppercase">
                <span>Sudah Diposting</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">
                <AnimatedNumber value={summary.postedCount} />
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                <AnimatedNumber value={preProdCount} /> konsep di Pra-Produksi
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-sky-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-sky-700 uppercase">
                <span>Total Views</span>
                <Eye className="w-4 h-4 text-sky-600" />
              </div>
              <div className="text-2xl font-bold text-sky-700 mt-1">
                <AnimatedNumber value={summary.totalViews} />
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Avg <AnimatedNumber value={summary.avgViews} /> views · ER <AnimatedNumber value={summary.avgEr} decimals={1} suffix="%" />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-amber-700 uppercase">
                <span>Tingkat Revisi</span>
                <CheckCircle2 className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-700 mt-1">
                <AnimatedNumber value={summary.revisionRate} suffix="%" />
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                <AnimatedNumber value={summary.revisionCount} />/<AnimatedNumber value={summary.total} /> order revisi
              </div>
            </div>
          </div>

          {/* Keranjang Kuning vs Tanpa Keranjang + Top 3 All + Top 3 Keranjang Kuning */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">Keranjang Kuning vs Tanpa Keranjang</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-bold">
                    Dengan Keranjang Kuning
                  </span>
                  <div className="text-xl font-bold text-slate-900 pt-1">
                    <AnimatedNumber value={basketComparison.withBasket.avgViews} />
                    <span className="text-[11px] font-medium text-slate-500 ml-1">avg views</span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    <AnimatedNumber value={basketComparison.withBasket.posted} /> postingan
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-slate-800 text-white text-[10px] font-bold">
                    Tanpa Keranjang Kuning
                  </span>
                  <div className="text-xl font-bold text-slate-900 pt-1">
                    <AnimatedNumber value={basketComparison.withoutBasket.avgViews} />
                    <span className="text-[11px] font-medium text-slate-500 ml-1">avg views</span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    <AnimatedNumber value={basketComparison.withoutBasket.posted} /> postingan
                  </div>
                </div>
              </div>
              {basketComparison.unknownPostedCount > 0 && (
                <p className="text-[11px] text-slate-400">
                  {basketComparison.unknownPostedCount} postingan lama belum memiliki tag opsi keranjang.
                </p>
              )}
            </div>

            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 truncate">Top 3 Semua Video</h3>
                </div>
                <span className="text-[10.5px] text-slate-400 shrink-0">Klik preview</span>
              </div>

              {topVideos.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Belum ada video berstatus Sudah Diposting pada filter ini.
                </div>
              ) : (
                <div className="space-y-2">
                  {topVideos.map((vid, idx) => (
                    <button
                      key={vid.docId || vid.id || idx}
                      type="button"
                      onClick={() => setTopVideoDetail(vid)}
                      className="w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-slate-200/80 hover:border-sky-300 bg-slate-50/60 hover:bg-sky-50/40 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{vid.title || vid.id}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {vid.isSyncedVideo
                              ? vid.accountLabel
                              : `${resolveOrderAccountKey(vid, tiktokAccounts)} · ${vid.contentType || "-"}`}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold text-sky-700">
                          <AnimatedNumber value={vid.isSyncedVideo ? vid.views : getOrderViews(vid)} suffix=" views" />
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {(() => {
                            if (vid.isSyncedVideo) {
                              return vid.hasYellowBasket ? "Keranjang Kuning" : "Tanpa Keranjang";
                            }
                            const st = resolveYellowBasketState(vid);
                            if (st === "without") return "Tanpa Keranjang";
                            if (st === "with") return "Keranjang Kuning";
                            return "Belum Ditandai";
                          })()}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 bg-white rounded-2xl border border-amber-200/90 p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ShoppingBag className="w-4 h-4 text-amber-600 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 truncate">Top 3 Keranjang Kuning</h3>
                </div>
                <span className="text-[10.5px] text-slate-400 shrink-0">Klik preview</span>
              </div>

              {topBasketVideos.length === 0 ? (
                <div className="p-6 rounded-xl bg-amber-50/40 border border-dashed border-amber-200 text-center text-xs text-slate-500">
                  Belum ada video Keranjang Kuning pada filter ini.
                </div>
              ) : (
                <div className="space-y-2">
                  {topBasketVideos.map((vid, idx) => (
                    <button
                      key={vid.docId || vid.id || idx}
                      type="button"
                      onClick={() => setTopVideoDetail(vid)}
                      className="w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-amber-200/80 hover:border-amber-400 bg-amber-50/40 hover:bg-amber-50 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">{vid.title || vid.id}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {vid.isSyncedVideo
                              ? vid.accountLabel
                              : `${resolveOrderAccountKey(vid, tiktokAccounts)} · ${vid.contentType || "-"}`}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold text-amber-700">
                          <AnimatedNumber value={vid.isSyncedVideo ? vid.views : getOrderViews(vid)} suffix=" views" />
                        </div>
                        <div className="text-[10px] text-slate-500">Keranjang Kuning</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Analitik Pilar Konten (Hijau) & Format Konten (Kuning) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-emerald-800">Analitik Pilar Konten Video</h3>
                <span className="text-[11px] text-slate-400">Jumlah order</span>
              </div>
              {pilarStats.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Belum ada order yang memakai tag Pilar Konten pada filter ini.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pilarStats.map((row) => {
                    const pct = Math.round((row.count / maxPilarCount) * 100);
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">{row.label}</span>
                          <span className="text-[11px] text-slate-500">
                            <strong className="text-emerald-700">
                              <AnimatedNumber value={row.count} /> video
                            </strong>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-emerald-50 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-amber-800">Analitik Format Konten Video</h3>
                <span className="text-[11px] text-slate-400">Jumlah order</span>
              </div>
              {formatStats.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Belum ada order yang memakai tag Format Konten pada filter ini.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {formatStats.map((row) => {
                    const pct = Math.round((row.count / maxFormatCount) * 100);
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">{row.label}</span>
                          <span className="text-[11px] text-slate-500">
                            <strong className="text-amber-700">
                              <AnimatedNumber value={row.count} /> video
                            </strong>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-amber-50 overflow-hidden">
                          <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Output per Akun TikTok & Produktivitas Tim */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Output per Akun TikTok</h3>
              {accountBreakdown.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Belum ada data akun TikTok.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                        <th className="py-2 pr-2 font-semibold">Akun</th>
                        <th className="py-2 px-2 font-semibold text-center">Diposting</th>
                        <th className="py-2 px-2 font-semibold text-center">Siap Post</th>
                        <th className="py-2 px-2 font-semibold text-center">Proses</th>
                        <th className="py-2 pl-2 font-semibold text-right">Total Views</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {accountBreakdown.map((row) => (
                        <tr key={row.account}>
                          <td className="py-2 pr-2">
                            <div className="font-bold text-slate-900">{row.account}</div>
                            <div className="text-[10.5px] text-slate-500">{row.brand}</div>
                          </td>
                          <td className="py-2 px-2 text-center font-bold text-emerald-700"><AnimatedNumber value={row.posted} /></td>
                          <td className="py-2 px-2 text-center font-bold text-sky-700"><AnimatedNumber value={row.ready} /></td>
                          <td className="py-2 px-2 text-center font-bold text-amber-700"><AnimatedNumber value={row.inProcess} /></td>
                          <td className="py-2 pl-2 text-right font-bold text-slate-900">
                            <AnimatedNumber value={row.views} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-600" />
                <h3 className="text-sm font-bold text-slate-900">Ringkasan Produktivitas Tim</h3>
              </div>
              {teamBreakdown.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Belum ada aktivitas tim pada filter ini.
                </div>
              ) : (
                <div className="space-y-3">
                  {[
                    {
                      key: WORKFLOW_ROLES.PRODUCTION,
                      label: "Team Produksi",
                      badge: "bg-amber-50 text-amber-800 border-amber-200",
                      ruleNote: "Script = konsep dibuat · Take Video = centang selesai take per brand · Order = order dikirim ke editor",
                      cols: [
                        { key: "scriptsCreated", label: "Script", hint: "Jumlah script Pra-Produksi yang dibuat", cls: "text-amber-700" },
                        { key: "takesDone", label: "Take Video", hint: "Jumlah brand yang sudah selesai take", cls: "text-emerald-700" },
                        { key: "ordersCreated", label: "Order", hint: "Jumlah order video yang dibuat", cls: "text-slate-800" },
                      ],
                    },
                    {
                      key: WORKFLOW_ROLES.EDITOR,
                      label: "Editor",
                      badge: "bg-sky-50 text-sky-800 border-sky-200",
                      ruleNote: "Proses / Revisi = sedang dikerjakan atau revisi · Edit Selesai = sudah masuk Kurasi BM / Siap Posting / Diposting",
                      cols: [
                        { key: "editingInProgress", label: "Proses / Revisi", hint: "Order berstatus Sedang Dikerjakan atau Revisi", cls: "text-amber-700" },
                        { key: "editedDone", label: "Edit Selesai", hint: "Order yang sudah selesai diedit (Kurasi BM, Siap Posting, Diposting)", cls: "text-sky-700" },
                      ],
                    },
                    {
                      key: WORKFLOW_ROLES.BRAND_MANAGER,
                      label: "Brand Manager",
                      badge: "bg-indigo-50 text-indigo-800 border-indigo-200",
                      ruleNote: "Script Siap Produksi = script yang sudah disetujui untuk syuting · Kurasi = order direview (Revisi / Siap Posting) · Order = order dibuat BM",
                      cols: [
                        { key: "scriptsApproved", label: "Siap Produksi", hint: "Jumlah script Pra-Produksi yang siap produksi", cls: "text-indigo-700" },
                        { key: "curatedOrders", label: "Kurasi", hint: "Jumlah order yang dikurasi (Revisi atau Siap Posting)", cls: "text-emerald-700" },
                        { key: "ordersCreated", label: "Order", hint: "Jumlah order video yang dibuat BM", cls: "text-slate-800" },
                      ],
                    },
                    {
                      key: WORKFLOW_ROLES.PUBLISHER,
                      label: "Publisher",
                      badge: "bg-emerald-50 text-emerald-800 border-emerald-200",
                      ruleNote: "Posting Video = order berstatus Sudah Diposting oleh publisher",
                      cols: [
                        { key: "posted", label: "Posting Video", hint: "Jumlah video yang sudah diposting", cls: "text-emerald-700" },
                      ],
                    },
                  ].map((group) => {
                    const score = (m) => group.cols.reduce((sum, c) => sum + Number(m[c.key] || 0), 0);
                    const rows = teamBreakdown
                      .filter((m) => normalizeWorkflowRole(m.role, "") === group.key)
                      .sort((a, b) => score(b) - score(a));
                    if (rows.length === 0) return null;
                    return (
                      <div key={group.key} className="overflow-x-auto rounded-xl border border-slate-200/80">
                        <table className="w-full table-fixed text-xs text-left">
                          <thead>
                            <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] text-slate-500">
                              <th className="w-[46%] py-2 px-3 font-semibold">
                                <span className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${group.badge}`}>
                                  {group.label} ({rows.length})
                                </span>
                              </th>
                              {group.cols.map((col) => (
                                <th key={col.key} className="py-2 px-2 font-semibold text-center" title={col.hint}>
                                  {col.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {rows.map((m) => (
                              <tr key={m.name} className="hover:bg-slate-50/60">
                                <td className="py-2 px-3 font-bold text-slate-900 truncate" title={m.name}>
                                  {m.name}
                                </td>
                                {group.cols.map((col) => (
                                  <td key={col.key} className={`py-2 px-2 text-center font-bold ${col.cls}`}>
                                    <AnimatedNumber value={m[col.key] || 0} />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {group.ruleNote ? (
                          <div className="px-3 py-1.5 bg-slate-50/60 border-t border-slate-100 text-[10.5px] text-slate-500">
                            {group.ruleNote}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
      </div>

      {/* MODAL DETAIL TOP VIDEO & DATA KONTEN */}
      {topVideoDetail && (
        <div
          onClick={() => setTopVideoDetail(null)}
          className="fixed inset-0 z-50 flex items-start lg:items-center justify-center bg-slate-950/60 backdrop-blur-2xs p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl shrink-0 lg:max-h-[90vh] bg-white rounded-3xl border border-slate-200 shadow-2xl lg:overflow-hidden lg:flex lg:flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-[11px] font-bold">
                    {topVideoDetail.id}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                    {topVideoDetail.isSyncedVideo
                      ? topVideoDetail.accountLabel
                      : `${resolveOrderAccountKey(topVideoDetail, tiktokAccounts)} · ${topVideoDetail.contentType || "-"}`}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                    Diposting:{" "}
                    {formatDateIdFromMs(
                      topVideoDetail.isSyncedVideo
                        ? topVideoDetail.tsMs
                        : getOrderPostedTimestampMs(topVideoDetail)
                    )}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 truncate">{topVideoDetail.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setTopVideoDetail(null)}
                className="px-2.5 py-1 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-5 flex justify-center">
                <CompactVerticalVideoBox
                  key={topVideoDetail.id || topVideoDetail.docId || "top"}
                  previewUrl={topVideoDetail.playUrl || topVideoDetail.previewUrl || topVideoDetail.tiktokUrl}
                  title={topVideoDetail.title}
                  platform={topVideoDetail.platform || "TikTok"}
                  size="lg"
                  autoPlay
                />
              </div>

              <div className="md:col-span-7 space-y-4">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div>
                    <span className="text-slate-500">Opsi Keranjang:</span>{" "}
                    <strong>
                      {(() => {
                        if (topVideoDetail.isSyncedVideo) {
                          return topVideoDetail.hasYellowBasket
                            ? "Dengan Keranjang Kuning"
                            : "Tanpa Keranjang Kuning";
                        }
                        const st = resolveYellowBasketState(topVideoDetail);
                        if (st === "without") return "Tanpa Keranjang Kuning";
                        if (st === "with") return "Dengan Keranjang Kuning";
                        return "Belum Ditandai";
                      })()}
                    </strong>
                  </div>
                  {!topVideoDetail.isSyncedVideo && (
                    <>
                      <div>
                        <span className="text-slate-500">Editor:</span>{" "}
                        <strong>{topVideoDetail.editorName || topVideoDetail.assignedEditor || "-"}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Publisher:</span>{" "}
                        <strong>{topVideoDetail.postedByName || "-"}</strong>
                      </div>
                    </>
                  )}
                  {topVideoDetail.scheduledCaption && (
                    <div className="pt-1 text-slate-700">
                      <span className="text-slate-500">Caption:</span> {topVideoDetail.scheduledCaption}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-800">Detail Data Performa Konten</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Views</div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCompactNumber(
                          topVideoDetail.isSyncedVideo
                            ? topVideoDetail.views
                            : getOrderViews(topVideoDetail)
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Like</div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCompactNumber(
                          topVideoDetail.isSyncedVideo
                            ? topVideoDetail.likes
                            : topVideoDetail.likesCount || 0
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Comment</div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCompactNumber(
                          topVideoDetail.isSyncedVideo
                            ? topVideoDetail.comments
                            : topVideoDetail.commentsCount || 0
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Save</div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCompactNumber(topVideoDetail.saves || 0)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Share</div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCompactNumber(
                          topVideoDetail.isSyncedVideo
                            ? topVideoDetail.shares
                            : topVideoDetail.sharesCount || 0
                        )}
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-3 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between">
                      <span className="text-xs font-semibold text-sky-800">Engagement Rate (ER%)</span>
                      <span className="text-sm font-extrabold text-sky-900">
                        {(topVideoDetail.isSyncedVideo
                          ? topVideoDetail.er || 0
                          : calcEngagementRate(topVideoDetail)
                        ).toFixed(2)}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
