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

function GrowthAreaChart({ points = [], color = "#0284c7", unitLabel = "" }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!Array.isArray(points) || points.length === 0) {
    return (
      <div className="h-[150px] rounded-xl bg-slate-50 border border-dashed border-slate-200 flex items-center justify-center text-xs text-slate-400">
        Belum ada data grafik untuk periode ini.
      </div>
    );
  }

  const width = 420;
  const height = 150;
  const padL = 12;
  const padR = 12;
  const padT = 18;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = points.map((p) => Number(p.value || 0));
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = maxVal - minVal;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padL + plotW / 2
        : padL + (idx / (points.length - 1)) * plotW;
    const normY = span === 0 ? 0.5 : (Number(p.value || 0) - minVal) / span;
    const y = padT + plotH - normY * plotH;
    return { x, y, ...p };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";

  const activePoint =
    hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[coords.length - 1];
  const gradId = `grad-${color.replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] px-1">
        <span className="text-slate-500">
          {activePoint ? `Tanggal: ${formatShortDate(activePoint.label)}` : ""}
        </span>
        <span className="font-bold text-slate-900">
          {activePoint ? `${formatCompact(activePoint.value)} ${unitLabel}` : ""}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[150px] overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.26" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((ratio) => {
          const gy = padT + plotH * ratio;
          return (
            <line
              key={ratio}
              x1={padL}
              y1={gy}
              x2={width - padR}
              y2={gy}
              stroke="#e2e8f0"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          );
        })}

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c, idx) => {
          const isHovered = hoverIdx === idx || (hoverIdx === null && idx === coords.length - 1);
          return (
            <g key={c.label || idx}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isHovered ? 4.5 : 2.8}
                fill={isHovered ? "#0f172a" : color}
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <circle
                cx={c.x}
                cy={c.y}
                r={12}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}

        {coords.length >= 1 && (
          <>
            <text
              x={coords[0].x}
              y={height - 4}
              textAnchor={coords.length === 1 ? "middle" : "start"}
              fontSize="10"
              fill="#64748b"
            >
              {formatShortDate(coords[0].label)}
            </text>
            {coords.length > 1 && (
              <text
                x={coords[coords.length - 1].x}
                y={height - 4}
                textAnchor="end"
                fontSize="10"
                fill="#64748b"
              >
                {formatShortDate(coords[coords.length - 1].label)}
              </text>
            )}
          </>
        )}
      </svg>
    </div>
  );
}

export default function TiktokGrowthPanel({
  tiktokAccounts = [],
  tiktokProfileCache = {},
}) {
  const [metric, setMetric] = useState("views"); // "views" | "followers" | "likes"
  const [range, setRange] = useState("30d"); // "month" | "30d" | "90d" | "all"

  const accountCards = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const startOfMonthMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const inRange = (ms) => {
      if (range === "all" || !ms) return true;
      if (range === "month") return ms >= startOfMonthMs;
      if (range === "30d") return nowMs - ms <= 30 * 86400000;
      if (range === "90d") return nowMs - ms <= 90 * 86400000;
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

        // Build Views cumulative curve from synced videos in range
        const dailyViewsMap = new Map();
        let totalRangeViews = 0;
        videos.forEach((v) => {
          const tsMs = Number(v?.createdAtSec || 0) * 1000;
          if (!tsMs || !inRange(tsMs)) return;
          const dateKey = toWibDateKey(tsMs);
          const vViews = Number(v?.views || 0);
          totalRangeViews += vViews;
          dailyViewsMap.set(dateKey, (dailyViewsMap.get(dateKey) || 0) + vViews);
        });

        const sortedViewDates = Array.from(dailyViewsMap.keys()).sort();
        let runningViews = 0;
        const viewsSeries = sortedViewDates.map((d) => {
          runningViews += dailyViewsMap.get(d) || 0;
          return { label: d, value: runningViews };
        });

        // Build Followers & Likes curves from growthHistory snapshots
        const filteredHistory = history
          .filter((h) => {
            if (!h?.date) return false;
            const ms = Date.parse(`${h.date}T00:00:00+07:00`);
            return Number.isFinite(ms) ? inRange(ms) : true;
          })
          .sort((a, b) => String(a.date).localeCompare(String(b.date)));

        const effectiveHistory =
          filteredHistory.length > 0
            ? filteredHistory
            : cached?.lastSyncedAtMs
            ? [
                {
                  date: toWibDateKey(cached.lastSyncedAtMs),
                  followers: Number(prof.followers || 0),
                  likes: Number(prof.likes || 0),
                },
              ]
            : [];

        const followersSeries = effectiveHistory.map((h) => ({
          label: h.date,
          value: Number(h.followers || 0),
        }));
        const likesSeries = effectiveHistory.map((h) => ({
          label: h.date,
          value: Number(h.likes || 0),
        }));

        const activeSeries =
          metric === "followers"
            ? followersSeries
            : metric === "likes"
            ? likesSeries
            : viewsSeries;

        const firstVal = activeSeries.length > 0 ? Number(activeSeries[0].value || 0) : 0;
        const lastVal =
          activeSeries.length > 0
            ? Number(activeSeries[activeSeries.length - 1].value || 0)
            : 0;
        const delta = activeSeries.length >= 2 ? lastVal - firstVal : 0;

        return {
          baseHandle,
          effectiveHandle,
          brandName: prof.nickname || acc?.brandName || rawName,
          avatar: prof.avatar || acc?.logoUrl || "",
          followers: Number(prof.followers || 0),
          likes: Number(prof.likes || 0),
          totalRangeViews,
          videoCount: videos.length,
          activeSeries,
          delta,
          snapshotCount: effectiveHistory.length,
        };
      })
      .filter(Boolean);
  }, [tiktokAccounts, tiktokProfileCache, metric, range]);

  const metricCfg =
    metric === "followers"
      ? { color: "#0284c7", unit: "followers" }
      : metric === "likes"
      ? { color: "#e11d48", unit: "likes" }
      : { color: "#059669", unit: "views" };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-sky-600" />
              TikTok Account Growth
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau grafik pertumbuhan Views, Followers, dan Likes untuk masing-masing akun TikTok brand.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
              {[
                { id: "views", label: "Views", icon: Eye },
                { id: "followers", label: "Followers", icon: Users },
                { id: "likes", label: "Likes", icon: Heart },
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetric(m.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      metric === m.id
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
              {[
                { id: "month", label: "Bulan Ini" },
                { id: "30d", label: "30 Hari" },
                { id: "90d", label: "3 Bulan" },
                { id: "all", label: "Semua" },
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

      {accountCards.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
          Belum ada akun TikTok tersimpan.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {accountCards.map((card) => (
            <div
              key={card.baseHandle}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3"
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

                {card.delta !== 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                      card.delta > 0
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-rose-50 text-rose-700 border border-rose-200"
                    }`}
                  >
                    {card.delta > 0 ? `+${formatCompact(card.delta)}` : formatCompact(card.delta)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[10px] text-slate-500">Followers</div>
                  <div className="text-sm font-bold text-slate-900">
                    <AnimatedNumber value={card.followers} />
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[10px] text-slate-500">Total Likes</div>
                  <div className="text-sm font-bold text-slate-900">
                    <AnimatedNumber value={card.likes} />
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[10px] text-slate-500">Views (Filter)</div>
                  <div className="text-sm font-bold text-sky-700">
                    <AnimatedNumber value={card.totalRangeViews} />
                  </div>
                </div>
              </div>

              <GrowthAreaChart
                points={card.activeSeries}
                color={metricCfg.color}
                unitLabel={metricCfg.unit}
              />

              {(metric === "followers" || metric === "likes") && card.snapshotCount <= 1 && (
                <p className="text-[10.5px] text-slate-400">
                  Baru ada {card.snapshotCount} snapshot harian tersimpan. Grafik harian akan otomatis terisi setiap kali sync harian berjalan.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
