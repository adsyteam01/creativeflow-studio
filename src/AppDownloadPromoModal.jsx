import React, { useEffect, useState } from "react";
import { X, Download, CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";

const PROMO_STORAGE_KEY = "cf_app_promo_last_date";

const PLATFORMS = [
  {
    id: "android",
    topLabel: "Download for",
    title: "Android (.apk)",
    url: "https://github.com/adsyteam01/creativeflow-studio/releases/latest/download/CreativeFlowStudio.apk",
    badgeColor: "from-emerald-500/20 to-emerald-600/10 border-emerald-400/40",
    accent: "text-emerald-300",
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
    badgeColor: "from-slate-400/20 to-slate-500/10 border-slate-300/40",
    accent: "text-sky-200",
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
    badgeColor: "from-sky-500/20 to-blue-600/10 border-sky-400/40",
    accent: "text-sky-300",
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
      <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3 flex items-center justify-center gap-4">
        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center overflow-hidden">
            <img src="/Logo_3.jpeg" alt="CreativeFlow" className="w-9 h-9 rounded-lg object-cover" />
          </div>
          <span className="text-[10px] text-slate-300 font-semibold">CreativeFlow</span>
        </div>
        <div className="text-sky-300 font-bold text-lg">→</div>
        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-xl">
            📁
          </div>
          <span className="text-[10px] text-slate-300 font-semibold">Applications</span>
        </div>
        <div className="text-sky-300 font-bold text-lg">→</div>
        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-12 rounded-xl bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-center text-[9px] leading-tight text-amber-200 font-bold px-1">
            Right Click<br />Open
          </div>
          <span className="text-[10px] text-slate-300 font-semibold">Pertama Kali</span>
        </div>
      </div>
    );
  }
  if (platformId === "windows") {
    return (
      <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3 flex items-center justify-center gap-4">
        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-[10px] font-extrabold text-sky-200">
            .EXE
          </div>
          <span className="text-[10px] text-slate-300 font-semibold">Jalankan</span>
        </div>
        <div className="text-sky-300 font-bold text-lg">→</div>
        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-12 rounded-xl bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-center text-[9px] leading-tight text-amber-200 font-bold px-1">
            More info<br />Run anyway
          </div>
          <span className="text-[10px] text-slate-300 font-semibold">SmartScreen</span>
        </div>
        <div className="text-sky-300 font-bold text-lg">→</div>
        <div className="flex flex-col items-center gap-1">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 text-lg font-bold">
            ✓
          </div>
          <span className="text-[10px] text-slate-300 font-semibold">Siap Pakai</span>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3 flex items-center justify-center gap-3 sm:gap-4">
      <div className="flex flex-col items-center gap-1">
        <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-[10px] font-extrabold text-emerald-200">
          .APK
        </div>
        <span className="text-[10px] text-slate-300 font-semibold">Unduh</span>
      </div>
      <div className="text-emerald-300 font-bold text-lg">→</div>
      <div className="flex flex-col items-center gap-1">
        <div className="w-12 h-12 rounded-xl bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-center text-[9px] leading-tight text-amber-200 font-bold px-1">
          Izinkan<br />Sumber
        </div>
        <span className="text-[10px] text-slate-300 font-semibold">Pengaturan</span>
      </div>
      <div className="text-emerald-300 font-bold text-lg">→</div>
      <div className="flex flex-col items-center gap-1">
        <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-center text-[9px] leading-tight text-sky-200 font-bold px-1">
          Tetap<br />Instal
        </div>
        <span className="text-[10px] text-slate-300 font-semibold">Play Protect</span>
      </div>
    </div>
  );
}

export default function AppDownloadPromoModal() {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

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
    setSelectedId((curr) => (curr === platform.id ? curr : platform.id));
    window.open(platform.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md overflow-y-auto no-scrollbar"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-xl my-auto rounded-3xl border border-white/15 bg-gradient-to-b from-slate-900/95 via-slate-900/92 to-slate-950/95 text-white shadow-2xl p-6 sm:p-7 space-y-5"
      >
        {/* Floating Close Button */}
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Tutup popup"
          className="absolute -top-3.5 -right-3.5 w-10 h-10 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xl flex items-center justify-center cursor-pointer transition hover:scale-105 active:scale-95"
        >
          <X className="w-5 h-5 stroke-[2.6]" />
        </button>

        {/* Hero Showcase */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="relative">
            <div className="absolute inset-0 rounded-2xl bg-sky-400/30 blur-xl scale-125 pointer-events-none" />
            <img
              src="/Logo_3.jpeg"
              alt="CreativeFlow Studio"
              className="relative w-20 h-20 rounded-2xl object-cover border-2 border-white/30 shadow-2xl"
            />
          </div>
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
              ✦ Tersedia Aplikasi Resmi ✦
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              CreativeFlow Studio
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-md">
              Lebih cepat, ringan, dan lengkap dengan notifikasi langsung di perangkat kamu. Pilih versi sesuai perangkat:
            </p>
          </div>
        </div>

        {/* Store-style Dark Download Buttons */}
        <div className="space-y-2">
          <div className="text-center text-[11px] font-bold tracking-widest uppercase text-slate-400">
            ✦ Download Now ✦
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {PLATFORMS.map((platform) => {
              const isActive = selectedId === platform.id;
              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => handleDownloadClick(platform)}
                  className={`flex items-center justify-center sm:justify-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-black/90 hover:bg-black border transition cursor-pointer ${
                    isActive
                      ? "border-amber-400 ring-2 ring-amber-400/40"
                      : "border-white/25 hover:border-white/60"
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
          <div className={`rounded-2xl border bg-gradient-to-br p-4 space-y-3 ${activePlatform.badgeColor}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Download className="w-4 h-4 text-amber-300" />
                <span>Cara Install {activePlatform.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                Sembunyikan <ChevronUp className="w-3.5 h-3.5" />
              </button>
            </div>

            <InstallGuideGraphic platformId={activePlatform.id} />

            <ol className="space-y-1.5 text-xs text-slate-200 list-decimal list-inside">
              {activePlatform.steps.map((step, idx) => (
                <li key={idx} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>

            <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" /> Download dimulai otomatis
              </span>
              <a
                href={activePlatform.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-amber-300 hover:text-amber-200 font-semibold"
              >
                Download ulang
              </a>
            </div>
          </div>
        )}

        {!activePlatform && (
          <div className="text-center text-[11px] text-slate-400 inline-flex w-full items-center justify-center gap-1">
            <ChevronDown className="w-3.5 h-3.5" /> Klik salah satu tombol di atas untuk download & lihat panduan instalasi.
          </div>
        )}
      </div>
    </div>
  );
}
