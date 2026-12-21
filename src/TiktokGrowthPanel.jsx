import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Heart,
  Lock,
  Pencil,
  Play,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import { CompactVerticalVideoBox } from "./AnalyticsPanel.jsx";
import AnimatedNumber from "./AnimatedNumber.jsx";

function formatCompact(num) {
  const n = Number(num || 0);
  if (!Number.isFinite(n)) return "0";
  return Math.round(n).toLocaleString("id-ID");
}

function normalizeHandle(raw) {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/[^a-zA-Z0-9._]/g, "")
    .toLowerCase();
}

function toWibDateKey(ms) {
  const shifted = new Date(ms + 7 * 3600000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatShortDate(isoDate) {
  const parts = String(isoDate || "").split("-");
  if (parts.length !== 3) return isoDate || "-";
  return `${parts[2]}/${parts[1]}`;
}

function formatDayNumber(isoDate) {
  const parts = String(isoDate || "").split("-");
  if (parts.length !== 3) return isoDate || "-";
  return String(Number(parts[2]));
}

const MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function getMonthKeyFromMs(ms) {
  const shifted = new Date(ms + 7 * 3600000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function formatMonthLabel(ym) {
  const parts = String(ym || "").split("-");
  if (parts.length !== 2) return ym || "-";
  const mIdx = Number(parts[1]) - 1;
  return `${MONTH_NAMES_ID[mIdx] || parts[1]} ${parts[0]}`;
}

function getRecentMonthKeys(wibNow, count = 12) {
  const keys = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth() - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

function computeMonthMetrics(videos = [], history = [], monthKey) {
  let videosCount = 0;
  let views = 0;
  let likes = 0;
  let comments = 0;
  let shares = 0;
  let saves = 0;
  let yellowBasketCount = 0;
  let yellowBasketViews = 0;
  let organicViews = 0;

  (Array.isArray(videos) ? videos : []).forEach((v) => {
    const tsMs = Number(v?.createdAtSec || 0) * 1000;
    if (!tsMs) return;
    if (getMonthKeyFromMs(tsMs) !== monthKey) return;
    const vViews = Number(v?.views || 0);
    videosCount += 1;
    views += vViews;
    likes += Number(v?.likes || 0);
    comments += Number(v?.comments || 0);
    shares += Number(v?.shares || 0);
    saves += Number(v?.saves || 0);
    if (v?.hasYellowBasket) {
      yellowBasketCount += 1;
      yellowBasketViews += vViews;
    } else {
      organicViews += vViews;
    }
  });

  const monthSnaps = (Array.isArray(history) ? history : [])
    .filter((h) => h?.date && String(h.date).startsWith(`${monthKey}-`))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  let followersDelta = 0;
  let likesDelta = 0;
  if (monthSnaps.length >= 2) {
    const first = monthSnaps[0];
    const last = monthSnaps[monthSnaps.length - 1];
    followersDelta = Number(last.followers || 0) - Number(first.followers || 0);
    likesDelta = Number(last.likes || 0) - Number(first.likes || 0);
  }

  const totalEngagements = likes + comments + shares + saves;
  const engagementRate = views > 0 ? (totalEngagements / views) * 100 : 0;
  const saveShareRate = views > 0 ? ((saves + shares) / views) * 100 : 0;
  const avgViewsPerVideo = videosCount > 0 ? Math.round(views / videosCount) : 0;
  const yellowBasketPct = videosCount > 0 ? Math.round((yellowBasketCount / videosCount) * 100) : 0;
  const organicCount = Math.max(0, videosCount - yellowBasketCount);
  const avgYellowBasketViews = yellowBasketCount > 0 ? Math.round(yellowBasketViews / yellowBasketCount) : 0;
  const avgOrganicViews = organicCount > 0 ? Math.round(organicViews / organicCount) : 0;

  return {
    videosCount,
    views,
    likes,
    comments,
    shares,
    saves,
    yellowBasketCount,
    yellowBasketPct,
    avgYellowBasketViews,
    avgOrganicViews,
    followersDelta,
    likesDelta,
    snapshotCount: monthSnaps.length,
    engagementRate,
    saveShareRate,
    avgViewsPerVideo,
  };
}

function getDeltaBadge(curr, prev) {
  const c = Number(curr || 0);
  const p = Number(prev || 0);
  if (p <= 0 && c <= 0) return { label: "0%", cls: "bg-slate-100 text-slate-500 border-slate-200" };
  if (p <= 0 && c > 0) return { label: "Baru", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  const pct = Math.round(((c - p) / Math.abs(p)) * 100);
  if (pct > 0) return { label: `+${pct}%`, cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  if (pct < 0) return { label: `${pct}%`, cls: "bg-rose-50 text-rose-700 border-rose-200" };
  return { label: "0%", cls: "bg-slate-100 text-slate-600 border-slate-200" };
}

function buildDailyEvaluation({ videos, monthMetrics, target, wibNow, nowMs }) {
  const evalBaseMs = wibNow.getUTCHours() < 10 ? nowMs - 86400000 : nowMs;
  const evalDateKey = toWibDateKey(evalBaseMs);
  const dp = evalDateKey.split("-");
  const evalStamp = dp.length === 3 ? `${dp[2]}/${dp[1]}/${dp[0]} · 10:00 WIB` : `${evalDateKey} · 10:00 WIB`;

  const daysInMonth = new Date(Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth() + 1, 0)).getUTCDate();
  const dayOfMonth = wibNow.getUTCDate();
  const remainingDays = Math.max(1, daysInMonth - dayOfMonth);
  const expectedPacePct = Math.round((dayOfMonth / daysInMonth) * 100);

  let latestUploadMs = 0;
  (Array.isArray(videos) ? videos : []).forEach((v) => {
    const ms = Number(v?.createdAtSec || 0) * 1000;
    if (ms > latestUploadMs) latestUploadMs = ms;
  });
  const daysSinceUpload = latestUploadMs > 0 ? Math.floor((nowMs - latestUploadMs) / 86400000) : null;

  const bullets = [];
  let warnings = 0;
  let positives = 0;

  if (daysSinceUpload === null) {
    warnings += 1;
    bullets.push("Belum ada riwayat upload yang terdeteksi. Pastikan akun sudah di-sync dan jadwalkan video perdana.");
  } else if (daysSinceUpload >= 3) {
    warnings += 1;
    bullets.push(`Sudah ${daysSinceUpload} hari belum ada upload baru. Segera posting minimal 1 video hari ini agar momentum algoritma tidak putus.`);
  } else if (daysSinceUpload <= 1) {
    positives += 1;
    bullets.push("Konsistensi upload bagus (terakhir upload dalam 24–48 jam terakhir). Pertahankan ritme harian.");
  } else {
    bullets.push(`Terakhir upload ${daysSinceUpload} hari lalu. Disarankan posting hari ini supaya tetap stabil di FYP.`);
  }

  if (target && (target.views > 0 || target.videos > 0 || target.followers > 0)) {
    if (target.views > 0) {
      const viewPct = Math.round((monthMetrics.views / target.views) * 100);
      const remViews = Math.max(0, target.views - monthMetrics.views);
      if (viewPct >= expectedPacePct) {
        positives += 1;
        bullets.push(`Target Views on-track (${viewPct}% tercapai vs laju ideal ${expectedPacePct}%). Duplikasi topik & hook dari video #1 paling ramai untuk mengunci target.`);
      } else {
        warnings += 1;
        bullets.push(`Target Views tertinggal (${viewPct}%, laju ideal ${expectedPacePct}%). Butuh ±${formatCompact(Math.ceil(remViews / remainingDays))} views/hari — uji ulang hook 3 detik pertama dari video teratas bulan ini dan jadwalkan di jam aktif.`);
      }
    }
    if (target.followers > 0) {
      const folPct = Math.round((Math.max(0, monthMetrics.followersDelta) / target.followers) * 100);
      const remFol = Math.max(0, target.followers - Math.max(0, monthMetrics.followersDelta));
      if (folPct >= expectedPacePct) {
        positives += 1;
        bullets.push(`Target Followers baru on-track (+${formatCompact(monthMetrics.followersDelta)} / ${formatCompact(target.followers)}). Pertahankan seri edukasi & interaksi agar penonton terus follow.`);
      } else {
        warnings += 1;
        bullets.push(`Target Followers baru masih kurang ${formatCompact(remFol)} akun (${folPct}%). Perlu ±${Math.ceil(remFol / remainingDays)} followers/hari — tambahkan CTA follow/part 2 di akhir video & balas komentar pakai video.`);
      }
    }
    if (target.videos > 0) {
      const vidPct = Math.round((monthMetrics.videosCount / target.videos) * 100);
      const remVids = Math.max(0, target.videos - monthMetrics.videosCount);
      if (vidPct >= expectedPacePct) {
        positives += 1;
        bullets.push(`Target upload video on-track (${monthMetrics.videosCount}/${target.videos} video). Jaga ritme tim produksi & editing hingga akhir bulan.`);
      } else if (remVids > 0) {
        warnings += 1;
        bullets.push(`Target upload baru ${monthMetrics.videosCount}/${target.videos} video. Tim perlu posting ±${(remVids / remainingDays).toFixed(1)} video/hari selama ${remainingDays} hari tersisa — prioritaskan format cepat (voice over / remix hook).`);
      }
    }
  } else {
    bullets.push("Target bulanan belum diisi. Brand Manager dapat klik Edit Target agar sistem menghitung laju harian otomatis.");
  }

  if (monthMetrics.videosCount > 0) {
    if (monthMetrics.saveShareRate >= 1.5) {
      positives += 1;
      bullets.push(`Rasio Save+Share kuat (${monthMetrics.saveShareRate.toFixed(2)}%). Audiens percaya — buat video lanjutan/reply komentar dengan Keranjang Kuning untuk dorong closing.`);
    } else if (monthMetrics.engagementRate < 2.5) {
      warnings += 1;
      bullets.push(`Engagement masih rendah (${monthMetrics.engagementRate.toFixed(2)}%). Coba uji 3 variasi hook di 3 detik pertama (masalah, fakta mengejutkan, atau testimoni).`);
    }

    if (monthMetrics.yellowBasketCount === 0) {
      warnings += 1;
      bullets.push("Belum ada video Keranjang Kuning bulan ini. Tambahkan minimal 2–3 konten demo/testimoni berkeranjang per minggu & balas komentar video organik yang ramai pakai video berkeranjang untuk mulai mendorong closing.");
    } else if (monthMetrics.yellowBasketPct >= 75) {
      warnings += 1;
      bullets.push(`${monthMetrics.yellowBasketPct}% video memakai Keranjang Kuning. Sisipkan lebih banyak konten edukasi/interaksi (pola 60% trust : 40% closing) agar jangkauan tidak turun.`);
    } else if (monthMetrics.yellowBasketPct <= 20 && monthMetrics.videosCount >= 4) {
      bullets.push(`Porsi jualan masih kecil (${monthMetrics.yellowBasketPct}% video berkeranjang). Naikkan ke ±30–40% dengan konten problem-solution, testimoni, atau promo terbatas yang menempel Keranjang Kuning.`);
    }

    if (
      monthMetrics.yellowBasketCount > 0 &&
      monthMetrics.avgOrganicViews > 0 &&
      monthMetrics.avgYellowBasketViews < monthMetrics.avgOrganicViews * 0.6
    ) {
      warnings += 1;
      bullets.push(
        `Jangkauan video Keranjang Kuning rata-rata ${formatCompact(monthMetrics.avgYellowBasketViews)} views (lebih rendah dari organik ${formatCompact(monthMetrics.avgOrganicViews)} views). Awali video jualan dengan hook edukasi/cerita di 3 detik pertama sebelum masuk ke produk.`
      );
    } else if (monthMetrics.yellowBasketCount > 0 && monthMetrics.avgYellowBasketViews >= monthMetrics.avgOrganicViews && monthMetrics.avgOrganicViews > 0) {
      positives += 1;
      bullets.push(
        `Performa penjualan kuat: video Keranjang Kuning rata-rata menembus ${formatCompact(monthMetrics.avgYellowBasketViews)} views (menyamai/melebihi organik). Duplikasi sudut cerita & produk dari Top 3 Pendorong Penjualan.`
      );
    }
  }

  let statusLabel = "Stabil";
  let statusClass = "bg-sky-50 text-sky-700 border-sky-200";
  if (warnings >= 2) {
    statusLabel = "Butuh Dorongan";
    statusClass = "bg-rose-50 text-rose-700 border-rose-200";
  } else if (warnings === 1) {
    statusLabel = "Perlu Perhatian";
    statusClass = "bg-amber-50 text-amber-800 border-amber-200";
  } else if (positives >= 2) {
    statusLabel = "Sangat Baik";
    statusClass = "bg-emerald-50 text-emerald-700 border-emerald-200";
  }

  return { statusLabel, statusClass, evalStamp, bullets };
}

function MultiGrowthChart({
  dailyPoints = [],
  visibleSeries = { views: true, followers: true, likes: true },
  normalizeScale = true,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!Array.isArray(dailyPoints) || dailyPoints.length === 0) {
    return (
      <div className="h-[175px] rounded-xl bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-xs text-slate-400">
        Belum ada data harian untuk periode ini.
      </div>
    );
  }

  const width = 460;
  const height = 170;
  const padL = 38;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const seriesConfigs = [
    { key: "views", label: "Views", color: "#059669" },
    { key: "followers", label: "Followers", color: "#0284c7" },
    { key: "likes", label: "Likes", color: "#e11d48" },
  ].filter((cfg) => visibleSeries[cfg.key]);

  const allVals = [];
  seriesConfigs.forEach((cfg) => {
    dailyPoints.forEach((p) => {
      allVals.push(Number(p[cfg.key] || 0));
    });
  });
  const globalMax = Math.max(1, ...allVals);

  const flatBasePos = { views: 0.72, followers: 0.48, likes: 0.24 };
  const coordsBySeries = seriesConfigs.map((cfg) => {
    const vals = dailyPoints.map((p) => Number(p[cfg.key] || 0));
    const sMin = Math.min(...vals);
    const sMax = Math.max(...vals);
    const coords = dailyPoints.map((p, idx) => {
      const x =
        dailyPoints.length === 1
          ? padL + plotW / 2
          : padL + (idx / (dailyPoints.length - 1)) * plotW;
      const val = Number(p[cfg.key] || 0);
      let normY;
      if (normalizeScale) {
        if (sMax === sMin) {
          normY = flatBasePos[cfg.key] ?? 0.5;
        } else {
          normY = 0.08 + ((val - sMin) / (sMax - sMin)) * 0.84;
        }
      } else {
        normY = Math.max(0, Math.min(1, val / globalMax));
      }
      const y = padT + plotH - normY * plotH;
      return { x, y, val, date: p.date };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(" ");

    return { ...cfg, coords, linePath, sMin, sMax };
  });

  const activeIdx =
    hoverIdx !== null && dailyPoints[hoverIdx] ? hoverIdx : dailyPoints.length - 1;
  const activePoint = dailyPoints[activeIdx];

  // X-axis tick indices (start, middle, end, or every few days)
  const xTickIndices =
    dailyPoints.length <= 7
      ? dailyPoints.map((_, i) => i)
      : Array.from(
          new Set([
            0,
            Math.floor((dailyPoints.length - 1) * 0.25),
            Math.floor((dailyPoints.length - 1) * 0.5),
            Math.floor((dailyPoints.length - 1) * 0.75),
            dailyPoints.length - 1,
          ])
        );

  return (
    <div className="space-y-2">
      {/* Detail Keterangan Harian */}
      {activePoint && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px]">
          <span className="font-bold text-slate-700">
            Tanggal {formatShortDate(activePoint.date)}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {visibleSeries.views && (
              <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                <span className="w-2 h-2 rounded-full bg-emerald-600" />
                {formatCompact(activePoint.views)} views
              </span>
            )}
            {visibleSeries.followers && (
              <span className="inline-flex items-center gap-1 font-bold text-sky-700">
                <span className="w-2 h-2 rounded-full bg-sky-600" />
                {formatCompact(activePoint.followers)} followers
              </span>
            )}
            {visibleSeries.likes && (
              <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                <span className="w-2 h-2 rounded-full bg-rose-600" />
                {formatCompact(activePoint.likes)} likes
              </span>
            )}
          </div>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[170px] overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {[0, 0.5, 1].map((ratio) => {
          const gy = padT + plotH * ratio;
          const labelVal = Math.round(globalMax * (1 - ratio));
          const tickText = normalizeScale
            ? ratio === 0
              ? "Tinggi"
              : ratio === 0.5
              ? "Sedang"
              : "Rendah"
            : formatCompact(labelVal);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={gy}
                x2={width - padR}
                y2={gy}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={padL - 5}
                y={gy + 3}
                textAnchor="end"
                fontSize={normalizeScale ? "8" : "9"}
                fill="#94a3b8"
              >
                {tickText}
              </text>
            </g>
          );
        })}

        {/* Vertical guide line on hovered day */}
        {dailyPoints[activeIdx] && (
          <line
            x1={
              dailyPoints.length === 1
                ? padL + plotW / 2
                : padL + (activeIdx / (dailyPoints.length - 1)) * plotW
            }
            y1={padT}
            x2={
              dailyPoints.length === 1
                ? padL + plotW / 2
                : padL + (activeIdx / (dailyPoints.length - 1)) * plotW
            }
            y2={padT + plotH}
            stroke="#cbd5e1"
            strokeDasharray="2 2"
            strokeWidth="1"
          />
        )}

        {coordsBySeries.map((s) => (
          <g key={s.key}>
            {s.coords.length > 1 && (
              <path
                d={s.linePath}
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {s.coords.map((c, idx) => {
              const isActive = idx === activeIdx;
              return (
                <circle
                  key={`${s.key}-${c.date}`}
                  cx={c.x}
                  cy={c.y}
                  r={isActive ? 4.5 : 2.5}
                  fill={s.color}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              );
            })}
          </g>
        ))}

        {/* Invisible hover columns per day */}
        {dailyPoints.map((p, idx) => {
          const x =
            dailyPoints.length === 1
              ? padL + plotW / 2
              : padL + (idx / (dailyPoints.length - 1)) * plotW;
          const colW = dailyPoints.length <= 1 ? plotW : plotW / (dailyPoints.length - 1);
          return (
            <rect
              key={`hover-${p.date}`}
              x={Math.max(0, x - colW / 2)}
              y={0}
              width={colW}
              height={height}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          );
        })}

        {xTickIndices.map((idx) => {
          const p = dailyPoints[idx];
          if (!p) return null;
          const x =
            dailyPoints.length === 1
              ? padL + plotW / 2
              : padL + (idx / (dailyPoints.length - 1)) * plotW;
          return (
            <text
              key={`tick-${p.date}`}
              x={x}
              y={height - 5}
              textAnchor="middle"
              fontSize="10"
              fill={idx === activeIdx ? "#0f172a" : "#64748b"}
              fontWeight={idx === activeIdx ? "700" : "400"}
            >
              Tgl {formatDayNumber(p.date)}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export default function TiktokGrowthPanel({
  tiktokAccounts = [],
  tiktokProfileCache = {},
  onSaveTargets,
  canManageTargets = false,
  isAuditor = false,
  onAuditorLocked,
}) {
  const [range, setRange] = useState("month"); // "month" | "7d" | "30d" | "prev_month"
  const [selectedHandle, setSelectedHandle] = useState("");
  const [normalizeScale, setNormalizeScale] = useState(false);
  const [visibleSeries, setVisibleSeries] = useState({
    views: true,
    followers: true,
    likes: true,
  });

  const nowInit = useMemo(() => new Date(), []);
  const wibNowInit = useMemo(() => new Date(nowInit.getTime() + 7 * 3600000), [nowInit]);
  const currentMonthKey = `${wibNowInit.getUTCFullYear()}-${String(wibNowInit.getUTCMonth() + 1).padStart(2, "0")}`;
  const prevMonthDate = new Date(Date.UTC(wibNowInit.getUTCFullYear(), wibNowInit.getUTCMonth() - 1, 1));
  const prevMonthKey = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, "0")}`;
  const monthOptions = useMemo(() => getRecentMonthKeys(wibNowInit, 12), [wibNowInit]);

  const [compareMonthA, setCompareMonthA] = useState(currentMonthKey);
  const [compareMonthB, setCompareMonthB] = useState(prevMonthKey);
  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [targetDraft, setTargetDraft] = useState({ views: "", followers: "", videos: "" });
  const [isSavingTarget, setIsSavingTarget] = useState(false);
  const [targetSavedMsg, setTargetSavedMsg] = useState("");
  const [selectedTopVideo, setSelectedTopVideo] = useState(null);
  const [freshTopPlayUrl, setFreshTopPlayUrl] = useState("");

  useEffect(() => {
    setFreshTopPlayUrl("");
    const targetUrl = selectedTopVideo?.tiktokUrl;
    if (!targetUrl) return;
    let cancelled = false;
    fetch(`/api/tiktok-video?url=${encodeURIComponent(targetUrl)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data?.ok && data?.playUrl) {
          setFreshTopPlayUrl(data.playUrl);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedTopVideo?.tiktokUrl]);

  const toggleSeries = (key) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.views && !next.followers && !next.likes) return prev;
      return next;
    });
  };

  const accountCards = useMemo(() => {
    const now = new Date();
    const wibNowMs = now.getTime() + 7 * 3600000;
    const wibNow = new Date(wibNowMs);
    const startOfMonthMs =
      Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth(), 1) - 7 * 3600000;
    const startOfPrevMonthMs =
      Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth() - 1, 1) - 7 * 3600000;
    const todayWibKey = toWibDateKey(now.getTime());

    const inRange = (ms) => {
      if (!ms) return true;
      if (range === "month") return ms >= startOfMonthMs;
      if (range === "7d") return now.getTime() - ms <= 7 * 86400000;
      if (range === "30d") return now.getTime() - ms <= 30 * 86400000;
      if (range === "prev_month") return ms >= startOfPrevMonthMs && ms < startOfMonthMs;
      return true;
    };

    return (Array.isArray(tiktokAccounts) ? tiktokAccounts : [])
      .map((acc) => {
        const rawName = String(acc?.accountName || acc?.tiktokAccountName || "").trim();
        const baseHandle = normalizeHandle(rawName);
        if (!baseHandle) return null;
        const cached = tiktokProfileCache[baseHandle] || {};
        const effectiveHandle = normalizeHandle(cached?.customHandle || rawName);
        const prof = cached?.profile || {};
        const videos = Array.isArray(cached?.videos) ? cached.videos : [];
        const history = Array.isArray(cached?.growthHistory) ? cached.growthHistory : [];

        // 1. Total Views & Uploaded Content Count strictly within the selected filter range
        let totalRangeViews = 0;
        let rangeVideoCount = 0;
        videos.forEach((v) => {
          const tsMs = Number(v?.createdAtSec || 0) * 1000;
          if (!tsMs || !inRange(tsMs)) return;
          totalRangeViews += Number(v?.views || 0);
          rangeVideoCount += 1;
        });

        // 2. Daily Snapshots (Views scoped to filter, Followers, Likes) from growthHistory
        const snapshotMap = new Map();
        history.forEach((h) => {
          if (!h?.date) return;
          const ms = Date.parse(`${h.date}T00:00:00+07:00`);
          if (Number.isFinite(ms) && !inRange(ms)) return;
          const scopedViews =
            range === "month"
              ? h?.monthViews !== undefined
                ? Number(h.monthViews)
                : totalRangeViews
              : range === "7d"
              ? h?.views7d !== undefined
                ? Number(h.views7d)
                : totalRangeViews
              : range === "30d"
              ? h?.views30d !== undefined
                ? Number(h.views30d)
                : totalRangeViews
              : totalRangeViews;
          snapshotMap.set(String(h.date), {
            views: scopedViews,
            followers: Number(h.followers || 0),
            likes: Number(h.likes || 0),
          });
        });

        if (cached?.lastSyncedAtMs && !snapshotMap.has(todayWibKey) && range !== "prev_month") {
          snapshotMap.set(todayWibKey, {
            views: totalRangeViews,
            followers: Number(prof.followers || 0),
            likes: Number(prof.likes || 0),
          });
        }

        // 3. Build continuous daily axis for Bulan Ini, 7 Hari, 30 Hari, and Bulan Lalu
        let dateKeys = [];
        if (range === "month") {
          const daysSoFar = wibNow.getUTCDate();
          const ym = `${wibNow.getUTCFullYear()}-${String(wibNow.getUTCMonth() + 1).padStart(
            2,
            "0"
          )}`;
          for (let d = 1; d <= daysSoFar; d += 1) {
            dateKeys.push(`${ym}-${String(d).padStart(2, "0")}`);
          }
        } else if (range === "7d" || range === "30d") {
          const spanDays = range === "7d" ? 7 : 30;
          for (let offset = spanDays - 1; offset >= 0; offset -= 1) {
            dateKeys.push(toWibDateKey(now.getTime() - offset * 86400000));
          }
        } else if (range === "prev_month") {
          const prevDate = new Date(Date.UTC(wibNow.getUTCFullYear(), wibNow.getUTCMonth(), 0));
          const daysInPrev = prevDate.getUTCDate();
          const ym = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(
            2,
            "0"
          )}`;
          for (let d = 1; d <= daysInPrev; d += 1) {
            dateKeys.push(`${ym}-${String(d).padStart(2, "0")}`);
          }
        } else {
          dateKeys = Array.from(snapshotMap.keys()).sort();
        }

        let lastKnownViews = totalRangeViews;
        let lastKnownFollowers = Number(prof.followers || 0);
        let lastKnownLikes = Number(prof.likes || 0);
        let firstSnapshotDate = "";
        let firstSnapKey = "";
        if (snapshotMap.size > 0) {
          firstSnapKey = Array.from(snapshotMap.keys()).sort()[0];
          const p = String(firstSnapKey).split("-");
          if (p.length === 3) firstSnapshotDate = `${p[2]}/${p[1]}/${p[0]}`;
          const firstSnap = snapshotMap.get(firstSnapKey);
          if (firstSnap) {
            lastKnownViews = firstSnap.views;
            lastKnownFollowers = firstSnap.followers;
            lastKnownLikes = firstSnap.likes;
          }
        }

        const effectiveDateKeys =
          snapshotMap.size === 0
            ? []
            : dateKeys.filter((k) => !firstSnapKey || k >= firstSnapKey);

        const dailyPoints = effectiveDateKeys.map((dateKey) => {
          const snap = snapshotMap.get(dateKey);
          if (snap) {
            lastKnownViews = snap.views;
            lastKnownFollowers = snap.followers;
            lastKnownLikes = snap.likes;
          }
          return {
            date: dateKey,
            views: snap ? snap.views : lastKnownViews,
            followers: snap ? snap.followers : lastKnownFollowers,
            likes: snap ? snap.likes : lastKnownLikes,
          };
        });

        return {
          baseHandle,
          effectiveHandle,
          brandName: prof.nickname || acc?.brandName || rawName,
          avatar: prof.avatar || acc?.logoUrl || "",
          followers: Number(prof.followers || 0),
          likes: Number(prof.likes || 0),
          totalRangeViews,
          rangeVideoCount,
          dailyPoints,
          snapshotCount: snapshotMap.size,
          firstSnapshotDate,
          videos,
          history,
          monthlyTargets: cached?.monthlyTargets || {},
        };
      })
      .filter(Boolean);
  }, [tiktokAccounts, tiktokProfileCache, range]);

  const activeCard =
    accountCards.find((c) => c.baseHandle === selectedHandle) ||
    accountCards[0] ||
    null;

  const activeTarget = activeCard?.monthlyTargets?.[currentMonthKey] || {
    views: 0,
    followers: 0,
    videos: 0,
  };
  const currentMonthMetrics = useMemo(
    () => (activeCard ? computeMonthMetrics(activeCard.videos, activeCard.history, currentMonthKey) : null),
    [activeCard, currentMonthKey]
  );
  const monthAMetrics = useMemo(
    () => (activeCard ? computeMonthMetrics(activeCard.videos, activeCard.history, compareMonthA) : null),
    [activeCard, compareMonthA]
  );
  const monthBMetrics = useMemo(
    () => (activeCard ? computeMonthMetrics(activeCard.videos, activeCard.history, compareMonthB) : null),
    [activeCard, compareMonthB]
  );
  const dailyEval = useMemo(
    () =>
      activeCard && currentMonthMetrics
        ? buildDailyEvaluation({
            videos: activeCard.videos,
            monthMetrics: currentMonthMetrics,
            target: activeTarget,
            wibNow: wibNowInit,
            nowMs: nowInit.getTime(),
          })
        : null,
    [activeCard, currentMonthMetrics, activeTarget, wibNowInit, nowInit]
  );

  const daysInCurrentMonth = new Date(
    Date.UTC(wibNowInit.getUTCFullYear(), wibNowInit.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const expectedPacePct = Math.round((wibNowInit.getUTCDate() / daysInCurrentMonth) * 100);

  const handleOpenEditTarget = () => {
    setTargetDraft({
      views: activeTarget.views > 0 ? String(activeTarget.views) : "",
      followers: activeTarget.followers > 0 ? String(activeTarget.followers) : "",
      videos: activeTarget.videos > 0 ? String(activeTarget.videos) : "",
    });
    setTargetSavedMsg("");
    setIsEditingTarget(true);
  };

  const handleSubmitTarget = async (e) => {
    e.preventDefault();
    if (!activeCard || !onSaveTargets) return;
    setIsSavingTarget(true);
    setTargetSavedMsg("");
    try {
      await onSaveTargets(activeCard.baseHandle, currentMonthKey, {
        views: Number(String(targetDraft.views || "0").replace(/\D/g, "")) || 0,
        followers: Number(String(targetDraft.followers || "0").replace(/\D/g, "")) || 0,
        videos: Number(String(targetDraft.videos || "0").replace(/\D/g, "")) || 0,
      });
      setIsEditingTarget(false);
      setTargetSavedMsg("Target bulanan tersimpan.");
      setTimeout(() => setTargetSavedMsg(""), 3000);
    } finally {
      setIsSavingTarget(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-sky-600" />
              Account Growth
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Grafik akumulasi pertumbuhan harian gabungan (Views, Followers, &amp; Likes) untuk masing-masing akun TikTok brand.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-start md:justify-end gap-2 md:ml-auto">
            {/* Legend Toggle Warna */}
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl gap-1">
              {[
                { key: "views", label: "Views", dot: "bg-emerald-600", icon: Eye },
                { key: "followers", label: "Followers", dot: "bg-sky-600", icon: Users },
                { key: "likes", label: "Likes", dot: "bg-rose-600", icon: Heart },
              ].map((item) => {
                const active = visibleSeries[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleSeries(item.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-400 hover:text-slate-700"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${active ? item.dot : "bg-slate-300"}`} />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl gap-1">
              <button
                type="button"
                onClick={() => setNormalizeScale(true)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  normalizeScale
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Skala Terpisah
              </button>
              <button
                type="button"
                onClick={() => setNormalizeScale(false)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  !normalizeScale
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Skala Asli
              </button>
            </div>

            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
              {[
                { id: "month", label: "Bulan Ini" },
                { id: "7d", label: "7 Hari" },
                { id: "30d", label: "30 Hari" },
                { id: "prev_month", label: "Bulan Lalu" },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    range === r.id
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {accountCards.length === 0 || !activeCard ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
          Belum ada akun TikTok tersimpan.
        </div>
      ) : (
        <>
          {/* Pilihan 5 Akun TikTok (2-3 baris di HP/tablet, 1 baris penuh di desktop) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-2">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-nowrap items-stretch gap-1.5 lg:gap-1 w-full">
              {accountCards.map((item) => {
                const isActive = item.baseHandle === activeCard.baseHandle;
                return (
                  <button
                    key={item.baseHandle}
                    type="button"
                    onClick={() => setSelectedHandle(item.baseHandle)}
                    title={`${item.brandName} (@${item.effectiveHandle})`}
                    className={`w-full lg:w-auto lg:flex-auto min-w-0 inline-flex items-center justify-center gap-1.5 px-2 lg:px-1.5 xl:px-2 py-1.5 rounded-xl transition cursor-pointer border text-left ${
                      isActive
                        ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                        : "bg-slate-50/80 hover:bg-slate-100 text-slate-800 border-slate-200"
                    }`}
                  >
                    <span
                      className={`w-5 h-5 lg:w-6 lg:h-6 rounded-full overflow-hidden flex items-center justify-center shrink-0 text-[9px] font-bold border ${
                        isActive ? "bg-slate-800 border-slate-700 text-white" : "bg-slate-200 border-slate-300/70 text-slate-600"
                      }`}
                    >
                      {item.avatar ? (
                        <img
                          src={item.avatar}
                          alt={item.brandName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        "♪"
                      )}
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span
                        style={{ fontSize: "clamp(8px, 0.62vw, 11.5px)" }}
                        className={`block font-extrabold whitespace-nowrap truncate ${
                          isActive ? "text-white" : "text-slate-900"
                        }`}
                      >
                        {item.brandName}
                      </span>
                      <span
                        style={{ fontSize: "clamp(7px, 0.54vw, 10px)" }}
                        className={`block font-medium whitespace-nowrap truncate mt-0.5 ${
                          isActive ? "text-slate-300" : "text-slate-500"
                        }`}
                      >
                        @{item.effectiveHandle}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            {[activeCard].map((card) => (
              <div
                key={card.baseHandle}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
              >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden border border-slate-200">
                    {card.avatar ? (
                      <img src={card.avatar} alt={card.brandName} className="w-full h-full object-cover" />
                    ) : (
                      "♪"
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">{card.brandName}</h3>
                    <p className="text-xs text-slate-500 truncate">@{card.effectiveHandle}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                  <div className="text-[10px] text-amber-800 font-semibold">Konten Upload</div>
                  <div className="text-sm font-bold text-amber-950">
                    <AnimatedNumber value={card.rangeVideoCount} />
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                  <div className="text-[10px] text-emerald-700 font-semibold">Views (Filter)</div>
                  <div className="text-sm font-bold text-emerald-900">
                    <AnimatedNumber value={card.totalRangeViews} />
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200/80">
                  <div className="text-[10px] text-sky-700 font-semibold">Followers</div>
                  <div className="text-sm font-bold text-sky-900">
                    <AnimatedNumber value={card.followers} />
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200/80">
                  <div className="text-[10px] text-rose-700 font-semibold">Total Likes</div>
                  <div className="text-sm font-bold text-rose-900">
                    <AnimatedNumber value={card.likes} />
                  </div>
                </div>
              </div>

              <MultiGrowthChart
                dailyPoints={card.dailyPoints}
                visibleSeries={visibleSeries}
                normalizeScale={normalizeScale}
              />

              {card.snapshotCount <= 1 ? (
                <p className="text-[10.5px] text-slate-400">
                  Grafik mencatat snapshot total <strong>Views</strong>, <strong>Followers</strong>, &amp; <strong>Likes</strong> akun per hari. Baru ada {card.snapshotCount} snapshot sejak{" "}
                  <strong>{card.firstSnapshotDate || "-"}</strong> — pergerakan harian otomatis terlihat mulai sync berikutnya.
                </p>
              ) : range !== "month" ? (
                <p className="text-[10.5px] text-slate-400">
                  Catatan: snapshot harian per filter <strong>7 Hari</strong> &amp; <strong>30 Hari</strong> mulai terekam pada setiap sync berikutnya. Angka di atas grafik tetap akurat menampilkan nilai asli.
                </p>
              ) : null}
            </div>
          ))}

          {/* 1. Target Bulanan & Progress Bar (Diisi Manual oleh BM) */}
          {activeCard && currentMonthMetrics && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Target className="w-4 h-4 text-sky-600" />
                    Target Bulanan — {formatMonthLabel(currentMonthKey)}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Laju waktu bulan ini: <strong>{expectedPacePct}%</strong> (hari ke-{wibNowInit.getUTCDate()} dari {daysInCurrentMonth}).
                    {activeTarget.updatedBy ? ` Terakhir diubah oleh ${activeTarget.updatedBy}.` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {targetSavedMsg && (
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                      {targetSavedMsg}
                    </span>
                  )}
                  {canManageTargets && !isEditingTarget && (
                    <button
                      type="button"
                      disabled={isAuditor}
                      onClick={() => {
                        if (isAuditor) {
                          if (typeof onAuditorLocked === "function") onAuditorLocked();
                          return;
                        }
                        handleOpenEditTarget();
                      }}
                      title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold ${
                        isAuditor ? "cursor-not-allowed" : "hover:bg-slate-800 cursor-pointer"
                      }`}
                    >
                      {isAuditor ? <Lock className="w-3 h-3" /> : <Pencil className="w-3 h-3" />} Edit Target
                    </button>
                  )}
                </div>
              </div>

              {isEditingTarget && canManageTargets && (
                <form
                  onSubmit={handleSubmitTarget}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
                >
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-1">Target Views</label>
                    <input
                      type="number"
                      min="0"
                      placeholder="50000"
                      value={targetDraft.views}
                      onChange={(e) => setTargetDraft((prev) => ({ ...prev, views: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-1">Target Followers Baru</label>
                    <input
                      type="number"
                      min="0"
                      placeholder="300"
                      value={targetDraft.followers}
                      onChange={(e) => setTargetDraft((prev) => ({ ...prev, followers: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-600 mb-1">Target Video / Bulan</label>
                    <input
                      type="number"
                      min="0"
                      placeholder="60"
                      value={targetDraft.videos}
                      onChange={(e) => setTargetDraft((prev) => ({ ...prev, videos: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isSavingTarget}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                    >
                      {isSavingTarget ? "Menyimpan..." : "Simpan"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingTarget(false)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    label: "Views Bulan Ini",
                    actual: currentMonthMetrics.views,
                    target: activeTarget.views,
                    barColor: "bg-emerald-500",
                    prefix: "",
                  },
                  {
                    label: "Followers Baru",
                    actual: currentMonthMetrics.followersDelta,
                    target: activeTarget.followers,
                    barColor: "bg-sky-500",
                    prefix: currentMonthMetrics.followersDelta >= 0 ? "+" : "",
                  },
                  {
                    label: "Video Di-upload",
                    actual: currentMonthMetrics.videosCount,
                    target: activeTarget.videos,
                    barColor: "bg-amber-500",
                    prefix: "",
                  },
                ].map((item) => {
                  const pct = item.target > 0 ? Math.min(100, Math.round((Math.max(0, item.actual) / item.target) * 100)) : 0;
                  const realPct = item.target > 0 ? Math.round((Math.max(0, item.actual) / item.target) * 100) : 0;
                  const isOnTrack = item.target > 0 && realPct >= expectedPacePct;
                  const isClose = item.target > 0 && realPct >= Math.max(0, expectedPacePct - 15) && !isOnTrack;
                  return (
                    <div key={item.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700">{item.label}</span>
                        {item.target > 0 ? (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              isOnTrack
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : isClose
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-rose-50 text-rose-700 border-rose-200"
                            }`}
                          >
                            {isOnTrack ? "On-Track" : isClose ? "Perlu Dikejar" : "Tertinggal"}
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-400">Belum diset</span>
                        )}
                      </div>
                      <div className="text-xs font-extrabold text-slate-900">
                        {item.prefix}
                        {formatCompact(item.actual)}
                        {item.target > 0 && (
                          <span className="text-slate-400 font-semibold"> / {formatCompact(item.target)} ({realPct}%)</span>
                        )}
                      </div>
                      <div className="relative w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${item.barColor}`}
                          style={{ width: `${pct}%` }}
                        />
                        {item.target > 0 && (
                          <span
                            title={`Laju ideal hari ini (${expectedPacePct}%)`}
                            className="absolute top-0 bottom-0 w-0.5 bg-slate-900/50"
                            style={{ left: `${Math.min(99, expectedPacePct)}%` }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. Komparasi Antar Bulan (MoM) + Metrik Efisiensi */}
          {activeCard && monthAMetrics && monthBMetrics && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Komparasi Antar Bulan &amp; Efisiensi Konten</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Bandingkan performa dua bulan menggunakan data snapshot &amp; video yang tersimpan.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <select
                    value={compareMonthA}
                    onChange={(e) => setCompareMonthA(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                  >
                    {monthOptions.map((mk) => (
                      <option key={mk} value={mk}>{formatMonthLabel(mk)}</option>
                    ))}
                  </select>
                  <span className="text-slate-400 font-bold">vs</span>
                  <select
                    value={compareMonthB}
                    onChange={(e) => setCompareMonthB(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                  >
                    {monthOptions.map((mk) => (
                      <option key={mk} value={mk}>{formatMonthLabel(mk)}</option>
                    ))}
                  </select>
                </div>
              </div>

              {monthBMetrics.snapshotCount === 0 && monthBMetrics.videosCount === 0 && (
                <div className="text-[11px] text-amber-800 bg-amber-50/90 border border-amber-200 rounded-xl px-3 py-2">
                  Data snapshot untuk <strong>{formatMonthLabel(compareMonthB)}</strong> belum tersedia atau belum penuh (tracking harian mulai tercatat sejak Desember 2026).
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  { label: "Views", a: monthAMetrics.views, b: monthBMetrics.views },
                  { label: "Konten Upload", a: monthAMetrics.videosCount, b: monthBMetrics.videosCount },
                  { label: "Followers Baru", a: monthAMetrics.followersDelta, b: monthBMetrics.followersDelta },
                  { label: "Total Likes (Video)", a: monthAMetrics.likes, b: monthBMetrics.likes },
                ].map((row) => {
                  const badge = getDeltaBadge(row.a, row.b);
                  return (
                    <div key={row.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10.5px] font-bold text-slate-600">{row.label}</span>
                        <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full border ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-sm font-extrabold text-slate-900">{formatCompact(row.a)}</div>
                      <div className="text-[10.5px] text-slate-500">
                        {formatMonthLabel(compareMonthB)}: <strong>{formatCompact(row.b)}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                  <div className="text-[10px] font-semibold text-emerald-700">Avg Views / Video</div>
                  <div className="text-sm font-bold text-emerald-950">{formatCompact(monthAMetrics.avgViewsPerVideo)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200/80">
                  <div className="text-[10px] font-semibold text-sky-700">Engagement Rate</div>
                  <div className="text-sm font-bold text-sky-950">{monthAMetrics.engagementRate.toFixed(2)}%</div>
                </div>
                <div className="p-2.5 rounded-xl bg-violet-50/70 border border-violet-200/80">
                  <div className="text-[10px] font-semibold text-violet-700">Save + Share Rate</div>
                  <div className="text-sm font-bold text-violet-950">{monthAMetrics.saveShareRate.toFixed(2)}%</div>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                  <div className="text-[10px] font-semibold text-amber-800">Rasio Keranjang</div>
                  <div className="text-sm font-bold text-amber-950">{monthAMetrics.yellowBasketPct}% ({monthAMetrics.yellowBasketCount}/{monthAMetrics.videosCount})</div>
                </div>
              </div>
            </div>
          )}

          {/* 3. Top 3 Video Pendorong Growth Bulan Ini */}
          {activeCard && (() => {
            const topVideos = (Array.isArray(activeCard.videos) ? activeCard.videos : [])
              .filter((v) => {
                const tsMs = Number(v?.createdAtSec || 0) * 1000;
                return tsMs > 0 && getMonthKeyFromMs(tsMs) === compareMonthA;
              })
              .sort((a, b) => Number(b?.views || 0) - Number(a?.views || 0))
              .slice(0, 3);

            return (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-amber-500" />
                      Top 3 Video Pendorong Growth — {formatMonthLabel(compareMonthA)}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Video dengan views tertinggi pada bulan terpilih — jadikan patokan topik &amp; hook untuk produksi berikutnya.
                    </p>
                  </div>
                </div>

                {topVideos.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
                    Belum ada data video pada bulan {formatMonthLabel(compareMonthA)}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {topVideos.map((vid, idx) => {
                      const videoUrl =
                        vid.shareUrl ||
                        vid.url ||
                        (vid.id ? `https://www.tiktok.com/@${activeCard.effectiveHandle}/video/${vid.id}` : "");
                      return (
                        <button
                          key={vid.id || idx}
                          type="button"
                          onClick={() =>
                            setSelectedTopVideo({
                              ...vid,
                              rank: idx + 1,
                              accountHandle: activeCard.effectiveHandle,
                              brandName: activeCard.brandName,
                              tiktokUrl: videoUrl,
                            })
                          }
                          className={`w-full text-left rounded-xl border p-2.5 flex gap-3 items-start transition cursor-pointer hover:shadow-sm ${
                            vid.hasYellowBasket
                              ? "bg-amber-50/75 border-amber-300/80 hover:border-amber-400"
                              : "bg-slate-50 border-slate-200/80 hover:border-sky-400"
                          }`}
                        >
                          <div className="relative w-16 aspect-[9/16] rounded-lg overflow-hidden bg-slate-900 shrink-0">
                            {vid.cover ? (
                              <img
                                src={vid.cover}
                                alt={vid.title || "Video TikTok"}
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-white/70">
                                <Play className="w-4 h-4 fill-white/70" />
                              </div>
                            )}
                            <span
                              className={`absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shadow-xs ${
                                idx === 0
                                  ? "bg-amber-400 text-slate-950"
                                  : idx === 1
                                  ? "bg-slate-200 text-slate-900"
                                  : "bg-orange-200 text-orange-950"
                              }`}
                            >
                              #{idx + 1}
                            </span>
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <p className="text-[11px] font-bold text-slate-900 line-clamp-2 leading-snug">
                              {vid.title || "(Tanpa caption)"}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {vid.hasYellowBasket ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/90 text-slate-950 text-[9.5px] font-extrabold">
                                  <ShoppingBag className="w-2.5 h-2.5" /> Keranjang
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[9.5px] font-bold">
                                  Organik
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-600 pt-0.5">
                              <span>Views: <strong className="text-slate-900">{formatCompact(vid.views)}</strong></span>
                              <span>Likes: <strong className="text-slate-900">{formatCompact(vid.likes)}</strong></span>
                              <span>Save: <strong className="text-slate-900">{formatCompact(vid.saves)}</strong></span>
                              <span>Share: <strong className="text-slate-900">{formatCompact(vid.shares)}</strong></span>
                            </div>
                            <div className="text-[10px] font-bold text-sky-700 pt-1">
                              Klik untuk preview &amp; detail →
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 3B. Top 3 Video Pendorong Penjualan (Keranjang Kuning) */}
          {activeCard && (() => {
            const topSalesVideos = (Array.isArray(activeCard.videos) ? activeCard.videos : [])
              .filter((v) => {
                const tsMs = Number(v?.createdAtSec || 0) * 1000;
                return Boolean(v?.hasYellowBasket) && tsMs > 0 && getMonthKeyFromMs(tsMs) === compareMonthA;
              })
              .sort((a, b) => Number(b?.views || 0) - Number(a?.views || 0))
              .slice(0, 3);

            return (
              <div className="bg-white rounded-2xl border border-amber-300/80 p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-amber-500" />
                      Top 3 Video Pendorong Penjualan (Keranjang Kuning) — {formatMonthLabel(compareMonthA)}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Video berkeranjang kuning dengan jangkauan tertinggi bulan ini — evaluasi formula closing &amp; buat variasi baru.
                    </p>
                  </div>
                </div>

                {topSalesVideos.length === 0 ? (
                  <div className="rounded-xl bg-amber-50/70 border border-dashed border-amber-300 px-4 py-6 text-center text-xs text-amber-900">
                    Belum ada video dengan <strong>Keranjang Kuning</strong> pada bulan {formatMonthLabel(compareMonthA)}. Jadwalkan minimal 2–3 konten demo/testimoni berkeranjang per minggu untuk mendorong closing.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {topSalesVideos.map((vid, idx) => {
                      const videoUrl =
                        vid.shareUrl ||
                        vid.url ||
                        (vid.id ? `https://www.tiktok.com/@${activeCard.effectiveHandle}/video/${vid.id}` : "");
                      return (
                        <button
                          key={vid.id || idx}
                          type="button"
                          onClick={() =>
                            setSelectedTopVideo({
                              ...vid,
                              rank: idx + 1,
                              accountHandle: activeCard.effectiveHandle,
                              brandName: activeCard.brandName,
                              tiktokUrl: videoUrl,
                              isSalesTop: true,
                            })
                          }
                          className="w-full text-left rounded-xl border p-2.5 flex gap-3 items-start transition cursor-pointer hover:shadow-sm bg-amber-50/75 border-amber-300/80 hover:border-amber-400"
                        >
                          <div className="relative w-16 aspect-[9/16] rounded-lg overflow-hidden bg-slate-900 shrink-0">
                            {vid.cover ? (
                              <img
                                src={vid.cover}
                                alt={vid.title || "Video TikTok"}
                                loading="lazy"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-white/70">
                                <Play className="w-4 h-4 fill-white/70" />
                              </div>
                            )}
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shadow-xs bg-amber-400 text-slate-950">
                              #{idx + 1}
                            </span>
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <p className="text-[11px] font-bold text-slate-900 line-clamp-2 leading-snug">
                              {vid.title || "(Tanpa caption)"}
                            </p>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/90 text-slate-950 text-[9.5px] font-extrabold">
                              <ShoppingBag className="w-2.5 h-2.5" /> Keranjang Kuning
                            </span>
                            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-600 pt-0.5">
                              <span>Views: <strong className="text-slate-900">{formatCompact(vid.views)}</strong></span>
                              <span>Likes: <strong className="text-slate-900">{formatCompact(vid.likes)}</strong></span>
                              <span>Save: <strong className="text-slate-900">{formatCompact(vid.saves)}</strong></span>
                              <span>Share: <strong className="text-slate-900">{formatCompact(vid.shares)}</strong></span>
                            </div>
                            <div className="text-[10px] font-bold text-amber-800 pt-1">
                              Klik untuk preview &amp; detail →
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 4. Masukan & Arahan Perkembangan Akun Otomatis (Evaluasi Harian 10:00 WIB) */}
          {activeCard && dailyEval && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    Masukan &amp; Arahan Akun (@{activeCard.effectiveHandle})
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 leading-snug">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>Evaluasi otomatis harian:</span>
                    <strong className="text-slate-700">{dailyEval.evalStamp}</strong>
                    <span>(dibaca dari data tersimpan)</span>
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border ${dailyEval.statusClass}`}>
                  {dailyEval.statusLabel === "Sangat Baik" ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : dailyEval.statusLabel === "Butuh Dorongan" || dailyEval.statusLabel === "Perlu Perhatian" ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : null}
                  {dailyEval.statusLabel}
                </span>
              </div>

              <ul className="space-y-2">
                {dailyEval.bullets.map((tip, i) => (
                  <li
                    key={i}
                    className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed flex items-start gap-2.5"
                  >
                    <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        </>
      )}

      {/* Modal Preview & Detail Top Video */}
      {selectedTopVideo && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-start lg:items-center justify-center p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar"
          onClick={() => setSelectedTopVideo(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full p-5 shadow-2xl space-y-4 shrink-0 lg:max-h-[90vh] lg:overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-sky-700">
                  #{selectedTopVideo.rank} Top Growth · @{selectedTopVideo.accountHandle} · {selectedTopVideo.brandName}
                </span>
                <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                  {selectedTopVideo.title || "Video TikTok"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTopVideo(null)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
              <div className="sm:col-span-7 flex justify-center">
                <CompactVerticalVideoBox
                  key={`${selectedTopVideo.id || selectedTopVideo.rank}-${freshTopPlayUrl ? "fresh" : "init"}`}
                  previewUrl={freshTopPlayUrl || selectedTopVideo.playUrl || selectedTopVideo.tiktokUrl}
                  title={selectedTopVideo.title}
                  platform="TikTok"
                  size="xl"
                  autoPlay
                />
              </div>
              <div className="sm:col-span-5 space-y-3">
                <div className="grid grid-cols-1 gap-2 text-xs">
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Views</span>
                    <span className="text-sm font-bold text-slate-900">{formatCompact(selectedTopVideo.views || 0)}</span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Like</span>
                    <span className="text-sm font-bold text-slate-900">{formatCompact(selectedTopVideo.likes || 0)}</span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Comment</span>
                    <span className="text-sm font-bold text-slate-900">{formatCompact(selectedTopVideo.comments || 0)}</span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Save (Bookmark)</span>
                    <span className="text-sm font-bold text-slate-900">{formatCompact(selectedTopVideo.saves || 0)}</span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Share</span>
                    <span className="text-sm font-bold text-slate-900">{formatCompact(selectedTopVideo.shares || 0)}</span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Keranjang Kuning</span>
                    {selectedTopVideo.hasYellowBasket ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold">
                        <ShoppingBag className="w-3 h-3" /> Pakai Keranjang
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-slate-500">Tanpa Keranjang</span>
                    )}
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Tanggal Post</span>
                    <span className="text-sm font-bold text-slate-900">
                      {selectedTopVideo.createdAtSec
                        ? formatShortDate(toWibDateKey(selectedTopVideo.createdAtSec * 1000))
                        : "-"}
                    </span>
                  </div>
                </div>

                {selectedTopVideo.tiktokUrl && (
                  <a
                    href={selectedTopVideo.tiktokUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
                  >
                    Buka Video di TikTok <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
