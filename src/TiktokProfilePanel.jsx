import React, { useState } from "react";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  MessageCircle,
  Pencil,
  Play,
  RefreshCw,
  Share2,
  ShoppingBag,
  Smartphone,
} from "lucide-react";
import { CompactVerticalVideoBox } from "./AnalyticsPanel.jsx";
import AnimatedNumber from "./AnimatedNumber.jsx";

function formatCompactNumber(num) {
  const n = Number(num || 0);
  if (!Number.isFinite(n)) return "0";
  return Math.round(n).toLocaleString("id-ID");
}

function formatDateIdFromMs(ms) {
  const n = Number(ms || 0);
  if (!Number.isFinite(n) || n <= 0) return "-";
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) return "-";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function normalizeHandle(raw) {
  const s = String(raw || "").trim();
  const urlMatch = s.match(/tiktok\.com\/@([a-zA-Z0-9._]+)/i);
  const extracted = urlMatch ? urlMatch[1] : s;
  return extracted.replace(/^@+/, "").replace(/[^a-zA-Z0-9._]/g, "").toLowerCase();
}

export default function TiktokProfilePanel({
  tiktokAccounts = [],
  tiktokProfileCache = {},
  syncingTiktokAccount = "",
  tiktokSyncError = "",
  onSyncTiktokProfile,
  onSaveCustomHandle,
  canManageSync = false,
}) {
  const [selectedProfileHandle, setSelectedProfileHandle] = useState("");
  const [profileVideoDetail, setProfileVideoDetail] = useState(null);
  const [editingHandleFor, setEditingHandleFor] = useState("");
  const [handleDraft, setHandleDraft] = useState("");
  const [failedImages, setFailedImages] = useState({});
  const markImageFailed = (src) => {
    if (!src) return;
    setFailedImages((prev) => (prev[src] ? prev : { ...prev, [src]: true }));
  };

  const accounts = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
  const normalizedAccounts = accounts
    .map((acc) => {
      const rawName = String(acc?.accountName || acc?.tiktokAccountName || "").trim();
      const baseHandle = normalizeHandle(rawName);
      const cached = baseHandle ? tiktokProfileCache[baseHandle] || null : null;
      const effectiveHandle = normalizeHandle(cached?.customHandle || rawName);
      return { acc, rawName, baseHandle, effectiveHandle, cached };
    })
    .filter((item) => item.baseHandle);

  const activeItem =
    normalizedAccounts.find((item) => item.baseHandle === selectedProfileHandle) ||
    normalizedAccounts[0] ||
    null;

  const activeBaseHandle = activeItem?.baseHandle || "";
  const activeHandle = activeItem?.effectiveHandle || activeBaseHandle;
  const cached = activeItem?.cached || null;
  const prof = cached?.profile || {};
  const videos = Array.isArray(cached?.videos) ? cached.videos : [];
  const isSyncing = Boolean(
    activeBaseHandle &&
      (syncingTiktokAccount === activeBaseHandle || syncingTiktokAccount === activeHandle)
  );
  const displayAvatar = prof.avatar || activeItem?.acc?.logoUrl || "";
  const displayName =
    prof.nickname || activeItem?.acc?.brandName || activeItem?.rawName || "-";

  const todayWibKey = (() => {
    const shifted = new Date(Date.now() + 7 * 3600000);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const d = String(shifted.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  })();
  const todayManualSyncCount =
    cached?.manualSyncDate === todayWibKey ? Number(cached?.manualSyncCount || 0) : 0;
  const maxManualSyncPerDay = 2;
  const isManualSyncLimitReached = todayManualSyncCount >= maxManualSyncPerDay;

  const handleSaveHandleSubmit = async (e) => {
    e.preventDefault();
    if (!activeItem || typeof onSaveCustomHandle !== "function") return;
    const cleaned = normalizeHandle(handleDraft);
    if (!cleaned) return;
    await onSaveCustomHandle(activeItem.acc, cleaned);
    setEditingHandleFor("");
    setHandleDraft("");
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-sky-600" />
          Profil TikTok Brand
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Mirror profil &amp; statistik publik video terbaru (Views, Like, Comment, Save, Share) dengan auto-sync setiap jam 08:00 WIB.
        </p>
      </div>

      {/* Pilihan 5 Akun TikTok */}
      <div className="bg-white rounded-2xl border border-slate-200 p-2">
        {normalizedAccounts.length === 0 ? (
          <span className="text-xs text-slate-500 px-2 py-1 inline-block">
            Belum ada akun TikTok tersimpan.
          </span>
        ) : (
          <div className="flex flex-nowrap items-stretch gap-1 w-full">
            {normalizedAccounts.map((item) => {
              const isActive = item.baseHandle === activeBaseHandle;
              const itemProf = item.cached?.profile || {};
              const itemAvatar = itemProf.avatar || item.acc?.logoUrl || "";
              const itemDisplayName =
                itemProf.nickname || item.acc?.brandName || item.rawName || item.effectiveHandle;
              return (
                <button
                  key={item.baseHandle}
                  type="button"
                  onClick={() => {
                    setSelectedProfileHandle(item.baseHandle);
                    setEditingHandleFor("");
                  }}
                  title={`${itemDisplayName} (@${item.effectiveHandle})`}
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
                    {itemAvatar && !failedImages[itemAvatar] ? (
                      <img
                        src={itemAvatar}
                        alt={itemDisplayName}
                        onError={() => markImageFailed(itemAvatar)}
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
                      {itemDisplayName}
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
        )}
      </div>

      {tiktokSyncError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium space-y-1">
          <div>{tiktokSyncError}</div>
          {String(tiktokSyncError).toLowerCase().includes("unique_id") && (
            <div className="text-[11px] text-rose-700">
              Username <strong>@{activeHandle}</strong> tidak ditemukan di TikTok. Klik tombol{" "}
              <strong>Ubah @username</strong> di bawah lalu masukkan username atau link profil TikTok yang aktif (misal{" "}
              <code>tiktok.com/@username_asli</code>).
            </div>
          )}
        </div>
      )}

      {activeItem && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-4">
          {/* Header Mirror Profil TikTok */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xl shrink-0 overflow-hidden border-2 border-slate-200">
                {displayAvatar && !failedImages[displayAvatar] ? (
                  <img
                    src={displayAvatar}
                    alt={displayName}
                    onError={() => markImageFailed(displayAvatar)}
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
                  {canManageSync && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingHandleFor(activeBaseHandle);
                        setHandleDraft(activeHandle);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                      title="Ubah @username TikTok jika berbeda dengan nama akun di aplikasi"
                    >
                      <Pencil className="w-2.5 h-2.5" /> Ubah @username
                    </button>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                    Auto-sync 08:00 WIB
                  </span>
                </div>

                {editingHandleFor === activeBaseHandle && (
                  <form onSubmit={handleSaveHandleSubmit} className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={handleDraft}
                      onChange={(e) => setHandleDraft(e.target.value)}
                      placeholder="username atau link tiktok.com/@..."
                      className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs w-56"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingHandleFor("")}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                  </form>
                )}

                <p className="text-xs text-slate-600 whitespace-pre-line">
                  {prof.bio || activeItem.acc?.brandName || "Profil publik TikTok"}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                  <span>
                    <strong className="text-slate-900">
                      <AnimatedNumber value={prof.following || 0} />
                    </strong>{" "}
                    <span className="text-slate-500">Following</span>
                  </span>
                  <span>
                    <strong className="text-slate-900">
                      <AnimatedNumber value={prof.followers || 0} />
                    </strong>{" "}
                    <span className="text-slate-500">Followers</span>
                  </span>
                  <span>
                    <strong className="text-slate-900">
                      <AnimatedNumber value={prof.likes || 0} />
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
              {canManageSync && (
                <button
                  type="button"
                  disabled={
                    isSyncing ||
                    isManualSyncLimitReached ||
                    typeof onSyncTiktokProfile !== "function"
                  }
                  title={
                    isManualSyncLimitReached
                      ? "Maksimal 2x sync manual per akun dalam sehari"
                      : `Sisa sync manual hari ini: ${maxManualSyncPerDay - todayManualSyncCount}x`
                  }
                  onClick={() => onSyncTiktokProfile(activeItem.acc, { forceFull: true })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                  {isSyncing
                    ? "Menyinkronkan..."
                    : isManualSyncLimitReached
                    ? `Batas Sync (${todayManualSyncCount}/${maxManualSyncPerDay})`
                    : `Sync Sekarang (${todayManualSyncCount}/${maxManualSyncPerDay})`}
                </button>
              )}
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
                        videoIndex: idx,
                      })
                    }
                    className="group text-left bg-white rounded-2xl border border-slate-200 hover:border-sky-400 overflow-hidden shadow-2xs hover:shadow-sm transition cursor-pointer flex flex-col"
                  >
                    <div className="relative w-full aspect-[9/16] bg-slate-900 overflow-hidden">
                      {vid.cover && !failedImages[vid.cover] ? (
                        <img
                          src={vid.cover}
                          alt={vid.title || "Video TikTok"}
                          loading="lazy"
                          onError={() => markImageFailed(vid.cover)}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-200"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 flex flex-col items-center justify-center gap-2 text-slate-400 px-3 text-center">
                          <div className="w-10 h-10 rounded-full bg-white/10 border border-white/15 flex items-center justify-center">
                            <Play className="w-4 h-4 text-white/80 fill-white/80 ml-0.5" />
                          </div>
                          <span className="text-[10px] font-semibold text-slate-300/90 leading-snug">
                            {vid.cover ? "Cover kedaluwarsa" : "Tanpa Cover"}
                          </span>
                        </div>
                      )}
                      {/* Overlay Vertikal Kanan ala TikTok Mobile */}
                      <div className="absolute right-2 bottom-9 flex flex-col items-end gap-1.5 z-10">
                        <span
                          title="Like"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-xs border border-white/15 text-white text-[10px] font-bold shadow-xs"
                        >
                          <Heart className="w-3 h-3 text-rose-400 fill-rose-400 shrink-0" />
                          <span><AnimatedNumber value={vid.likes || 0} /></span>
                        </span>
                        <span
                          title="Comment"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-xs border border-white/15 text-white text-[10px] font-bold shadow-xs"
                        >
                          <MessageCircle className="w-3 h-3 text-sky-300 shrink-0" />
                          <span><AnimatedNumber value={vid.comments || 0} /></span>
                        </span>
                        <span
                          title="Save"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-xs border border-white/15 text-white text-[10px] font-bold shadow-xs"
                        >
                          <Bookmark className="w-3 h-3 text-amber-300 shrink-0" />
                          <span><AnimatedNumber value={vid.saves || 0} /></span>
                        </span>
                        <span
                          title="Share"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-xs border border-white/15 text-white text-[10px] font-bold shadow-xs"
                        >
                          <Share2 className="w-3 h-3 text-emerald-300 shrink-0" />
                          <span><AnimatedNumber value={vid.shares || 0} /></span>
                        </span>
                        {vid.hasYellowBasket && (
                          <span
                            title="Memakai Keranjang Kuning"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/95 text-slate-950 border border-amber-200 text-[10px] font-extrabold shadow-xs"
                          >
                            <ShoppingBag className="w-3 h-3 shrink-0" />
                            <span>Keranjang</span>
                          </span>
                        )}
                      </div>

                      <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex items-center justify-between text-white text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1">
                          <Play className="w-3 h-3 fill-white" />
                          <AnimatedNumber value={vid.views || 0} />
                        </span>
                        {vid.duration > 0 && (
                          <span className="text-[10px] opacity-90">{vid.duration}s</span>
                        )}
                      </div>
                    </div>

                    <div className="p-2.5">
                      <p className="text-[11px] font-semibold text-slate-800 line-clamp-2 min-h-[2rem]">
                        {vid.title || "(Tanpa caption)"}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Detail Video Profil TikTok */}
      {profileVideoDetail && (() => {
        const currentIdx = Number.isInteger(profileVideoDetail.videoIndex)
          ? profileVideoDetail.videoIndex
          : videos.findIndex((v) => v.id && v.id === profileVideoDetail.id);
        const hasPrev = currentIdx > 0;
        const hasNext = currentIdx >= 0 && currentIdx < videos.length - 1;
        const goToVideo = (nextIdx) => {
          const target = videos[nextIdx];
          if (!target) return;
          setProfileVideoDetail({
            ...target,
            accountHandle: activeHandle,
            brandName: displayName,
            videoIndex: nextIdx,
          });
        };

        return (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setProfileVideoDetail(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-sky-700">
                  @{profileVideoDetail.accountHandle} · {profileVideoDetail.brandName}
                  {currentIdx >= 0 ? ` · Video ${currentIdx + 1}/${videos.length}` : ""}
                </span>
                <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                  {profileVideoDetail.title || "Video TikTok"}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={!hasPrev}
                  onClick={() => goToVideo(currentIdx - 1)}
                  title="Video sebelumnya"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sebelumnya</span>
                </button>
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={() => goToVideo(currentIdx + 1)}
                  title="Video sesudahnya"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <span className="hidden sm:inline">Sesudahnya</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setProfileVideoDetail(null)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
              <div className="sm:col-span-7 flex justify-center">
                <CompactVerticalVideoBox
                  key={profileVideoDetail.id || currentIdx}
                  previewUrl={profileVideoDetail.playUrl || profileVideoDetail.tiktokUrl}
                  title={profileVideoDetail.title}
                  platform="TikTok"
                  size="xl"
                  autoPlay
                />
              </div>
              <div className="sm:col-span-5 space-y-3">
                <div className="grid grid-cols-1 gap-2 text-xs">
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Views</span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatCompactNumber(profileVideoDetail.views || 0)}
                    </span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Like</span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatCompactNumber(profileVideoDetail.likes || 0)}
                    </span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Comment</span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatCompactNumber(profileVideoDetail.comments || 0)}
                    </span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Save (Bookmark)</span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatCompactNumber(profileVideoDetail.saves || 0)}
                    </span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Share</span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatCompactNumber(profileVideoDetail.shares || 0)}
                    </span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">Keranjang Kuning</span>
                    {profileVideoDetail.hasYellowBasket ? (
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
                      {profileVideoDetail.createdAtSec
                        ? formatDateIdFromMs(profileVideoDetail.createdAtSec * 1000)
                        : "-"}
                    </span>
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
        );
      })()}
    </div>
  );
}
