import React, { useMemo, useState } from "react";
import { Eye, Heart, TrendingUp, Users } from "lucide-react";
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
}) {
  const [range, setRange] = useState("month"); // "month" | "7d" | "30d" | "prev_month"
  const [selectedHandle, setSelectedHandle] = useState("");
  const [normalizeScale, setNormalizeScale] = useState(false);
  const [visibleSeries, setVisibleSeries] = useState({
    views: true,
    followers: true,
    likes: true,
  });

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
        };
      })
      .filter(Boolean);
  }, [tiktokAccounts, tiktokProfileCache, range]);

  const activeCard =
    accountCards.find((c) => c.baseHandle === selectedHandle) ||
    accountCards[0] ||
    null;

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

          <div className="flex flex-wrap items-center justify-end gap-2 md:ml-auto">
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
          {/* Pilihan 5 Akun TikTok (1 baris penuh tanpa scroll) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-2">
            <div className="flex flex-nowrap items-stretch gap-1 w-full">
              {accountCards.map((item) => {
                const isActive = item.baseHandle === activeCard.baseHandle;
                return (
                  <button
                    key={item.baseHandle}
                    type="button"
                    onClick={() => setSelectedHandle(item.baseHandle)}
                    title={`${item.brandName} (@${item.effectiveHandle})`}
                    className={`flex-auto min-w-0 inline-flex items-center justify-center gap-1.5 px-1.5 xl:px-2 py-1.5 rounded-xl transition cursor-pointer border text-left ${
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
        </div>
        </>
      )}
    </div>
  );
}
