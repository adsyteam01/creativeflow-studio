import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Bookmark,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Eye,
  Film,
  Heart,
  Lock,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Share2,
  ShoppingBag,
  Smartphone,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import { isOrderPostedStatus, isOrderReadyToPostStatus } from "./PostingSchedulePanel.jsx";
import { WORKFLOW_ROLES, normalizeWorkflowRole } from "./workflowRules.js";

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

function CompactVerticalVideoBox({ previewUrl = "", title = "", platform = "TikTok" }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const videoRef = React.useRef(null);
  const cleanUrl = String(previewUrl || "").trim();
  const driveId = useMemo(() => extractGoogleDriveId(cleanUrl), [cleanUrl]);
  const drivePreviewUrl = driveId ? `https://drive.google.com/file/d/${driveId}/preview` : "";

  const togglePlay = () => {
    if (!videoRef.current || !cleanUrl) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div className="w-full max-w-[175px] mx-auto md:mx-0 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-1">
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 truncate">
          9:16 • {platform || "TikTok"}
        </span>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
          {driveId ? "Drive" : "MP4"}
        </span>
      </div>

      <div className="relative w-[155px] aspect-[9/16] rounded-2xl overflow-hidden bg-slate-900 border-2 border-sky-200 shadow-xs flex items-center justify-center group">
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
                muted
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
  canEditContentMetrics = false,
  onSaveOrderMetrics,
  tiktokProfileCache = {},
  syncingTiktokAccount = "",
  tiktokSyncError = "",
  onSyncTiktokProfile,
}) {
  const [subTab, setSubTab] = useState("summary"); // "summary" | "data" | "tiktok"
  const [rangeFilter, setRangeFilter] = useState("30d"); // "7d" | "30d" | "month" | "all"
  const [accountFilter, setAccountFilter] = useState("Semua");

  const [selectedDataAccount, setSelectedDataAccount] = useState(null);
  const [selectedProfileHandle, setSelectedProfileHandle] = useState("");
  const [profileVideoDetail, setProfileVideoDetail] = useState(null);
  const [editingOrderId, setEditingOrderId] = useState(null);
  const [topVideoDetail, setTopVideoDetail] = useState(null);
  const [metricsForm, setMetricsForm] = useState({
    viewsCount: "",
    likesCount: "",
    commentsCount: "",
    sharesCount: "",
    avgWatchTimeSec: "",
    completionRatePct: "",
  });
  const [isSavingMetrics, setIsSavingMetrics] = useState(false);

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
      if (rangeFilter === "month") return ts >= startOfMonthMs;
      return true;
    });
  }, [orders, tiktokAccounts, accountFilter, rangeFilter]);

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

    const totalViews = postedOrders.reduce((acc, o) => acc + getOrderViews(o), 0);
    const avgViews = postedOrders.length > 0 ? Math.round(totalViews / postedOrders.length) : 0;
    const revisionRate = total > 0 ? Math.round((revisionOrders.length / total) * 100) : 0;

    const filledPosted = postedOrders.filter((o) => hasOrderMetricsFilled(o));
    const avgEr =
      filledPosted.length > 0
        ? filledPosted.reduce((sum, o) => sum + calcEngagementRate(o), 0) / filledPosted.length
        : 0;
    const avgWatchSec =
      filledPosted.length > 0
        ? filledPosted.reduce((sum, o) => sum + Number(o?.avgWatchTimeSec || 0), 0) / filledPosted.length
        : 0;
    const avgCompletion =
      filledPosted.length > 0
        ? filledPosted.reduce((sum, o) => sum + Number(o?.completionRatePct || 0), 0) / filledPosted.length
        : 0;

    return {
      total,
      postedCount: postedOrders.length,
      readyCount: readyOrders.length,
      inProcessCount: inProcessOrders.length,
      revisionCount: revisionOrders.length,
      revisionRate,
      totalViews,
      avgViews,
      avgEr,
      avgWatchSec,
      avgCompletion,
      postedOrders,
    };
  }, [filteredOrders]);

  const basketComparison = useMemo(() => {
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
  }, [filteredOrders]);

  const topVideos = useMemo(() => {
    return [...summary.postedOrders]
      .sort((a, b) => getOrderViews(b) - getOrderViews(a))
      .slice(0, 3);
  }, [summary.postedOrders]);

  const { pilarStats, formatStats, maxPilarCount, maxFormatCount } = useMemo(() => {
    const pMap = new Map();
    const fMap = new Map();

    filteredOrders.forEach((ord) => {
      const rawType = String(ord?.contentType || ord?.type || ord?.contentCategory || "").trim();
      if (!rawType) return;
      const parts = rawType.split(/[•,]+/).map((p) => p.trim()).filter(Boolean);
      const views = isOrderPostedStatus(ord) ? getOrderViews(ord) : 0;
      const isPosted = isOrderPostedStatus(ord) ? 1 : 0;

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
  }, [filteredOrders, pilarSet, formatSet]);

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
        row.views += getOrderViews(ord);
      } else if (isOrderReadyToPostStatus(ord)) {
        row.ready += 1;
      } else {
        row.inProcess += 1;
      }
    });

    return Array.from(map.values()).sort((a, b) => b.views - a.views || b.posted - a.posted);
  }, [tiktokAccounts, filteredOrders]);

  const teamBreakdown = useMemo(() => {
    const map = new Map();
    (Array.isArray(teamUsers) ? teamUsers : []).forEach((u) => {
      const name = String(u?.name || u?.displayName || "").trim();
      if (!name) return;
      map.set(name.toLowerCase(), {
        name,
        role: String(u?.role || "-"),
        created: 0,
        edited: 0,
        posted: 0,
      });
    });

    const bump = (rawName, field) => {
      const name = String(rawName || "").trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name, role: "-", created: 0, edited: 0, posted: 0 });
      }
      map.get(key)[field] += 1;
    };

    filteredOrders.forEach((ord) => {
      bump(ord?.requestedBy || ord?.createdByName, "created");
      if (isOrderPostedStatus(ord) || isOrderReadyToPostStatus(ord) || String(ord?.status || "") === "Kurasi BM") {
        bump(ord?.editorName || ord?.assignedEditor, "edited");
      }
      if (isOrderPostedStatus(ord)) {
        bump(ord?.postedByName, "posted");
      }
    });

    return Array.from(map.values()).filter((m) => m.created + m.edited + m.posted > 0 || m.role !== "-");
  }, [teamUsers, filteredOrders]);

  // Data Konten per Akun (semua order Sudah Diposting, tidak dibatasi filter 30d)
  const dataKontenAccounts = useMemo(() => {
    const map = new Map();
    (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).forEach((acc) => {
      const key = String(acc?.accountName || acc?.brandName || "").trim();
      if (!key) return;
      map.set(key.toLowerCase(), {
        account: key,
        brand: String(acc?.brandName || key).trim(),
        logoUrl: String(acc?.logoUrl || acc?.brandLogo || "").trim(),
        postedOrders: [],
        filledCount: 0,
        dueCount: 0,
      });
    });

    const getDataPriority = (ord) => {
      if (isOrderMetricsDue(ord)) return 0; // Perlu Isi Data (>7 Hari) paling atas
      if (!hasOrderMetricsFilled(ord)) return 1; // Baru diposting (<7 Hari) di tengah
      return 2; // Sudah diisi data pindah ke bawah
    };

    const allPosted = (Array.isArray(orders) ? orders : [])
      .filter((o) => isOrderPostedStatus(o))
      .sort((a, b) => {
        const diffPriority = getDataPriority(a) - getDataPriority(b);
        if (diffPriority !== 0) return diffPriority;
        return getOrderPostedTimestampMs(b) - getOrderPostedTimestampMs(a);
      });

    allPosted.forEach((ord) => {
      const accLabel = resolveOrderAccountKey(ord, tiktokAccounts);
      const key = accLabel.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          account: accLabel,
          brand: String(ord?.brandCategory || accLabel).trim(),
          logoUrl: "",
          postedOrders: [],
          filledCount: 0,
          dueCount: 0,
        });
      }
      const entry = map.get(key);
      entry.postedOrders.push(ord);
      if (hasOrderMetricsFilled(ord)) entry.filledCount += 1;
      if (isOrderMetricsDue(ord)) entry.dueCount += 1;
    });

    return Array.from(map.values());
  }, [tiktokAccounts, orders]);

  const totalDueDataCount = useMemo(
    () => dataKontenAccounts.reduce((sum, acc) => sum + acc.dueCount, 0),
    [dataKontenAccounts]
  );

  const activeDataAccountObj = useMemo(() => {
    if (!selectedDataAccount) return null;
    return (
      dataKontenAccounts.find(
        (acc) => acc.account.toLowerCase() === selectedDataAccount.toLowerCase()
      ) || null
    );
  }, [dataKontenAccounts, selectedDataAccount]);

  const openMetricsForm = (ord) => {
    if (!isOrderMetricsEligible(ord)) return;
    const targetId = ord?.docId || ord?.id;
    setEditingOrderId(targetId);
    setMetricsForm({
      viewsCount: ord?.viewsCount ? String(ord.viewsCount) : "",
      likesCount: ord?.likesCount ? String(ord.likesCount) : "",
      commentsCount: ord?.commentsCount ? String(ord.commentsCount) : "",
      sharesCount: ord?.sharesCount ? String(ord.sharesCount) : "",
      avgWatchTimeSec: ord?.avgWatchTimeSec ? String(ord.avgWatchTimeSec) : "",
      completionRatePct: ord?.completionRatePct ? String(ord.completionRatePct) : "",
    });
  };

  const handleSaveMetricsSubmit = async (ord) => {
    if (!canEditContentMetrics || !isOrderMetricsEligible(ord) || typeof onSaveOrderMetrics !== "function") return;
    setIsSavingMetrics(true);
    try {
      await onSaveOrderMetrics(ord, metricsForm);
      setEditingOrderId(null);
    } finally {
      setIsSavingMetrics(false);
    }
  };

  const preProdCount = Array.isArray(scripts) ? scripts.length : 0;

  return (
    <div className="space-y-4">
      {/* Header & Sub-Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-sky-600" />
              Analytic Performa
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau performa views, efektivitas Pilar & Format Konten, Keranjang Kuning, dan input data metrik konten.
            </p>
          </div>

          {subTab === "summary" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
                {[
                  { id: "7d", label: "7 Hari" },
                  { id: "30d", label: "30 Hari" },
                  { id: "month", label: "Bulan Ini" },
                  { id: "all", label: "Semua" },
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
          )}
        </div>

        {/* Sub-tab Switcher */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSubTab("summary")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === "summary"
                ? "bg-slate-900 text-white shadow-2xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Ringkasan Performa
          </button>

          <button
            type="button"
            onClick={() => {
              setSubTab("data");
              setSelectedDataAccount(null);
              setEditingOrderId(null);
            }}
            className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === "data"
                ? "bg-slate-900 text-white shadow-2xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Data Konten</span>
            {totalDueDataCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-none">
                {totalDueDataCount} Perlu Data
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab("tiktok")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === "tiktok"
                ? "bg-slate-900 text-white shadow-2xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Profil TikTok</span>
          </button>
        </div>
      </div>

      {subTab === "tiktok" ? (
        (() => {
          const accounts = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
          const normalizedAccounts = accounts
            .map((acc) => {
              const rawName = String(acc?.accountName || acc?.tiktokAccountName || "").trim();
              const handle = rawName.replace(/^@+/, "").toLowerCase();
              return { acc, rawName, handle };
            })
            .filter((item) => item.handle);

          const activeItem =
            normalizedAccounts.find((item) => item.handle === selectedProfileHandle) ||
            normalizedAccounts[0] ||
            null;
          const activeHandle = activeItem?.handle || "";
          const cached = activeHandle ? tiktokProfileCache[activeHandle] || null : null;
          const prof = cached?.profile || {};
          const videos = Array.isArray(cached?.videos) ? cached.videos : [];
          const isSyncing = Boolean(activeHandle && syncingTiktokAccount === activeHandle);
          const displayAvatar = prof.avatar || activeItem?.acc?.logoUrl || "";
          const displayName =
            prof.nickname || activeItem?.acc?.brandName || activeItem?.rawName || "-";

          return (
            <div className="space-y-4">
              {/* Pilihan 5 Akun TikTok */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center gap-2">
                {normalizedAccounts.length === 0 ? (
                  <span className="text-xs text-slate-500 px-2 py-1">
                    Belum ada akun TikTok tersimpan.
                  </span>
                ) : (
                  normalizedAccounts.map((item) => {
                    const isActive = item.handle === activeHandle;
                    return (
                      <button
                        key={item.handle}
                        type="button"
                        onClick={() => setSelectedProfileHandle(item.handle)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                          isActive
                            ? "bg-slate-900 text-white border-slate-900 shadow-2xs"
                            : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full overflow-hidden bg-slate-200 flex items-center justify-center shrink-0 text-[10px]">
                          {item.acc?.logoUrl ? (
                            <img
                              src={item.acc.logoUrl}
                              alt={item.rawName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            "♪"
                          )}
                        </span>
                        <span>@{item.handle}</span>
                      </button>
                    );
                  })
                )}
              </div>

              {tiktokSyncError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                  {tiktokSyncError}
                </div>
              )}

              {activeItem && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-4">
                  {/* Header Mirror Profil TikTok */}
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xl shrink-0 overflow-hidden border-2 border-slate-200">
                        {displayAvatar ? (
                          <img
                            src={displayAvatar}
                            alt={displayName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          "♪"
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                            {displayName}
                          </h3>
                          <span className="text-xs font-semibold text-slate-500">
                            @{activeHandle}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                            Auto-sync 08:00 WIB
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 whitespace-pre-line">
                          {prof.bio || activeItem.acc?.brandName || "Profil publik TikTok"}
                        </p>
                        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                          <span>
                            <strong className="text-slate-900">
                              {formatCompactNumber(prof.following || 0)}
                            </strong>{" "}
                            <span className="text-slate-500">Following</span>
                          </span>
                          <span>
                            <strong className="text-slate-900">
                              {formatCompactNumber(prof.followers || 0)}
                            </strong>{" "}
                            <span className="text-slate-500">Followers</span>
                          </span>
                          <span>
                            <strong className="text-slate-900">
                              {formatCompactNumber(prof.likes || 0)}
                            </strong>{" "}
                            <span className="text-slate-500">Likes</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {cached?.lastSyncedAtMs && (
                        <span className="text-[11px] text-slate-500 mr-1">
                          Sync: {formatDateIdFromMs(cached.lastSyncedAtMs)}{" "}
                          {new Date(cached.lastSyncedAtMs).toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={isSyncing || typeof onSyncTiktokProfile !== "function"}
                        onClick={() => onSyncTiktokProfile(activeItem.acc, { forceFull: true })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-bold cursor-pointer transition"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                        {isSyncing ? "Menyinkronkan..." : "Sync Sekarang"}
                      </button>
                      <a
                        href={`https://www.tiktok.com/@${activeHandle}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
                      >
                        Buka TikTok <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* Grid Video TikTok */}
                  <div className="pt-3 border-t border-slate-100">
                    {videos.length === 0 ? (
                      <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2">
                        <p className="text-xs font-semibold text-slate-700">
                          Belum ada data video tersinkronisasi untuk @{activeHandle}.
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Klik <strong>Sync Sekarang</strong> untuk mengambil video &amp; statistik publik terbaru (Views, Like, Comment, Save, Share).
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                        {videos.map((vid, idx) => (
                          <button
                            key={vid.id || idx}
                            type="button"
                            onClick={() =>
                              setProfileVideoDetail({
                                ...vid,
                                accountHandle: activeHandle,
                                brandName: displayName,
                              })
                            }
                            className="group text-left bg-white rounded-2xl border border-slate-200 hover:border-sky-400 overflow-hidden shadow-2xs hover:shadow-sm transition cursor-pointer flex flex-col"
                          >
                            <div className="relative w-full aspect-[9/16] bg-slate-900 overflow-hidden">
                              {vid.cover ? (
                                <img
                                  src={vid.cover}
                                  alt={vid.title || "Video TikTok"}
                                  className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-200"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-slate-500 text-xs">
                                  No Cover
                                </div>
                              )}
                              <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex items-center justify-between text-white text-[11px] font-bold">
                                <span className="inline-flex items-center gap-1">
                                  <Play className="w-3 h-3 fill-white" />
                                  {formatCompactNumber(vid.views || 0)}
                                </span>
                                {vid.duration > 0 && (
                                  <span className="text-[10px] opacity-90">{vid.duration}s</span>
                                )}
                              </div>
                            </div>

                            <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                              <p className="text-[11px] font-semibold text-slate-800 line-clamp-2 min-h-[2rem]">
                                {vid.title || "(Tanpa caption)"}
                              </p>
                              <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-600 pt-1.5 border-t border-slate-100">
                                <span className="inline-flex items-center gap-1" title="Like">
                                  <Heart className="w-3 h-3 text-rose-500 shrink-0" />
                                  {formatCompactNumber(vid.likes || 0)}
                                </span>
                                <span className="inline-flex items-center gap-1" title="Comment">
                                  <MessageCircle className="w-3 h-3 text-sky-600 shrink-0" />
                                  {formatCompactNumber(vid.comments || 0)}
                                </span>
                                <span className="inline-flex items-center gap-1" title="Save">
                                  <Bookmark className="w-3 h-3 text-amber-500 shrink-0" />
                                  {formatCompactNumber(vid.saves || 0)}
                                </span>
                                <span className="inline-flex items-center gap-1" title="Share">
                                  <Share2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                  {formatCompactNumber(vid.shares || 0)}
                                </span>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Modal Detail Video Profil TikTok */}
              {profileVideoDetail && (
                <div
                  className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
                  onClick={() => setProfileVideoDetail(null)}
                >
                  <div
                    className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-sky-700">
                          @{profileVideoDetail.accountHandle} · {profileVideoDetail.brandName}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                          {profileVideoDetail.title || "Video TikTok"}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProfileVideoDetail(null)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
                      >
                        Tutup
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                      <div className="sm:col-span-5 flex justify-center">
                        <CompactVerticalVideoBox
                          previewUrl={profileVideoDetail.playUrl || profileVideoDetail.tiktokUrl}
                          title={profileVideoDetail.title}
                          platform="TikTok"
                        />
                      </div>
                      <div className="sm:col-span-7 space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="text-[10px] text-slate-500">Views</div>
                            <div className="text-sm font-bold text-slate-900">
                              {formatCompactNumber(profileVideoDetail.views || 0)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="text-[10px] text-slate-500">Like</div>
                            <div className="text-sm font-bold text-slate-900">
                              {formatCompactNumber(profileVideoDetail.likes || 0)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="text-[10px] text-slate-500">Comment</div>
                            <div className="text-sm font-bold text-slate-900">
                              {formatCompactNumber(profileVideoDetail.comments || 0)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="text-[10px] text-slate-500">Save (Bookmark)</div>
                            <div className="text-sm font-bold text-slate-900">
                              {formatCompactNumber(profileVideoDetail.saves || 0)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="text-[10px] text-slate-500">Share</div>
                            <div className="text-sm font-bold text-slate-900">
                              {formatCompactNumber(profileVideoDetail.shares || 0)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="text-[10px] text-slate-500">Tanggal Post</div>
                            <div className="text-sm font-bold text-slate-900">
                              {profileVideoDetail.createdAtSec
                                ? formatDateIdFromMs(profileVideoDetail.createdAtSec * 1000)
                                : "-"}
                            </div>
                          </div>
                        </div>

                        {profileVideoDetail.tiktokUrl && (
                          <a
                            href={profileVideoDetail.tiktokUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                          >
                            Buka Langsung di TikTok <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()
      ) : subTab === "summary" ? (
        <>
          {/* 4 KPI Utama */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 uppercase">
                <span>Total Order</span>
                <Film className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{summary.total}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {summary.inProcessCount} proses · {summary.readyCount} siap posting
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 uppercase">
                <span>Sudah Diposting</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">{summary.postedCount}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {preProdCount} konsep di Pra-Produksi
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-sky-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-sky-700 uppercase">
                <span>Total Views</span>
                <Eye className="w-4 h-4 text-sky-600" />
              </div>
              <div className="text-2xl font-bold text-sky-700 mt-1">{formatCompactNumber(summary.totalViews)}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                Avg {formatCompactNumber(summary.avgViews)} views · ER {summary.avgEr.toFixed(1)}%
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-amber-700 uppercase">
                <span>Retensi & Revisi</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-700 mt-1">
                {summary.avgWatchSec.toFixed(1)}d
                <span className="text-xs font-semibold text-slate-500 ml-1">({Math.round(summary.avgCompletion)}%)</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Tingkat revisi {summary.revisionRate}% ({summary.revisionCount}/{summary.total})
              </div>
            </div>
          </div>

          {/* Keranjang Kuning vs Tanpa Keranjang + Top 5 Videos */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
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
                    {formatCompactNumber(basketComparison.withBasket.avgViews)}
                    <span className="text-[11px] font-medium text-slate-500 ml-1">avg views</span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {basketComparison.withBasket.posted} postingan
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-slate-800 text-white text-[10px] font-bold">
                    Tanpa Keranjang Kuning
                  </span>
                  <div className="text-xl font-bold text-slate-900 pt-1">
                    {formatCompactNumber(basketComparison.withoutBasket.avgViews)}
                    <span className="text-[11px] font-medium text-slate-500 ml-1">avg views</span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {basketComparison.withoutBasket.posted} postingan
                  </div>
                </div>
              </div>
              {basketComparison.unknownPostedCount > 0 && (
                <p className="text-[11px] text-slate-400">
                  {basketComparison.unknownPostedCount} postingan lama belum memiliki tag opsi keranjang.
                </p>
              )}
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  <h3 className="text-sm font-bold text-slate-900">Top 3 Video Performa Tertinggi</h3>
                </div>
                <span className="text-[11px] text-slate-400">Klik untuk detail & preview</span>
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
                            {resolveOrderAccountKey(vid, tiktokAccounts)} · {vid.contentType || "-"}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold text-sky-700">
                          {formatCompactNumber(getOrderViews(vid))} views
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {(() => {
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
          </div>

          {/* Analitik Pilar Konten (Hijau) & Format Konten (Kuning) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-emerald-800">Analitik Pilar Konten Video</h3>
                <span className="text-[11px] text-slate-400">Jumlah order & avg views</span>
              </div>
              {pilarStats.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Belum ada order yang memakai tag Pilar Konten pada filter ini.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pilarStats.map((row) => {
                    const pct = Math.round((row.count / maxPilarCount) * 100);
                    const avg = row.posted > 0 ? Math.round(row.views / row.posted) : 0;
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">{row.label}</span>
                          <span className="text-[11px] text-slate-500">
                            <strong className="text-emerald-700">{row.count} video</strong> · avg {formatCompactNumber(avg)} views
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
                <span className="text-[11px] text-slate-400">Jumlah order & avg views</span>
              </div>
              {formatStats.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                  Belum ada order yang memakai tag Format Konten pada filter ini.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {formatStats.map((row) => {
                    const pct = Math.round((row.count / maxFormatCount) * 100);
                    const avg = row.posted > 0 ? Math.round(row.views / row.posted) : 0;
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">{row.label}</span>
                          <span className="text-[11px] text-slate-500">
                            <strong className="text-amber-700">{row.count} video</strong> · avg {formatCompactNumber(avg)} views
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
                          <td className="py-2 px-2 text-center font-bold text-emerald-700">{row.posted}</td>
                          <td className="py-2 px-2 text-center font-bold text-sky-700">{row.ready}</td>
                          <td className="py-2 px-2 text-center font-bold text-amber-700">{row.inProcess}</td>
                          <td className="py-2 pl-2 text-right font-bold text-slate-900">
                            {formatCompactNumber(row.views)}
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
                <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                  <table className="w-full table-fixed text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                        <th className="w-[44%] py-2 px-3 font-semibold">Anggota</th>
                        <th className="w-[19%] py-2 px-2 font-semibold text-center">Order Dibuat</th>
                        <th className="w-[19%] py-2 px-2 font-semibold text-center">Edit Selesai</th>
                        <th className="w-[18%] py-2 px-3 font-semibold text-center">Diposting</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {[
                        { key: WORKFLOW_ROLES.PRODUCTION, label: "Team Produksi", badge: "bg-amber-50 text-amber-800 border-amber-200" },
                        { key: WORKFLOW_ROLES.EDITOR, label: "Editor", badge: "bg-sky-50 text-sky-800 border-sky-200" },
                        { key: WORKFLOW_ROLES.BRAND_MANAGER, label: "Brand Manager", badge: "bg-indigo-50 text-indigo-800 border-indigo-200" },
                        { key: WORKFLOW_ROLES.PUBLISHER, label: "Publisher", badge: "bg-emerald-50 text-emerald-800 border-emerald-200" },
                      ].map((group) => {
                        const rows = teamBreakdown
                          .filter((m) => normalizeWorkflowRole(m.role, "") === group.key)
                          .sort((a, b) => (b.created + b.edited + b.posted) - (a.created + a.edited + a.posted));
                        if (rows.length === 0) return null;
                        return (
                          <React.Fragment key={group.key}>
                            <tr className="bg-slate-50/70">
                              <td colSpan={4} className="py-1.5 px-3">
                                <span className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${group.badge}`}>
                                  {group.label} ({rows.length})
                                </span>
                              </td>
                            </tr>
                            {rows.map((m) => (
                              <tr key={m.name} className="hover:bg-slate-50/60">
                                <td className="py-2 px-3 font-bold text-slate-900 truncate" title={m.name}>
                                  {m.name}
                                </td>
                                <td className="py-2 px-2 text-center font-semibold text-slate-700">{m.created}</td>
                                <td className="py-2 px-2 text-center font-semibold text-sky-700">{m.edited}</td>
                                <td className="py-2 px-3 text-center font-semibold text-emerald-700">{m.posted}</td>
                              </tr>
                            ))}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      ) : !activeDataAccountObj ? (
        /* TAB DATA KONTEN: KARTU PER AKUN TIKTOK */
        <div className="space-y-3">
          {!canEditContentMetrics && (
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              Mode <strong>Hanya Lihat</strong> — pengisian & edit data metrik konten hanya dapat dilakukan oleh <strong>Team Produksi</strong> atau <strong>Brand Manager</strong>.
            </div>
          )}

          {dataKontenAccounts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
              Belum ada akun TikTok terdaftar.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {dataKontenAccounts.map((acc) => (
                <button
                  key={acc.account}
                  type="button"
                  onClick={() => {
                    setSelectedDataAccount(acc.account);
                    setEditingOrderId(null);
                  }}
                  className="relative text-left bg-white rounded-2xl border border-slate-200 hover:border-sky-400 p-4 shadow-2xs hover:shadow-sm transition cursor-pointer flex flex-col justify-between gap-3"
                >
                  {acc.dueCount > 0 && (
                    <span className="absolute -top-2 right-3 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold shadow-xs border border-white">
                      {acc.dueCount} Perlu Isi Data (&gt;7 Hari)
                    </span>
                  )}

                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
                      {acc.logoUrl ? (
                        <img src={acc.logoUrl} alt={acc.brand} className="w-full h-full object-cover" />
                      ) : (
                        "♪"
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 truncate">{acc.account}</div>
                      <div className="text-xs text-slate-500 truncate">{acc.brand}</div>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      Data terisi: <strong>{acc.filledCount}/{acc.postedOrders.length}</strong>
                    </span>
                    <span className="font-bold text-sky-700">Pilih Postingan →</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* TAB DATA KONTEN: DAFTAR POSTINGAN AKUN TERPILIH */
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedDataAccount(null);
                  setEditingOrderId(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Semua Akun
              </button>
              <div>
                <h3 className="text-sm font-bold text-slate-900">{activeDataAccountObj.account}</h3>
                <p className="text-[11px] text-slate-500">
                  {activeDataAccountObj.brand} · {activeDataAccountObj.postedOrders.length} video sudah diposting
                </p>
              </div>
            </div>
            {activeDataAccountObj.dueCount > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                {activeDataAccountObj.dueCount} konten &gt;7 hari belum diisi datanya
              </span>
            )}
          </div>

          {activeDataAccountObj.postedOrders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
              Belum ada video yang berstatus Sudah Diposting pada akun ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {activeDataAccountObj.postedOrders.map((ord) => {
                const ordId = ord.docId || ord.id;
                const isEligible = isOrderMetricsEligible(ord);
                const isDue = isOrderMetricsDue(ord);
                const isFilled = hasOrderMetricsFilled(ord);
                const isEditing = editingOrderId === ordId && isEligible;
                const postedMs = getOrderPostedTimestampMs(ord);
                const erVal = calcEngagementRate(ord);

                return (
                  <div
                    key={ordId}
                    className={`bg-white rounded-2xl border p-4 shadow-2xs ${
                      isDue ? "border-rose-300" : "border-slate-200"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row gap-3.5 items-start">
                      {/* Kiri: Kotak Preview Vertikal 9:16 */}
                      <div className="w-full sm:w-[155px] shrink-0 flex justify-center sm:justify-start">
                        <CompactVerticalVideoBox
                          previewUrl={ord.previewUrl}
                          title={ord.title}
                          platform={ord.platform || "TikTok"}
                        />
                      </div>

                      {/* Kanan: Info Postingan, Metrik 3 Baris & Form Input */}
                      <div className="flex-1 space-y-2.5 min-w-0 w-full">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                                {ord.id}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                                {formatDateIdFromMs(postedMs)}
                              </span>
                              {isDue ? (
                                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                                  Perlu Isi Data (&gt;7 Hari)
                                </span>
                              ) : isFilled ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" /> Terisi
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                  &lt;7 Hari
                                </span>
                              )}
                            </div>
                            <h4 className="text-sm font-bold text-slate-900 truncate">{ord.title}</h4>
                          </div>

                          {canEditContentMetrics && (
                            <button
                              type="button"
                              disabled={!isEligible}
                              title={!isEligible ? "Data metrik baru bisa diisi setelah video diposting minimal 7 hari" : undefined}
                              onClick={() => (isEditing ? setEditingOrderId(null) : openMetricsForm(ord))}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold shrink-0 transition ${
                                isEligible
                                  ? "bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                                  : "bg-slate-200 text-slate-500 cursor-not-allowed"
                              }`}
                            >
                              {isEligible ? <Pencil className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              {!isEligible ? "Terkunci (<7 Hari)" : isEditing ? "Tutup" : isFilled ? "Edit Data" : "Isi Data"}
                            </button>
                          )}
                        </div>

                    {!isEditing && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-2 border-t border-slate-100 text-xs">
                        <div className="p-2 rounded-xl bg-slate-50">
                          <div className="text-[10px] text-slate-500">Views</div>
                          <div className="font-bold text-slate-900">{formatCompactNumber(getOrderViews(ord))}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-slate-50">
                          <div className="text-[10px] text-slate-500">Like</div>
                          <div className="font-bold text-slate-900">{formatCompactNumber(ord.likesCount || 0)}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-slate-50">
                          <div className="text-[10px] text-slate-500">Comment</div>
                          <div className="font-bold text-slate-900">{formatCompactNumber(ord.commentsCount || 0)}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-slate-50">
                          <div className="text-[10px] text-slate-500">Share</div>
                          <div className="font-bold text-slate-900">{formatCompactNumber(ord.sharesCount || 0)}</div>
                        </div>
                        <div className="p-2 rounded-xl bg-slate-50">
                          <div className="text-[10px] text-slate-500">Avg Watch</div>
                          <div className="font-bold text-slate-900">{Number(ord.avgWatchTimeSec || 0).toFixed(1)}s</div>
                        </div>
                        <div className="p-2 rounded-xl bg-slate-50">
                          <div className="text-[10px] text-slate-500">Selesai</div>
                          <div className="font-bold text-slate-900">{Number(ord.completionRatePct || 0)}%</div>
                        </div>
                        <div className="col-span-2 sm:col-span-3 px-2.5 py-1.5 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between">
                          <span className="text-[10.5px] text-sky-700 font-semibold">Engagement Rate (ER%)</span>
                          <span className="font-extrabold text-sky-800">{erVal.toFixed(2)}%</span>
                        </div>
                      </div>
                    )}

                    {isEditing && canEditContentMetrics && (
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Views</label>
                            <input
                              type="number"
                              min={0}
                              value={metricsForm.viewsCount}
                              onChange={(e) => setMetricsForm((p) => ({ ...p, viewsCount: e.target.value }))}
                              placeholder="0"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Like</label>
                            <input
                              type="number"
                              min={0}
                              value={metricsForm.likesCount}
                              onChange={(e) => setMetricsForm((p) => ({ ...p, likesCount: e.target.value }))}
                              placeholder="0"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Comment</label>
                            <input
                              type="number"
                              min={0}
                              value={metricsForm.commentsCount}
                              onChange={(e) => setMetricsForm((p) => ({ ...p, commentsCount: e.target.value }))}
                              placeholder="0"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Share</label>
                            <input
                              type="number"
                              min={0}
                              value={metricsForm.sharesCount}
                              onChange={(e) => setMetricsForm((p) => ({ ...p, sharesCount: e.target.value }))}
                              placeholder="0"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate" title="Waktu Tonton Rata-rata (detik)">
                              Avg Watch (detik)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="0.1"
                              value={metricsForm.avgWatchTimeSec}
                              onChange={(e) => setMetricsForm((p) => ({ ...p, avgWatchTimeSec: e.target.value }))}
                              placeholder="15.5"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate" title="Tonton Sampai Selesai (%)">
                              Selesai (%)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.1"
                              value={metricsForm.completionRatePct}
                              onChange={(e) => setMetricsForm((p) => ({ ...p, completionRatePct: e.target.value }))}
                              placeholder="42"
                              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingOrderId(null)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={isSavingMetrics}
                            onClick={() => handleSaveMetricsSubmit(ord)}
                            className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                          >
                            {isSavingMetrics ? "Menyimpan..." : "Simpan Data Konten"}
                          </button>
                        </div>
                      </div>
                    )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL DETAIL TOP VIDEO & DATA KONTEN */}
      {topVideoDetail && (
        <div
          onClick={() => setTopVideoDetail(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-2xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 text-[11px] font-bold">
                    {topVideoDetail.id}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                    {resolveOrderAccountKey(topVideoDetail, tiktokAccounts)} · {topVideoDetail.contentType || "-"}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                    Diposting: {formatDateIdFromMs(getOrderPostedTimestampMs(topVideoDetail))}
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
              <div className="md:col-span-4 flex justify-center">
                <CompactVerticalVideoBox
                  previewUrl={topVideoDetail.previewUrl}
                  title={topVideoDetail.title}
                  platform={topVideoDetail.platform || "TikTok"}
                />
              </div>

              <div className="md:col-span-8 space-y-4">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div>
                    <span className="text-slate-500">Opsi Keranjang:</span>{" "}
                    <strong>
                      {(() => {
                        const st = resolveYellowBasketState(topVideoDetail);
                        if (st === "without") return "Tanpa Keranjang Kuning";
                        if (st === "with") return "Dengan Keranjang Kuning";
                        return "Belum Ditandai";
                      })()}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Editor:</span>{" "}
                    <strong>{topVideoDetail.editorName || topVideoDetail.assignedEditor || "-"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Publisher:</span>{" "}
                    <strong>{topVideoDetail.postedByName || "-"}</strong>
                  </div>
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
                        {formatCompactNumber(getOrderViews(topVideoDetail))}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Like</div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCompactNumber(topVideoDetail.likesCount || 0)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Comment</div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCompactNumber(topVideoDetail.commentsCount || 0)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Share</div>
                      <div className="text-sm font-bold text-slate-900">
                        {formatCompactNumber(topVideoDetail.sharesCount || 0)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Avg Watch</div>
                      <div className="text-sm font-bold text-slate-900">
                        {Number(topVideoDetail.avgWatchTimeSec || 0).toFixed(1)}s
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[10px] text-slate-500">Selesai</div>
                      <div className="text-sm font-bold text-slate-900">
                        {Number(topVideoDetail.completionRatePct || 0)}%
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-3 px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between">
                      <span className="text-xs font-semibold text-sky-800">Engagement Rate (ER%)</span>
                      <span className="text-sm font-extrabold text-sky-900">
                        {calcEngagementRate(topVideoDetail).toFixed(2)}%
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
