import React, { useEffect, useState } from "react";
import { X, Download, CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";

const PROMO_STORAGE_KEY = "cf_app_promo_last_date";

const PLATFORMS = [
  {
    id: "android",
    topLabel: "Download for",
    title: "Android (.apk)",
    url: "https://github.com/adsyteam01/creativeflow-studio/releases/latest/download/CreativeFlowStudio.apk",
    badgeColor: "from-emerald-50/95 to-white/90 border-emerald-200/90",
    stepBg: "bg-emerald-600 text-white",
    steps: [
      "Tunggu file CreativeFlowStudio.apk selesai terunduh di folder Downloads.",
      "Ketuk file APK lalu pilih \"Instal\". Jika muncul peringatan sumber tidak dikenal, aktifkan izin instal dari browser.",
      "Jika muncul peringatan Google Play Protect, ketuk \"Detail lainnya\" → \"Tetap instal\".",
      "Selesai! Update berikutnya langsung dari dalam aplikasi (Menu → Update Aplikasi Tersedia).",
    ],
  },
  {
    id: "mac",
    topLabel: "Download for",
    title: "macOS (.dmg)",
    url: "https://github.com/adsyteam01/creativeflow-studio/releases/latest/download/CreativeFlow-Studio-Mac.dmg",
    badgeColor: "from-sky-50/95 to-white/90 border-sky-200/90",
    stepBg: "bg-slate-900 text-white",
    steps: [
      "Buka file CreativeFlow-Studio-Mac.dmg yang sudah terunduh.",
      "Seret (drag & drop) ikon CreativeFlow Studio ke folder Applications.",
      "Saat pertama kali dibuka, jika muncul peringatan developer belum terverifikasi: klik kanan ikon → Open → Open.",
      "Atau buka System Settings → Privacy & Security → klik \"Open Anyway\".",
    ],
  },
  {
    id: "windows",
    topLabel: "Download for",
    title: "Windows (.exe)",
    url: "https://github.com/adsyteam01/creativeflow-studio/releases/latest/download/CreativeFlow-Studio-Setup.exe",
    badgeColor: "from-indigo-50/95 to-white/90 border-indigo-200/90",
    stepBg: "bg-indigo-600 text-white",
    steps: [
      "Jalankan file CreativeFlow-Studio-Setup.exe dari folder Downloads.",
      "Jika muncul Windows SmartScreen, klik \"More info\" → \"Run anyway\".",
      "Ikuti proses instalasi sampai selesai — shortcut otomatis dibuat di Desktop & Start Menu.",
      "Buka CreativeFlow Studio dan login seperti biasa.",
    ],
  },
];

function isRunningInNativeApp() {
  if (typeof window === "undefined") return true;
  if (window.AndroidBridge) return true;
  if (window.cfWin) return true;
  if (window.webkit?.messageHandlers?.dockBadge) return true;
  if (window.webkit?.messageHandlers?.navState) return true;
  const ua = String(navigator.userAgent || "").toLowerCase();
  if (ua.includes("electron")) return true;
  if (ua.includes("; wv)") || ua.includes("webview")) return true;
  return false;
}

function getTodayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function AndroidLogo() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" fill="#3DDC84">
      <path d="M17.523 15.341a1 1 0 1 1 0-2 1 1 0 0 1 0 2m-11.046 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2m11.405-6.02 1.997-3.46a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.137 8.95a11.79 11.79 0 0 0-5.137-1.158c-1.86 0-3.61.422-5.137 1.158L4.841 5.446a.417.417 0 0 0-.568-.152.416.416 0 0 0-.152.568l1.997 3.459C2.688 11.186.343 14.659 0 18.76h24c-.343-4.101-2.688-7.574-6.118-9.439" />
    </svg>
  );
}

function AppleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" fill="#FFFFFF">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.59.68-1.11 1.79-.97 2.84 1.04.08 2.09-.52 2.73-1.3" />
    </svg>
  );
}

function WindowsLogo() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="#60A5FA">
      <path d="M0 3.449 9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.9-1.801" />
    </svg>
  );
}

function InstallGuideGraphic({ platformId }) {
  if (platformId === "mac") {
    return (
      <div className="rounded-xl bg-white/85 border border-slate-200/80 shadow-xs p-3.5 flex items-center justify-center gap-4">
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 shadow-xs flex items-center justify-center overflow-hidden">
            <img src="/Logo_3.jpeg" alt="CreativeFlow" className="w-9 h-9 rounded-lg object-cover" />
          </div>
          <span className="text-[10px] text-slate-600 font-semibold">CreativeFlow</span>
        </div>
        <div className="text-sky-500 font-bold text-base">→</div>
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 shadow-xs flex items-center justify-center text-xl">
            📁
          </div>
          <span className="text-[10px] text-slate-600 font-semibold">Applications</span>
        </div>
        <div className="text-sky-500 font-bold text-base">→</div>
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 shadow-xs flex items-center justify-center text-center text-[9px] leading-tight text-amber-800 font-bold px-1">
            Right Click<br />Open
          </div>
          <span className="text-[10px] text-slate-600 font-semibold">Pertama Kali</span>
        </div>
      </div>
    );
  }
  if (platformId === "windows") {
    return (
      <div className="rounded-xl bg-white/85 border border-slate-200/80 shadow-xs p-3.5 flex items-center justify-center gap-4">
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 shadow-xs flex items-center justify-center text-[10px] font-extrabold text-sky-700">
            .EXE
          </div>
          <span className="text-[10px] text-slate-600 font-semibold">Jalankan</span>
        </div>
        <div className="text-sky-500 font-bold text-base">→</div>
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 shadow-xs flex items-center justify-center text-center text-[9px] leading-tight text-amber-800 font-bold px-1">
            More info<br />Run anyway
          </div>
          <span className="text-[10px] text-slate-600 font-semibold">SmartScreen</span>
        </div>
        <div className="text-sky-500 font-bold text-base">→</div>
        <div className="flex flex-col items-center gap-1.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 shadow-xs flex items-center justify-center text-emerald-700 text-lg font-bold">
            ✓
          </div>
          <span className="text-[10px] text-slate-600 font-semibold">Siap Pakai</span>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-white/85 border border-slate-200/80 shadow-xs p-3.5 flex items-center justify-center gap-3 sm:gap-4">
      <div className="flex flex-col items-center gap-1.5">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 shadow-xs flex items-center justify-center text-[10px] font-extrabold text-emerald-700">
          .APK
        </div>
        <span className="text-[10px] text-slate-600 font-semibold">Unduh</span>
      </div>
      <div className="text-emerald-500 font-bold text-base">→</div>
      <div className="flex flex-col items-center gap-1.5">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 shadow-xs flex items-center justify-center text-center text-[9px] leading-tight text-amber-800 font-bold px-1">
          Izinkan<br />Sumber
        </div>
        <span className="text-[10px] text-slate-600 font-semibold">Pengaturan</span>
      </div>
      <div className="text-emerald-500 font-bold text-base">→</div>
      <div className="flex flex-col items-center gap-1.5">
        <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 shadow-xs flex items-center justify-center text-center text-[9px] leading-tight text-sky-800 font-bold px-1">
          Tetap<br />Instal
        </div>
        <span className="text-[10px] text-slate-600 font-semibold">Play Protect</span>
      </div>
    </div>
  );
}

export default function AppDownloadPromoModal() {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [downloadedId, setDownloadedId] = useState(null);

  useEffect(() => {
    if (isRunningInNativeApp()) return;
    try {
      const today = getTodayKey();
      const last = localStorage.getItem(PROMO_STORAGE_KEY);
      if (last !== today) {
        localStorage.setItem(PROMO_STORAGE_KEY, today);
        setOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  if (!open) return null;

  const activePlatform = PLATFORMS.find((p) => p.id === selectedId) || null;

  const handleDownloadClick = (platform) => {
    setSelectedId(platform.id);
    setDownloadedId(platform.id);
    window.open(platform.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md overflow-y-auto no-scrollbar"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background:
            "linear-gradient(145deg, rgba(255,255,255,0.95) 0%, rgba(239,246,255,0.91) 55%, rgba(254,249,235,0.90) 100%)",
        }}
        className="relative w-full max-w-xl my-auto rounded-[28px] border border-white/95 text-slate-900 shadow-[0_28px_70px_-12px_rgba(15,23,42,0.28)] p-6 sm:p-7 space-y-5 overflow-hidden"
      >
        {/* Subtle ambient glass highlights */}
        <div className="pointer-events-none absolute -top-16 -left-16 w-48 h-48 rounded-full bg-sky-300/35 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 -right-16 w-48 h-48 rounded-full bg-amber-200/45 blur-3xl" />

        {/* Clean Close Button */}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Tutup popup"
          className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-white/85 hover:bg-white border border-slate-200/80 text-slate-600 hover:text-slate-900 shadow-xs flex items-center justify-center cursor-pointer transition"
        >
          <X className="w-4 h-4 stroke-[2.2]" />
        </button>

        {/* Hero Showcase */}
        <div className="relative flex flex-col items-center text-center space-y-2.5 pt-1">
          <div className="relative">
            <div className="absolute inset-0 rounded-2xl bg-sky-400/25 blur-xl scale-125 pointer-events-none" />
            <img
              src="/Logo_3.jpeg"
              alt="CreativeFlow Studio"
              className="relative w-[76px] h-[76px] rounded-2xl object-cover border-2 border-white shadow-[0_10px_28px_rgba(14,116,144,0.18)]"
            />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              CreativeFlow Studio
            </h2>
            <p className="text-xs sm:text-[13px] text-slate-600 max-w-lg leading-relaxed">
              Akses ruang kerja tim lebih cepat, ringan, dan langsung dari perangkatmu.
            </p>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/80 border border-white text-[11px] font-semibold text-slate-700 shadow-xs">
                ⚡ <span>Lebih Cepat</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/80 border border-white text-[11px] font-semibold text-slate-700 shadow-xs">
                🔔 <span>Notifikasi Real-Time</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/80 border border-white text-[11px] font-semibold text-slate-700 shadow-xs">
                🔄 <span>Auto Update</span>
              </span>
            </div>
          </div>
        </div>

        {/* Store-style Dark Glossy Download Buttons */}
        <div className="relative space-y-2.5 pt-3">
          <div className="text-center text-[11px] font-semibold tracking-wide text-slate-500">
            Pilih untuk install di perangkat kamu
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {PLATFORMS.map((platform) => {
              const isActive = selectedId === platform.id;
              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => handleDownloadClick(platform)}
                  className={`flex items-center justify-center sm:justify-start gap-2.5 px-3.5 py-2.5 rounded-2xl bg-gradient-to-b from-slate-800 to-slate-950 hover:from-slate-700 hover:to-slate-900 border transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 shadow-md cursor-pointer ${
                    isActive
                      ? "border-sky-400 ring-2 ring-sky-400/35 shadow-sky-900/15"
                      : "border-slate-700/80"
                  }`}
                >
                  {platform.id === "android" && <AndroidLogo />}
                  {platform.id === "mac" && <AppleLogo />}
                  {platform.id === "windows" && <WindowsLogo />}
                  <div className="text-left leading-tight min-w-0">
                    <span className="block text-[9px] text-slate-400 uppercase tracking-wide">
                      {platform.topLabel}
                    </span>
                    <span className="block text-xs font-extrabold text-white truncate">
                      {platform.title}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Expandable Install Guide */}
        {activePlatform && (
          <div className={`relative rounded-2xl border bg-gradient-to-br p-4 space-y-3 shadow-xs ${activePlatform.badgeColor}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Download className="w-4 h-4 text-sky-600" />
                <span>Cara Install {activePlatform.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
              >
                Tutup <ChevronUp className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Platform preview switcher tabs */}
            <div className="flex items-center gap-1.5">
              {PLATFORMS.map((p) => {
                const activeTab = p.id === activePlatform.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                      activeTab
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-white/80 hover:bg-white text-slate-600 border border-slate-200/80"
                    }`}
                  >
                    {p.id === "android" ? "Android" : p.id === "mac" ? "macOS" : "Windows"}
                  </button>
                );
              })}
            </div>

            <InstallGuideGraphic platformId={activePlatform.id} />

            <ol className="space-y-2 text-xs text-slate-700">
              {activePlatform.steps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                  <span className={`w-4.5 h-4.5 mt-0.5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${activePlatform.stepBg}`}>
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div className="pt-1.5 border-t border-slate-200/70 flex items-center justify-between gap-2 text-[11px]">
              {downloadedId === activePlatform.id ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Download dimulai otomatis
                </span>
              ) : (
                <span className="text-slate-500 font-medium">
                  Pratinjau panduan instalasi
                </span>
              )}
              <a
                href={activePlatform.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setDownloadedId(activePlatform.id)}
                className="underline text-sky-700 hover:text-sky-900 font-bold"
              >
                {downloadedId === activePlatform.id ? "Download ulang" : `Download ${activePlatform.title}`}
              </a>
            </div>
          </div>
        )}

        {!activePlatform && (
          <div className="relative flex justify-center pt-1">
            <button
              type="button"
              onClick={() => setSelectedId("android")}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/75 hover:bg-white border border-slate-200/80 text-[11px] font-semibold text-slate-600 hover:text-slate-900 shadow-xs transition cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5 text-sky-600" />
              <span>Lihat panduan instalasi (Android, macOS, Windows)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
