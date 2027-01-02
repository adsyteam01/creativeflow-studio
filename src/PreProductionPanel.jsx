import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Lock,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Users,
  Video,
  X,
  ZoomIn,
} from "lucide-react";
import { downloadShootScriptsPdf } from "./shootPdfExporter.js";
import AnimatedNumber from "./AnimatedNumber.jsx";

export const PILAR_KONTEN_TYPES = [
  "Edukasi",
  "Mitos vs fakta",
  "Problem-solution",
  "Social proof",
  "Kredibilitas",
  "Promo & penawaran",
  "Emosional / lifestyle",
  "Cara pakai & tips",
  "Interaksi / komunitas",
];

const FORMAT_KONTEN_TYPES = [
  "Talking head",
  "Voice over + footage",
  "Motion graphic",
  "Testimoni customer",
  "Before-after / demo produk",
  "Unboxing / review",
  "Storytelling / skit",
  "Podcast / interview",
  "Tutorial / how-to",
  "Behind the scene",
  "Live streaming",
  "Reaction / duet / stitch",
  "Carousel",
  "Foto produk",
  "Infografis",
  "Screenshot chat / review",
  "Teks / thread",
  "Point of View",
];

const PILAR_KONTEN_SET = new Set(PILAR_KONTEN_TYPES.map((t) => t.toLowerCase()));
const FORMAT_KONTEN_SET = new Set(FORMAT_KONTEN_TYPES.map((t) => t.toLowerCase()));

function getAccountDisplayLabel(acc) {
  const brand = String(acc?.brandName || "").trim();
  const handle = String(acc?.accountName || "").trim();
  if (brand && handle && brand.toLowerCase() !== handle.toLowerCase()) {
    return `${brand} (${handle})`;
  }
  return brand || handle || "Akun TikTok";
}

function getAccountBrandKey(acc) {
  return String(acc?.brandName || acc?.accountName || "").trim();
}

export const SCRIPT_STATUSES = {
  DRAFT: "Draft Script",
  REVISION: "Revisi Script",
  APPROVED_SHOOT: "Siap Shoot",
  DONE_TAKE: "Selesai Take",
};

const STATUS_BADGE_MAP = {
  [SCRIPT_STATUSES.DRAFT]: {
    badge: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  },
  [SCRIPT_STATUSES.REVISION]: {
    badge: "bg-rose-50 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
  },
  [SCRIPT_STATUSES.APPROVED_SHOOT]: {
    badge: "bg-sky-50 text-sky-800 border-sky-200",
    dot: "bg-sky-500",
  },
  [SCRIPT_STATUSES.DONE_TAKE]: {
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-500",
  },
};

const BRAND_CHIP_THEMES = [
  {
    tabActive: "bg-sky-600 text-white border-sky-600",
    pill: "bg-sky-50 text-sky-800 border-sky-200",
  },
  {
    tabActive: "bg-emerald-600 text-white border-emerald-600",
    pill: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  {
    tabActive: "bg-amber-500 text-slate-950 border-amber-500",
    pill: "bg-amber-50 text-amber-900 border-amber-200",
  },
  {
    tabActive: "bg-rose-600 text-white border-rose-600",
    pill: "bg-rose-50 text-rose-800 border-rose-200",
  },
];

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const DAY_NAMES_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function getLocalIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatIsoToShortId(iso = "") {
  const match = String(iso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso || "-";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function getBrandTheme(brand) {
  const str = String(brand || "");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return BRAND_CHIP_THEMES[hash % BRAND_CHIP_THEMES.length];
}

export function compressStoryboardFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function PreProductionPanel({
  scripts = [],
  tiktokAccounts = [],
  currentUser = null,
  isBrandManager = false,
  isAuditor = false,
  onAuditorLocked,
  canManageScripts = true,
  onSaveScript,
  onToggleTakeBrand,
  onUpdateRawFootage,
  onDeleteScript,
  onSendToOrder,
}) {
  const [todayStr] = useState(() => getLocalIsoDate(new Date()));
  const [subTab, setSubTab] = useState("scripts"); // "scripts" | "calendar"
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("Semua");
  const [brandFilter, setBrandFilter] = useState("Semua");

  const [selectedDate, setSelectedDate] = useState(() => getLocalIsoDate(new Date()));
  const [viewMonth, setViewMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingScriptId, setEditingScriptId] = useState(null);
  const [detailScriptId, setDetailScriptId] = useState(null);
  const [kpiModalKey, setKpiModalKey] = useState(null); // "draft_revision" | "ready" | "done_take" | null
  const [lightboxImageUrl, setLightboxImageUrl] = useState("");
  const [revisionNoteDraft, setRevisionNoteDraft] = useState("");
  const [rawFootageDrafts, setRawFootageDrafts] = useState({});

  // Form states
  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] = useState("");
  const [formPilar, setFormPilar] = useState("");
  const [formFormat, setFormFormat] = useState("");
  const [formAuthor, setFormAuthor] = useState("");
  const [formReferenceUrl, setFormReferenceUrl] = useState("");
  const [formShootDate, setFormShootDate] = useState("");
  const [formTalentCount, setFormTalentCount] = useState("1");
  const [formLocation, setFormLocation] = useState("");
  const [formStoryboardUrl, setFormStoryboardUrl] = useState("");
  const [formYellowBasket, setFormYellowBasket] = useState("dengan_keranjang");
  const [formBrands, setFormBrands] = useState([]);
  const [formActiveBrand, setFormActiveBrand] = useState("");
  const [formScriptsByBrand, setFormScriptsByBrand] = useState({});
  const [isSavingForm, setIsSavingForm] = useState(false);

  const accountEntries = useMemo(() => {
    const map = new Map();
    (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).forEach((acc) => {
      const brandKey = getAccountBrandKey(acc);
      if (!brandKey) return;
      const types = (Array.isArray(acc?.contentTypes) ? acc.contentTypes : [])
        .map((t) => String(t || "").trim())
        .filter(Boolean);
      const existing = map.get(brandKey);
      if (existing) {
        const mergedTypes = Array.from(new Set([...existing.contentTypes, ...types]));
        map.set(brandKey, {
          ...existing,
          contentTypes: mergedTypes,
        });
      } else {
        map.set(brandKey, {
          brandKey,
          accountName: String(acc?.accountName || "").trim(),
          displayLabel: getAccountDisplayLabel(acc),
          contentTypes: types,
        });
      }
    });
    return Array.from(map.values());
  }, [tiktokAccounts]);

  const availableBrands = useMemo(
    () => accountEntries.map((entry) => entry.brandKey),
    [accountEntries]
  );

  const getCategoriesForBrands = (brandsList) => {
    const set = new Set();
    (Array.isArray(brandsList) ? brandsList : []).forEach((b) => {
      const entry = accountEntries.find((e) => e.brandKey === b);
      (entry?.contentTypes || []).forEach((ct) => set.add(ct));
    });
    return Array.from(set);
  };

  const formCategoryOptions = useMemo(
    () => getCategoriesForBrands(formBrands),
    [accountEntries, formBrands]
  );

  const formPilarOptions = useMemo(() => {
    const matched = formCategoryOptions.filter((c) => PILAR_KONTEN_SET.has(c.toLowerCase()));
    return matched.length > 0 ? matched : PILAR_KONTEN_TYPES;
  }, [formCategoryOptions]);

  const formFormatOptions = useMemo(() => {
    const matched = formCategoryOptions.filter((c) => FORMAT_KONTEN_SET.has(c.toLowerCase()));
    return matched.length > 0 ? matched : FORMAT_KONTEN_TYPES;
  }, [formCategoryOptions]);

  const stats = useMemo(() => {
    const list = Array.isArray(scripts) ? scripts : [];
    const hasAnyTakeDone = (s) =>
      s?.status === SCRIPT_STATUSES.DONE_TAKE ||
      (s?.takeStatusByBrand && Object.values(s.takeStatusByBrand).some(Boolean));
    return {
      draft: list.filter((s) => s.status === SCRIPT_STATUSES.DRAFT || s.status === SCRIPT_STATUSES.REVISION).length,
      ready: list.filter((s) => s.status === SCRIPT_STATUSES.APPROVED_SHOOT && !hasAnyTakeDone(s) && s.isOrdered !== true).length,
      approvedShoot: list.filter((s) => s.status === SCRIPT_STATUSES.APPROVED_SHOOT && !hasAnyTakeDone(s) && s.isOrdered !== true).length,
      doneTake: list.filter((s) => hasAnyTakeDone(s) && s.isOrdered !== true).length,
      ordered: list.filter((s) => s.isOrdered === true).length,
    };
  }, [scripts]);

  const filteredScripts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const getSortRank = (s) => {
      if (s?.isOrdered === true) return 4;
      if (s?.status === SCRIPT_STATUSES.REVISION) return 0;
      if (s?.status === SCRIPT_STATUSES.DRAFT) return 1;
      if (s?.status === SCRIPT_STATUSES.APPROVED_SHOOT) return 2;
      if (s?.status === SCRIPT_STATUSES.DONE_TAKE) return 3;
      return 2;
    };
    return (Array.isArray(scripts) ? scripts : [])
      .filter((item) => {
        if (statusFilter !== "Semua" && item.status !== statusFilter) return false;
        const itemBrands = Array.isArray(item.selectedBrands) ? item.selectedBrands : [];
        if (brandFilter !== "Semua" && !itemBrands.includes(brandFilter)) return false;
        if (!q) return true;
        return (
          String(item.title || "").toLowerCase().includes(q) ||
          String(item.category || "").toLowerCase().includes(q) ||
          String(item.authorName || "").toLowerCase().includes(q) ||
          String(item.location || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => getSortRank(a) - getSortRank(b));
  }, [scripts, searchQuery, statusFilter, brandFilter]);

  const shootCalendarScripts = useMemo(() => {
    return (Array.isArray(scripts) ? scripts : []).filter(
      (s) =>
        (s.status === SCRIPT_STATUSES.APPROVED_SHOOT || s.status === SCRIPT_STATUSES.DONE_TAKE) &&
        Boolean(String(s.shootDate || "").trim())
    );
  }, [scripts]);

  const countsByDate = useMemo(() => {
    const map = {};
    for (const s of shootCalendarScripts) {
      const d = String(s.shootDate || "").trim();
      if (!d) continue;
      if (!map[d]) map[d] = { total: 0, pending: 0, done: 0 };
      map[d].total += 1;
      const sBrands = Array.isArray(s.selectedBrands) ? s.selectedBrands : [];
      const allTaken =
        sBrands.length > 0 && sBrands.every((b) => Boolean(s.takeStatusByBrand?.[b]));
      if (s.isOrdered === true || s.status === SCRIPT_STATUSES.DONE_TAKE || allTaken) {
        map[d].done += 1;
      } else {
        map[d].pending += 1;
      }
    }
    return map;
  }, [shootCalendarScripts]);

  const selectedDateShoots = useMemo(() => {
    return shootCalendarScripts.filter((s) => String(s.shootDate || "").trim() === selectedDate);
  }, [shootCalendarScripts, selectedDate]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDayIndex; i += 1) {
      cells.push({ type: "empty", key: `empty-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({
        type: "day",
        day,
        dateStr,
        stats: countsByDate[dateStr] || null,
      });
    }
    return cells;
  }, [viewMonth, countsByDate]);

  const activeDetailScript = useMemo(() => {
    if (!detailScriptId) return null;
    return (Array.isArray(scripts) ? scripts : []).find(
      (s) => (s.docId || s.id) === detailScriptId
    ) || null;
  }, [scripts, detailScriptId]);

  const [detailBrandTab, setDetailBrandTab] = useState("");

  const openCreateModal = () => {
    const initialBrands = availableBrands.length > 0 ? [availableBrands[0]] : [];
    const initialCats = getCategoriesForBrands(initialBrands);
    setEditingScriptId(null);
    setFormTitle("");
    setFormCategory(initialCats[0] || "");
    const initPilar = initialCats.find((c) => PILAR_KONTEN_SET.has(c.toLowerCase())) || PILAR_KONTEN_TYPES[0];
    const initFormat = initialCats.find((c) => FORMAT_KONTEN_SET.has(c.toLowerCase())) || FORMAT_KONTEN_TYPES[0];
    setFormPilar(initPilar);
    setFormFormat(initFormat);
    setFormAuthor(currentUser?.name || currentUser?.email || "");
    setFormReferenceUrl("");
    setFormShootDate("");
    setFormTalentCount("1");
    setFormLocation("");
    setFormStoryboardUrl("");
    setFormYellowBasket("dengan_keranjang");
    setFormBrands(initialBrands);
    setFormActiveBrand(initialBrands[0] || "");
    setFormScriptsByBrand({});
    setIsFormOpen(true);
  };

  const openEditModal = (scriptObj) => {
    if (!scriptObj) return;
    const brands =
      Array.isArray(scriptObj.selectedBrands) && scriptObj.selectedBrands.length > 0
        ? scriptObj.selectedBrands
        : availableBrands.length > 0
        ? [availableBrands[0]]
        : [];
    const cats = getCategoriesForBrands(brands);
    setEditingScriptId(scriptObj.docId || scriptObj.id);
    setFormTitle(scriptObj.title || "");
    setFormCategory(scriptObj.category || cats[0] || "");
    setFormPilar(
      scriptObj.pilarKonten ||
        (PILAR_KONTEN_SET.has(String(scriptObj.category || "").toLowerCase()) ? scriptObj.category : "")
    );
    setFormFormat(
      scriptObj.formatKonten ||
        (FORMAT_KONTEN_SET.has(String(scriptObj.category || "").toLowerCase()) ? scriptObj.category : "")
    );
    setFormAuthor(scriptObj.authorName || currentUser?.name || "");
    setFormReferenceUrl(scriptObj.referenceUrl || "");
    setFormShootDate(scriptObj.shootDate || "");
    setFormTalentCount(String(scriptObj.talentCount || "1"));
    setFormLocation(scriptObj.location || "");
    setFormStoryboardUrl(scriptObj.storyboardUrl || "");
    const rawYb = String(scriptObj?.yellowBasketType || "").trim().toLowerCase();
    setFormYellowBasket(
      rawYb === "tanpa_keranjang" || scriptObj?.hasYellowBasket === false
        ? "tanpa_keranjang"
        : "dengan_keranjang"
    );
    setFormBrands(brands);
    setFormActiveBrand(brands[0] || "");
    setFormScriptsByBrand({ ...(scriptObj.scriptsByBrand || {}) });
    setIsFormOpen(true);
  };

  const openDetailModal = (scriptObj, preferredBrand = "") => {
    if (!scriptObj) return;
    const brands =
      Array.isArray(scriptObj.selectedBrands) && scriptObj.selectedBrands.length > 0
        ? scriptObj.selectedBrands
        : [];
    setDetailScriptId(scriptObj.docId || scriptObj.id);
    setDetailBrandTab(preferredBrand && brands.includes(preferredBrand) ? preferredBrand : brands[0] || "");
    const initialRawMap = {};
    const hasPerBrandMap = Boolean(scriptObj.rawFootageByBrand && typeof scriptObj.rawFootageByBrand === "object");
    brands.forEach((b) => {
      initialRawMap[b] = hasPerBrandMap
        ? String(scriptObj.rawFootageByBrand?.[b] || "")
        : String(scriptObj.rawFootageUrl || "");
    });
    setRawFootageDrafts(initialRawMap);
    setRevisionNoteDraft("");
  };

  const toggleFormBrand = (brand) => {
    setFormBrands((prev) => {
      let next;
      if (prev.includes(brand)) {
        if (prev.length === 1) return prev;
        next = prev.filter((b) => b !== brand);
        if (formActiveBrand === brand) setFormActiveBrand(next[0] || "");
      } else {
        next = [...prev, brand];
        if (!formActiveBrand) setFormActiveBrand(brand);
      }
      const nextCats = getCategoriesForBrands(next);
      if (nextCats.length > 0 && !nextCats.includes(formCategory)) {
        setFormCategory(nextCats[0]);
      } else if (nextCats.length === 0) {
        setFormCategory("");
      }
      return next;
    });
  };

  const handleCopyScriptFromOtherBrand = (sourceBrand) => {
    const sourceText = String(formScriptsByBrand[sourceBrand] || "");
    if (!sourceText.trim()) return;
    setFormScriptsByBrand((prev) => ({
      ...prev,
      [formActiveBrand]: sourceText,
    }));
  };

  const handleStoryboardUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressStoryboardFile(file);
      setFormStoryboardUrl(dataUrl);
    } catch {
      alert("Gagal memproses gambar storyboard.");
    }
  };

  const handleSubmitForm = async (targetStatus) => {
    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      alert("Judul konsep wajib diisi.");
      return;
    }
    if (typeof onSaveScript !== "function") return;
    setIsSavingForm(true);
    try {
      await onSaveScript({
        existingId: editingScriptId,
        payload: {
          title: cleanTitle,
          category: [formPilar, formFormat].filter(Boolean).join(" • ") || formCategory,
          pilarKonten: formPilar,
          formatKonten: formFormat,
          authorName: formAuthor.trim() || currentUser?.name || "Team Produksi",
          referenceUrl: formReferenceUrl.trim(),
          shootDate: formShootDate.trim(),
          talentCount: Number(formTalentCount) || 1,
          location: formLocation.trim(),
          storyboardUrl: formStoryboardUrl.trim(),
          yellowBasketType: formYellowBasket === "tanpa_keranjang" ? "tanpa_keranjang" : "dengan_keranjang",
          hasYellowBasket: formYellowBasket !== "tanpa_keranjang",
          selectedBrands: formBrands,
          scriptsByBrand: formScriptsByBrand,
          status: targetStatus,
        },
      });
      setIsFormOpen(false);
    } finally {
      setIsSavingForm(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            Pra-Produksi: Script, Storyboard & Jadwal Shoot
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Input script multi-brand & storyboard, lalu pantau jadwal syuting & status take. Brand Manager memberikan catatan & masukan.
          </p>
        </div>
        {canManageScripts && (
          <button
            type="button"
            disabled={isAuditor}
            onClick={() => {
              if (isAuditor) {
                if (typeof onAuditorLocked === "function") onAuditorLocked();
                return;
              }
              openCreateModal();
            }}
            title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-bold shadow-xs transition shrink-0 ${
              isAuditor ? "cursor-not-allowed" : "hover:bg-sky-700 cursor-pointer"
            }`}
          >
            {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
            Buat Script Baru
          </button>
        )}
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setKpiModalKey("draft_revision")}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-slate-400 hover:shadow-sm p-3.5 shadow-2xs transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Draft & Revisi</span>
            <span className="text-[10px] font-bold text-slate-500">Lihat →</span>
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            <AnimatedNumber value={stats.draft} />
          </div>
        </button>
        <button
          type="button"
          onClick={() => setKpiModalKey("ready")}
          className="text-left bg-white rounded-2xl border border-sky-200 hover:border-sky-400 hover:shadow-sm p-3.5 shadow-2xs transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-sky-700 uppercase">Siap Produksi</span>
            <span className="text-[10px] font-bold text-sky-600">Lihat →</span>
          </div>
          <div className="text-2xl font-bold text-sky-700 mt-1">
            <AnimatedNumber value={stats.approvedShoot} />
          </div>
        </button>
        <button
          type="button"
          onClick={() => setKpiModalKey("done_take")}
          className="text-left bg-white rounded-2xl border border-emerald-200 hover:border-emerald-400 hover:shadow-sm p-3.5 shadow-2xs transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-emerald-700 uppercase">Selesai Take</span>
            <span className="text-[10px] font-bold text-emerald-600">Lihat →</span>
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">
            <AnimatedNumber value={stats.doneTake} />
          </div>
        </button>
        <button
          type="button"
          onClick={() => setKpiModalKey("ordered")}
          className="text-left bg-white rounded-2xl border border-amber-200 hover:border-amber-400 hover:shadow-sm p-3.5 shadow-2xs transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-amber-700 uppercase">Sudah Order Editor</span>
            <span className="text-[10px] font-bold text-amber-600">Lihat →</span>
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1">
            <AnimatedNumber value={stats.ordered} />
          </div>
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200 p-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab("scripts")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === "scripts"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Bank Script & Storyboard ({filteredScripts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("calendar")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              subTab === "calendar"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            Kalender Shoot ({shootCalendarScripts.length})
          </button>
        </div>

        {subTab === "scripts" && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-48">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul / lokasi..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="Semua">Semua Brand</option>
              {availableBrands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="Semua">Semua Status</option>
              {Object.values(SCRIPT_STATUSES).map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TAB 1: BANK SCRIPT & STORYBOARD */}
      {subTab === "scripts" ? (
        filteredScripts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-700">Belum ada script atau storyboard</p>
            <p className="text-xs text-slate-500">
              Klik "Buat Script Baru" untuk mulai menyusun konsep konten, storyboard, dan jadwal take.
            </p>
          </div>
        ) : (() => {
          const activeScripts = filteredScripts.filter((s) => s?.isOrdered !== true);
          const orderedScripts = filteredScripts.filter((s) => s?.isOrdered === true);
          const renderScriptCard = (item) => {
            const stTheme = STATUS_BADGE_MAP[item.status] || STATUS_BADGE_MAP[SCRIPT_STATUSES.DRAFT];
            const brands = Array.isArray(item.selectedBrands) ? item.selectedBrands : [];
            const takeStatus = item.takeStatusByBrand || {};
            const doneTakeCount = brands.filter((b) => Boolean(takeStatus[b])).length;
            const isOrderedCard = item?.isOrdered === true;

            return (
              <div
                key={item.docId || item.id}
                onClick={() => openDetailModal(item)}
                className={`rounded-2xl border p-4 shadow-2xs hover:shadow-sm transition cursor-pointer flex flex-col justify-between gap-3 ${
                  isOrderedCard
                    ? "bg-amber-50/60 border-amber-300/80 hover:border-amber-400"
                    : "bg-white border-slate-200 hover:border-sky-300"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isOrderedCard && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">
                          Sudah Order Editor
                        </span>
                      )}
                      {item.pilarKonten ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          {item.pilarKonten}
                        </span>
                      ) : null}
                      {item.formatKonten ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          {item.formatKonten}
                        </span>
                      ) : null}
                      {!item.pilarKonten && !item.formatKonten && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">
                          {item.category || "Konten"}
                        </span>
                      )}
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${stTheme.badge}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${stTheme.dot}`} />
                        {item.status}
                      </span>
                    </div>
                    {item.shootDate && (
                      <span className="text-[11px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-lg border border-sky-200 shrink-0">
                        Take: {formatIsoToShortId(item.shootDate)}
                      </span>
                      )}
                    </div>

                    <div className="flex items-start gap-3">
                      {item.storyboardUrl ? (
                        <img
                          src={item.storyboardUrl}
                          alt={item.title}
                          className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                          <ImageIcon className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-slate-900 truncate">{item.title}</h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Script Writer: <span className="font-semibold text-slate-700">{item.authorName || "-"}</span>
                        </p>
                        <div className="flex flex-wrap items-center gap-2.5 mt-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3" /> {item.talentCount || 1} Talent
                          </span>
                          {item.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3" /> {item.location}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {brands.map((b) => {
                        const taken = Boolean(takeStatus[b]);
                        return (
                          <span
                            key={b}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              taken
                                ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                                : getBrandTheme(b).pill
                            }`}
                          >
                            {taken ? "✓ " : ""}{b}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500 font-medium">
                    Take Brand: <strong className="text-slate-800">{doneTakeCount}/{brands.length}</strong>
                  </span>
                  <span className="font-bold text-sky-700">Lihat & Kelola →</span>
                </div>
              </div>
            );
          };

          return (
            <div className="space-y-5">
              {activeScripts.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {activeScripts.map(renderScriptCard)}
                </div>
              )}

              {orderedScripts.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-amber-200/80">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wide text-amber-800">
                      Sudah Order ke Editor ({orderedScripts.length})
                    </h3>
                    <span className="text-[11px] font-medium text-amber-700">
                      Script yang sudah diteruskan ke antrean edit
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {orderedScripts.map(renderScriptCard)}
                  </div>
                </div>
              )}
            </div>
          );
        })()
      ) : (
        /* TAB 2: KALENDER SHOOT KHUSUS PRA-PRODUKSI */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-6 lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {MONTH_NAMES_ID[viewMonth.getMonth()]} {viewMonth.getFullYear()}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Hanya menampilkan script yang siap produksi
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(todayStr);
                    const now = new Date();
                    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setViewMonth((p) => new Date(p.getFullYear(), p.getMonth() - 1, 1))}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMonth((p) => new Date(p.getFullYear(), p.getMonth() + 1, 1))}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {DAY_NAMES_ID.map((d, idx) => (
                <span
                  key={d}
                  className={`text-[10px] font-bold py-1 ${idx === 0 ? "text-rose-500" : "text-slate-400"}`}
                >
                  {d}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) => {
                if (cell.type === "empty") return <div key={cell.key} className="h-9" />;
                const isSelected = cell.dateStr === selectedDate;
                const isToday = cell.dateStr === todayStr;
                const hasShoot = Boolean(cell.stats && cell.stats.total > 0);
                const hasPending = Boolean(cell.stats && cell.stats.pending > 0);
                const isPastOrToday = cell.dateStr <= todayStr;
                const isOverdue = isPastOrToday && hasPending && cell.dateStr < todayStr;

                const cellStyle = isSelected
                  ? "bg-sky-600 text-white font-bold shadow-xs"
                  : isOverdue
                  ? "bg-rose-50 text-rose-800 border border-rose-300 font-bold"
                  : hasPending
                  ? "bg-amber-50 text-amber-900 border border-amber-300 font-bold"
                  : hasShoot
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold"
                  : isToday
                  ? "bg-sky-50 text-sky-900 border border-sky-300 font-bold"
                  : "hover:bg-slate-100 text-slate-700";

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr)}
                    className={`h-9 rounded-xl flex flex-col items-center justify-center text-xs transition cursor-pointer ${cellStyle}`}
                  >
                    <span>{cell.day}</span>
                    {hasShoot && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                          isSelected
                            ? "bg-white"
                            : isOverdue
                            ? "bg-rose-500"
                            : hasPending
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="md:col-span-6 lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Jadwal Shoot {selectedDate === todayStr ? "Hari Ini" : formatIsoToShortId(selectedDate)}
                </h3>
                <p className="text-[11px] text-slate-500">{selectedDateShoots.length} konsep terjadwal</p>
              </div>
              {selectedDateShoots.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadShootScriptsPdf({
                      dateLabel: formatIsoToShortId(selectedDate),
                      shoots: selectedDateShoots,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Script (PDF)
                </button>
              )}
            </div>

            {selectedDateShoots.length === 0 ? (
              <div className="p-8 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                Belum ada jadwal shoot siap produksi pada tanggal{" "}
                <span className="font-semibold">{formatIsoToShortId(selectedDate)}</span>.
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedDateShoots.map((item) => {
                  const brands = Array.isArray(item.selectedBrands) ? item.selectedBrands : [];
                  const takeStatus = item.takeStatusByBrand || {};
                  return (
                    <div
                      key={item.docId || item.id}
                      onClick={() => openDetailModal(item)}
                      className="p-3 rounded-xl border border-slate-200 hover:border-sky-300 bg-slate-50/70 transition cursor-pointer space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                            {item.category}
                          </span>
                          <h4 className="text-xs font-bold text-slate-900 mt-1">{item.title}</h4>
                        </div>
                        {(() => {
                          const allBrandsTaken =
                            brands.length > 0 && brands.every((b) => Boolean(takeStatus[b]));
                          if (item.isOrdered) {
                            return (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-100 text-amber-800 border-amber-300 shrink-0">
                                Sudah Order Editor
                              </span>
                            );
                          }
                          if (item.status === SCRIPT_STATUSES.DONE_TAKE || allBrandsTaken) {
                            return (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200 shrink-0">
                                Selesai Take
                              </span>
                            );
                          }
                          return (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-sky-50 text-sky-700 border-sky-200 shrink-0">
                              {item.status}
                            </span>
                          );
                        })()}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3" /> {item.talentCount || 1} Talent
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" /> {item.location || "-"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {brands.map((b) => (
                          <span
                            key={b}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              takeStatus[b]
                                ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                                : "bg-white text-slate-600 border-slate-200"
                            }`}
                          >
                            {takeStatus[b] ? "☑ " : "☐ "}{b}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL FORM INPUT / EDIT SCRIPT WRITER */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-start lg:items-center justify-center bg-slate-950/60 backdrop-blur-2xs p-3 sm:p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar">
          <div className="w-full max-w-5xl shrink-0 lg:max-h-[92vh] bg-white rounded-3xl border border-slate-200 shadow-2xl lg:flex lg:flex-col lg:overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingScriptId ? "Edit Script & Storyboard" : "Form Script & Storyboard Baru"}
                </h2>
                <p className="text-xs text-slate-500">
                  Susun konsep, storyboard, dan variasi script per brand sebelum diajukan ke Brand Manager.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Kolom Kiri: Metadata & Storyboard */}
              <div className="lg:col-span-5 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Konsep</label>
                  <input
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Contoh: IN THIS ECONOMY / PROMO 1.1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-emerald-700 mb-1">Pilar Konten Video</label>
                    <select
                      value={formPilar}
                      onChange={(e) => setFormPilar(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50/40 text-xs text-emerald-900 font-semibold"
                    >
                      <option value="">Pilih Pilar Konten</option>
                      {formPilarOptions.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-amber-700 mb-1">Format Konten Video</label>
                    <select
                      value={formFormat}
                      onChange={(e) => setFormFormat(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/40 text-xs text-amber-900 font-semibold"
                    >
                      <option value="">Pilih Format Konten</option>
                      {formFormatOptions.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Opsi Keranjang Kuning</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormYellowBasket("dengan_keranjang")}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        formYellowBasket === "dengan_keranjang"
                          ? "bg-amber-50 border-amber-400 text-amber-900 shadow-2xs"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${formYellowBasket === "dengan_keranjang" ? "bg-amber-500" : "bg-slate-300"}`} />
                      Dengan Keranjang Kuning
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormYellowBasket("tanpa_keranjang")}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        formYellowBasket === "tanpa_keranjang"
                          ? "bg-slate-100 border-slate-400 text-slate-900 shadow-2xs"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${formYellowBasket === "tanpa_keranjang" ? "bg-slate-600" : "bg-slate-300"}`} />
                      Tanpa Keranjang Kuning
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pembuat Script</label>
                  <input
                    type="text"
                    value={formAuthor}
                    onChange={(e) => setFormAuthor(e.target.value)}
                    placeholder="Nama penulis"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Link Referensi</label>
                  <input
                    type="url"
                    value={formReferenceUrl}
                    onChange={(e) => setFormReferenceUrl(e.target.value)}
                    placeholder="https://vt.tiktok.com/..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Take</label>
                    <input
                      type="date"
                      value={formShootDate}
                      onChange={(e) => setFormShootDate(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Jml Talent</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={formTalentCount}
                      onChange={(e) => setFormTalentCount(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Lokasi</label>
                    <input
                      type="text"
                      value={formLocation}
                      onChange={(e) => setFormLocation(e.target.value)}
                      placeholder="Outdoor / Gudang"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700">Storyboard (Gambar)</label>
                    <label className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-sky-400 text-[11px] font-semibold text-sky-700 cursor-pointer">
                      Upload Gambar
                      <input type="file" accept="image/*" onChange={handleStoryboardUpload} className="hidden" />
                    </label>
                  </div>
                  <input
                    type="url"
                    value={formStoryboardUrl.startsWith("data:") ? "" : formStoryboardUrl}
                    onChange={(e) => setFormStoryboardUrl(e.target.value)}
                    placeholder="Atau tempel URL gambar storyboard..."
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                  {formStoryboardUrl && (
                    <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-white">
                      <img src={formStoryboardUrl} alt="Storyboard preview" className="w-full max-h-40 object-contain" />
                      <button
                        type="button"
                        onClick={() => setFormStoryboardUrl("")}
                        className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-slate-900/75 text-white cursor-pointer"
                        title="Hapus gambar"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Kolom Kanan: Multi-Brand Script */}
              <div className="lg:col-span-7 flex flex-col gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Pilih Brand / Akun TikTok
                  </label>
                  {accountEntries.length === 0 ? (
                    <div className="px-3 py-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
                      Belum ada Akun TikTok tersimpan. Tambahkan akun TikTok di Dashboard terlebih dahulu.
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {accountEntries.map((entry) => {
                        const brand = entry.brandKey;
                        const active = formBrands.includes(brand);
                        return (
                          <button
                            key={brand}
                            type="button"
                            onClick={() => toggleFormBrand(brand)}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                              active
                                ? getBrandTheme(brand).tabActive
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            {active ? "✓ " : "+ "}{entry.displayLabel}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Pembatas antara Pilihan Brand dan Script Brand */}
                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Pilihan Script Brand ({formBrands.length})
                    </span>

                    {formBrands.length > 1 && (
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-slate-500">Salin dari:</span>
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) handleCopyScriptFromOtherBrand(e.target.value);
                          }}
                          className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] bg-white"
                        >
                          <option value="">Pilih brand...</option>
                          {formBrands
                            .filter((b) => b !== formActiveBrand && String(formScriptsByBrand[b] || "").trim())
                            .map((b) => (
                              <option key={b} value={b}>{b}</option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {formBrands.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pb-1">
                      {formBrands.map((brand) => (
                        <button
                          key={brand}
                          type="button"
                          onClick={() => setFormActiveBrand(brand)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            formActiveBrand === brand
                              ? getBrandTheme(brand).tabActive
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Script {brand}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex-1 flex flex-col">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Naskah Script — <span className="text-sky-700">{formActiveBrand}</span>
                  </label>
                  <textarea
                    rows={12}
                    value={formScriptsByBrand[formActiveBrand] || ""}
                    onChange={(e) =>
                      setFormScriptsByBrand((prev) => ({
                        ...prev,
                        [formActiveBrand]: e.target.value,
                      }))
                    }
                    placeholder={`Tulis dialog / VO / teks layar untuk ${formActiveBrand}...\nContoh:\nHook: "Eh eh, tunggu dulu! Jangan di-scroll!"\nBody: ...\nCTA: "Cek keranjang kuning sekarang!"`}
                    className="w-full flex-1 px-3.5 py-2.5 rounded-2xl border border-slate-200 text-xs leading-relaxed font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Batal
              </button>
              {(() => {
                const editingScriptObj = editingScriptId
                  ? (Array.isArray(scripts) ? scripts : []).find((s) => (s.docId || s.id) === editingScriptId)
                  : null;
                const isEditingDoneTake = editingScriptObj?.status === SCRIPT_STATUSES.DONE_TAKE;
                if (isEditingDoneTake) {
                  return (
                    <button
                      type="button"
                      disabled={isSavingForm}
                      onClick={() => handleSubmitForm(SCRIPT_STATUSES.DONE_TAKE)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Simpan Perubahan
                    </button>
                  );
                }
                return (
                  <>
                    <button
                      type="button"
                      disabled={isSavingForm}
                      onClick={() => handleSubmitForm(SCRIPT_STATUSES.DRAFT)}
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      Simpan Draft
                    </button>
                    <button
                      type="button"
                      disabled={isSavingForm}
                      onClick={() => handleSubmitForm(SCRIPT_STATUSES.APPROVED_SHOOT)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Siap Produksi
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DETAIL & REVIEW BM & CHECKLIST TAKE */}
      {activeDetailScript && (
        <div className="fixed inset-0 z-50 flex items-start lg:items-center justify-center bg-slate-950/60 backdrop-blur-2xs p-3 sm:p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar">
          <div className="w-full max-w-4xl shrink-0 lg:max-h-[92vh] bg-white rounded-3xl border border-slate-200 shadow-2xl lg:flex lg:flex-col lg:overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">
                    {activeDetailScript.category || "Konten"}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                      (STATUS_BADGE_MAP[activeDetailScript.status] || STATUS_BADGE_MAP[SCRIPT_STATUSES.DRAFT]).badge
                    }`}
                  >
                    {activeDetailScript.status}
                  </span>
                  {activeDetailScript.shootDate && (
                    <span className="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-bold">
                      Jadwal Take: {formatIsoToShortId(activeDetailScript.shootDate)}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold text-slate-900">{activeDetailScript.title}</h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canManageScripts && (
                  <button
                    type="button"
                    disabled={isAuditor}
                    onClick={() => {
                      if (isAuditor) {
                        if (typeof onAuditorLocked === "function") onAuditorLocked();
                        return;
                      }
                      const target = activeDetailScript;
                      setDetailScriptId(null);
                      openEditModal(target);
                    }}
                    title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 ${
                      isAuditor ? "cursor-not-allowed" : "hover:bg-slate-50 cursor-pointer"
                    }`}
                  >
                    {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />} Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailScriptId(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5 space-y-3">
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                    <div><span className="text-slate-500">Pembuat Script:</span> <strong>{activeDetailScript.authorName || "-"}</strong></div>
                    <div><span className="text-slate-500">Jumlah Talent:</span> <strong>{activeDetailScript.talentCount || 1} orang</strong></div>
                    <div><span className="text-slate-500">Lokasi:</span> <strong>{activeDetailScript.location || "-"}</strong></div>
                    {activeDetailScript.referenceUrl && (
                      <div className="pt-1">
                        <a
                          href={activeDetailScript.referenceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Buka Link Referensi
                        </a>
                      </div>
                    )}
                  </div>

                  {activeDetailScript.storyboardUrl && (
                    <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50">
                      <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
                        <span>Storyboard Visual</span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => downloadStoryboardImage(activeDetailScript.storyboardUrl, activeDetailScript.title)}
                            className="inline-flex items-center gap-1 text-emerald-700 hover:underline cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" /> Download
                          </button>
                          <button
                            type="button"
                            onClick={() => setLightboxImageUrl(activeDetailScript.storyboardUrl)}
                            className="inline-flex items-center gap-1 text-sky-700 hover:underline cursor-pointer"
                          >
                            <ZoomIn className="w-3.5 h-3.5" /> Perbesar
                          </button>
                        </div>
                      </div>
                      <img
                        src={activeDetailScript.storyboardUrl}
                        alt="Storyboard"
                        onClick={() => setLightboxImageUrl(activeDetailScript.storyboardUrl)}
                        className="w-full max-h-56 object-contain cursor-zoom-in bg-white"
                      />
                    </div>
                  )}

                  {/* Checklist Take per Brand & Link Mentahan */}
                  {(() => {
                    const canEditTakeAndRaw = canManageScripts;
                    return (
                  <div className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <ClipboardCheck className="w-4 h-4 text-emerald-600" />
                        Keterangan Take per Brand
                      </div>
                      {activeDetailScript.isOrdered ? (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-800">
                          Sudah Order Editor
                        </span>
                      ) : activeDetailScript.status === SCRIPT_STATUSES.DONE_TAKE ||
                        ((activeDetailScript.selectedBrands || []).length > 0 &&
                          (activeDetailScript.selectedBrands || []).every((b) =>
                            Boolean(activeDetailScript.takeStatusByBrand?.[b])
                          )) ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-300 text-[10px] font-bold text-emerald-800">
                          Selesai Take
                        </span>
                      ) : canEditTakeAndRaw ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-800">
                          Siap Ambil Konten
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                          Hanya Lihat
                        </span>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      {(activeDetailScript.selectedBrands || []).map((brand) => {
                        const checked = Boolean(activeDetailScript.takeStatusByBrand?.[brand]);
                        const brandRawVal =
                          rawFootageDrafts[brand] !== undefined
                            ? rawFootageDrafts[brand]
                            : String(activeDetailScript.rawFootageByBrand?.[brand] || "");
                        return (
                          <div
                            key={brand}
                            className={`p-2.5 rounded-xl border border-slate-200 space-y-2 ${
                              canEditTakeAndRaw ? "bg-white" : "bg-slate-50/70 opacity-75"
                            }`}
                          >
                            <label
                              className={`flex items-center justify-between gap-2 text-xs ${
                                canEditTakeAndRaw ? "cursor-pointer" : "cursor-not-allowed"
                              }`}
                            >
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-slate-800">Take {brand}</span>
                                {activeDetailScript.isOrdered ? (
                                  <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[9.5px] font-bold">
                                    Sudah Order
                                  </span>
                                ) : checked ? (
                                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[9.5px] font-bold">
                                    Siap Kirim
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 text-[9.5px] font-bold">
                                    Belum Take
                                  </span>
                                )}
                              </div>
                              <input
                                type="checkbox"
                                disabled={!canEditTakeAndRaw || (!checked && !brandRawVal.trim())}
                                title={!checked && !brandRawVal.trim() ? "Isi/paste link Google Drive terlebih dahulu" : undefined}
                                checked={checked}
                                onChange={() => {
                                  if (canEditTakeAndRaw && onToggleTakeBrand) {
                                    if (!checked && !brandRawVal.trim()) return;
                                    // Kirim link draft hanya jika memang diisi agar tidak menimpa link tersimpan dengan undefined
                                    const currentDraft =
                                      typeof rawFootageDrafts[brand] === "string" && rawFootageDrafts[brand].trim()
                                        ? rawFootageDrafts[brand].trim()
                                        : null;
                                    onToggleTakeBrand(activeDetailScript, brand, !checked, currentDraft);
                                  }
                                }}
                                className="w-4 h-4 accent-emerald-600 disabled:cursor-not-allowed cursor-pointer"
                              />
                            </label>
                            <div className="space-y-1">
                              <label className="block text-[10.5px] font-semibold text-slate-500">
                                Link Mentahan {brand} (Google Drive)
                              </label>
                              <input
                                type="url"
                                disabled={!canEditTakeAndRaw}
                                value={brandRawVal}
                                onChange={(e) =>
                                  setRawFootageDrafts((prev) => ({
                                    ...prev,
                                    [brand]: e.target.value,
                                  }))
                                }
                                onPaste={(e) => {
                                  if (!canEditTakeAndRaw) return;
                                  const pasted = String(e.clipboardData?.getData("text") || "").trim();
                                  if (!pasted) return;
                                  if (/^https?:\/\//i.test(pasted)) {
                                    setRawFootageDrafts((prev) => ({ ...prev, [brand]: pasted }));
                                    if (onToggleTakeBrand) {
                                      // Otomatis simpan link sekaligus centang Take
                                      onToggleTakeBrand(activeDetailScript, brand, true, pasted);
                                    } else if (onUpdateRawFootage) {
                                      onUpdateRawFootage(activeDetailScript, brand, pasted);
                                    }
                                  }
                                }}
                                onBlur={(e) => {
                                  if (!canEditTakeAndRaw) return;
                                  const nextVal = String(e.target.value || "").trim();
                                  const savedVal = String(activeDetailScript.rawFootageByBrand?.[brand] || "").trim();
                                  if (nextVal !== savedVal && (!nextVal || /^https?:\/\//i.test(nextVal))) {
                                    if (nextVal && onToggleTakeBrand) {
                                      onToggleTakeBrand(activeDetailScript, brand, true, nextVal);
                                    } else if (onUpdateRawFootage) {
                                      onUpdateRawFootage(activeDetailScript, brand, nextVal);
                                    }
                                  }
                                }}
                                placeholder={`Paste link Google Drive (${brand})...`}
                                className="w-full min-w-0 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                    );
                  })()}
                </div>

                {/* Kolom Kanan Detail: Script per Brand + Action */}
                <div className="md:col-span-7 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(activeDetailScript.selectedBrands || []).map((brand) => (
                      <button
                        key={brand}
                        type="button"
                        onClick={() => setDetailBrandTab(brand)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          detailBrandTab === brand
                            ? getBrandTheme(brand).tabActive
                            : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}
                      >
                        {brand}
                      </button>
                    ))}
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex-1 min-h-[220px] whitespace-pre-wrap text-xs text-slate-800 leading-relaxed">
                    {activeDetailScript.scriptsByBrand?.[detailBrandTab] ||
                      `Belum ada naskah script untuk brand ${detailBrandTab}.`}
                  </div>

                  {/* Panel Catatan Brand Manager (disembunyikan jika sudah Selesai Take / Sudah Order) */}
                  {isBrandManager &&
                    activeDetailScript.status !== SCRIPT_STATUSES.DONE_TAKE &&
                    activeDetailScript.isOrdered !== true && (
                    <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200 space-y-2.5">
                      <div className="text-xs font-bold text-slate-800">
                        Catatan Brand Manager
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={revisionNoteDraft}
                          onChange={(e) => setRevisionNoteDraft(e.target.value)}
                          placeholder="Tulis catatan atau feedback untuk script writer..."
                          className="flex-1 px-3 py-1.5 rounded-xl border border-sky-200 bg-white text-xs"
                        />
                        <button
                          type="button"
                          disabled={isAuditor}
                          onClick={async () => {
                            if (!revisionNoteDraft.trim()) return;
                            if (onSaveScript) {
                              await onSaveScript({
                                existingId: activeDetailScript.docId || activeDetailScript.id,
                                payload: { ...activeDetailScript, revisionNote: revisionNoteDraft.trim() },
                              });
                              setRevisionNoteDraft("");
                            }
                            setDetailScriptId(null);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Simpan Catatan
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Bridge: Kirim ke Order Editor */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    {canManageScripts && onDeleteScript ? (
                      <button
                        type="button"
                        disabled={isAuditor}
                        onClick={() => {
                          if (isAuditor) {
                            if (typeof onAuditorLocked === "function") onAuditorLocked();
                            return;
                          }
                          onDeleteScript(activeDetailScript);
                          setDetailScriptId(null);
                        }}
                        title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 text-rose-600 text-xs font-semibold ${
                          isAuditor ? "cursor-not-allowed" : "hover:bg-rose-50 cursor-pointer"
                        }`}
                      >
                        {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />} Hapus
                      </button>
                    ) : <span />}

                    {typeof onSendToOrder === "function" && canManageScripts && (() => {
                      const isApproved =
                        activeDetailScript.status === SCRIPT_STATUSES.APPROVED_SHOOT ||
                        activeDetailScript.status === SCRIPT_STATUSES.DONE_TAKE;

                      // Gunakan link dari draft jika ada, fallback ke link yang sudah tersimpan di Firestore
                      const currentDraftLink = String(
                        rawFootageDrafts[detailBrandTab] ?? activeDetailScript.rawFootageByBrand?.[detailBrandTab] ?? ""
                      ).trim();
                      const isBrandTaken = Boolean(activeDetailScript.takeStatusByBrand?.[detailBrandTab]);

                      // Kesiapan kirim brand aktif
                      const readyToSend = isApproved && isBrandTaken && Boolean(currentDraftLink);

                      if (!isApproved) return null;

                      // Helper untuk menyiapkan payload script dengan link terbaru
                      const getUpdatedScript = (brand) => {
                        const brandLink = rawFootageDrafts[brand] || activeDetailScript.rawFootageByBrand?.[brand] || "";
                        return {
                          ...activeDetailScript,
                          rawFootageByBrand: {
                            ...activeDetailScript.rawFootageByBrand,
                            [brand]: brandLink
                          },
                          // Tambahkan field flat untuk kompatibilitas form order
                          rawFootageUrl: brandLink
                        };
                      };

                      const handleSend = (brand) => {
                        onSendToOrder(getUpdatedScript(brand), brand);
                        setDetailScriptId(null);
                      };

                      const handleSendAll = () => {
                        const brands = activeDetailScript.selectedBrands || [];
                        if (brands.length === 0) return;

                        // Bangun payload dengan link RAW Footage per-brand untuk semua brand
                        const rawFootageByBrandAll = {};
                        brands.forEach((b) => {
                          rawFootageByBrandAll[b] =
                            rawFootageDrafts[b] ||
                            activeDetailScript.rawFootageByBrand?.[b] ||
                            "";
                        });

                        const scriptWithAllLinks = {
                          ...activeDetailScript,
                          rawFootageByBrand: {
                            ...activeDetailScript.rawFootageByBrand,
                            ...rawFootageByBrandAll,
                          },
                          // Flat field untuk kompatibilitas form order (brand pertama)
                          rawFootageUrl: rawFootageByBrandAll[brands[0]] || "",
                        };

                        // Kirim semua brand sekaligus dalam satu payload array
                        // Ini akan memicu modal Order Editor dengan semua akun terpilih
                        onSendToOrder(scriptWithAllLinks, brands);
                        setDetailScriptId(null);
                      };

                      return (
                        <div className="flex flex-col gap-2 w-full">
                          <button
                            type="button"
                            onClick={() => handleSend(detailBrandTab)}
                            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                              readyToSend
                                ? "bg-slate-900 hover:bg-slate-800 text-white"
                                : "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
                            }`}
                          >
                            <Video className="w-3.5 h-3.5" />
                            {activeDetailScript.isOrdered
                              ? `Kirim Ulang "${detailBrandTab}"`
                              : readyToSend
                              ? `Kirim "${detailBrandTab}" ke Order Editor`
                              : `Kirim Manual "${detailBrandTab}"`}
                          </button>
                          {(activeDetailScript.selectedBrands || []).length > 1 && (() => {
                            const allBrands = activeDetailScript.selectedBrands || [];
                            const missingCount = allBrands.filter((b) => {
                              const lnk = String(
                                rawFootageDrafts[b] ?? activeDetailScript.rawFootageByBrand?.[b] ?? ""
                              ).trim();
                              return !/^https?:\/\//i.test(lnk);
                            }).length;
                            const allBrandsHaveLinks = missingCount === 0;
                            return (
                              <button
                                type="button"
                                disabled={!allBrandsHaveLinks}
                                title={
                                  allBrandsHaveLinks
                                    ? undefined
                                    : `Masih ada ${missingCount} brand yang belum memiliki link RAW Footage valid`
                                }
                                onClick={handleSendAll}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer"
                              >
                                <Video className="w-3.5 h-3.5" />
                                {allBrandsHaveLinks
                                  ? `Kirim Semua Brand (${allBrands.length})`
                                  : `Kirim Semua Brand (${missingCount} link belum diisi)`}
                              </button>
                            );
                          })()}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Daftar Script KPI */}
      {kpiModalKey && (() => {
        const KPI_MODAL_CFG = {
          draft_revision: {
            badge: "Draft & Revisi",
            badgeClass: "bg-slate-100 text-slate-700",
            title: "Daftar Script Draft & Revisi",
            emptyText: "Tidak ada script dalam status Draft atau Revisi.",
            match: (s) =>
              s?.status === SCRIPT_STATUSES.DRAFT || s?.status === SCRIPT_STATUSES.REVISION,
          },
          ready: {
            badge: "Siap Produksi",
            badgeClass: "bg-sky-100 text-sky-800",
            title: "Daftar Script Siap Produksi",
            emptyText: "Belum ada script yang siap produksi.",
            match: (s) => {
              const hasTake = s?.status === SCRIPT_STATUSES.DONE_TAKE || (s?.takeStatusByBrand && Object.values(s.takeStatusByBrand).some(Boolean));
              return s?.status === SCRIPT_STATUSES.APPROVED_SHOOT && !hasTake && s?.isOrdered !== true;
            },
          },
          done_take: {
            badge: "Selesai Take",
            badgeClass: "bg-emerald-100 text-emerald-800",
            title: "Daftar Script Selesai Take",
            emptyText: "Belum ada script yang berstatus Selesai Take.",
            match: (s) => {
              const hasTake = s?.status === SCRIPT_STATUSES.DONE_TAKE || (s?.takeStatusByBrand && Object.values(s.takeStatusByBrand).some(Boolean));
              return hasTake && s?.isOrdered !== true;
            },
          },
          ordered: {
            badge: "Sudah Order Editor",
            badgeClass: "bg-amber-100 text-amber-800",
            title: "Daftar Script Sudah Order ke Editor",
            emptyText: "Belum ada script yang di-order ke video editor.",
            match: (s) => s?.isOrdered === true,
          },
        };
        const cfg = KPI_MODAL_CFG[kpiModalKey] || KPI_MODAL_CFG.ready;
        const modalScripts = (Array.isArray(scripts) ? scripts : []).filter(cfg.match);
        return (
          <div
            onClick={() => setKpiModalKey(null)}
            className="fixed inset-0 z-50 flex items-start lg:items-center justify-center bg-slate-950/60 backdrop-blur-2xs p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl shrink-0 lg:max-h-[82vh] bg-white rounded-3xl border border-slate-200 shadow-2xl lg:flex lg:flex-col lg:overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
                <div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${cfg.badgeClass}`}
                  >
                    {cfg.badge}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 mt-1">
                    {cfg.title} ({modalScripts.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setKpiModalKey(null)}
                  className="p-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {modalScripts.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                    {cfg.emptyText}
                  </div>
                ) : kpiModalKey === "ordered" ? (
                  modalScripts.flatMap((s) => {
                    const sId = s.docId || s.id;
                    const brandsArr =
                      Array.isArray(s.selectedBrands) && s.selectedBrands.length > 0
                        ? s.selectedBrands
                        : Array.isArray(s.brands) && s.brands.length > 0
                        ? s.brands
                        : [s.accountName || s.brand || "-"];
                    return brandsArr.map((brandName, idx) => {
                      const chipTheme = BRAND_CHIP_THEMES[idx % BRAND_CHIP_THEMES.length];
                      return (
                        <button
                          key={`${sId}_${brandName}`}
                          type="button"
                          onClick={() => {
                            setKpiModalKey(null);
                            openDetailModal(s, brandName);
                          }}
                          className="w-full text-left p-3.5 rounded-2xl border border-slate-200 hover:border-amber-400 bg-slate-50/70 hover:bg-amber-50/40 transition cursor-pointer flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${chipTheme}`}>
                                {brandName}
                              </span>
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {s.title || "Untitled Script"}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">
                              {s.shootDate ? `Shoot: ${s.shootDate}` : "Tanpa tanggal shoot"}
                              {s.location ? ` · Lokasi: ${s.location}` : ""}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-sky-700 shrink-0">
                            Buka →
                          </span>
                        </button>
                      );
                    });
                  })
                ) : (
                  modalScripts.map((s) => {
                    const sId = s.docId || s.id;
                    const brandsList =
                      Array.isArray(s.selectedBrands) && s.selectedBrands.length > 0
                        ? s.selectedBrands.join(", ")
                        : Array.isArray(s.brands) && s.brands.length > 0
                        ? s.brands.join(", ")
                        : s.accountName || s.brand || "-";
                    return (
                      <button
                        key={sId}
                        type="button"
                        onClick={() => {
                          setKpiModalKey(null);
                          openDetailModal(s);
                        }}
                        className="w-full text-left p-3.5 rounded-2xl border border-slate-200 hover:border-sky-400 bg-slate-50/70 hover:bg-sky-50/40 transition cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {s.title || "Tanpa Judul"}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-semibold text-slate-700">{brandsList}</span>
                            {s.shootDate && <span>· Shoot: {s.shootDate}</span>}
                            {s.location && <span>· Lokasi: {s.location}</span>}
                            {s.author && <span>· Penulis: {s.author}</span>}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-sky-700 shrink-0">
                          Buka →
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Lightbox Zoom Storyboard (Centered + 2-finger pinch zoom & double-tap zoom) */}
      {lightboxImageUrl &&
        typeof document !== "undefined" &&
        createPortal(
          <StoryboardLightbox
            src={lightboxImageUrl}
            title={activeDetailScript?.title}
            onClose={() => setLightboxImageUrl("")}
          />,
          document.body
        )}
    </div>
  );
}

export async function downloadStoryboardImage(src, titleHint = "storyboard") {
  if (!src) return;
  const safeBase =
    String(titleHint || "storyboard")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "storyboard";

  let ext = "jpg";
  if (/^data:image\/(png|jpeg|jpg|webp|gif)/i.test(src)) {
    const mime = RegExp.$1.toLowerCase();
    ext = mime === "jpeg" ? "jpg" : mime;
  } else {
    const match = String(src).split("?")[0].match(/\.(png|jpe?g|webp|gif)$/i);
    if (match) {
      ext = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
    }
  }
  const filename = safeBase.startsWith("storyboard") ? `${safeBase}.${ext}` : `storyboard-${safeBase}.${ext}`;

  const isHttp = /^https?:\/\//i.test(src);
  if (typeof window !== "undefined") {
    // macOS WKWebView: always delegate both http(s) and data: URLs to native downloadFile
    // so WKWebView never navigates the main frame ("Frame load interrupted").
    if (window.webkit?.messageHandlers?.downloadFile) {
      window.webkit.messageHandlers.downloadFile.postMessage({ url: src, filename });
      return;
    }
    if (isHttp && window.AndroidBridge?.downloadFile) {
      window.AndroidBridge.downloadFile(src, filename);
      return;
    }
  }

  const triggerAnchor = (href, openBlank = false) => {
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    if (openBlank) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (!isHttp) {
    triggerAnchor(src, false);
    return;
  }

  try {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    triggerAnchor(blobUrl, false);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  } catch {
    triggerAnchor(src, true);
  }
}

export function StoryboardLightbox({ src, title, onClose }) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const gestureRef = React.useRef({
    pinching: false,
    panning: false,
    startDist: 0,
    startScale: 1,
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
    lastTap: 0,
  });

  const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const clampScale = (s) => Math.min(4, Math.max(1, Number(s.toFixed(3))));

  const handleTouchStart = (e) => {
    const g = gestureRef.current;
    if (e.touches.length === 2) {
      e.stopPropagation();
      g.pinching = true;
      g.panning = false;
      g.startDist = getTouchDist(e.touches[0], e.touches[1]);
      g.startScale = scale;
      return;
    }
    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - g.lastTap < 280) {
        e.stopPropagation();
        if (scale > 1.05) {
          setScale(1);
          setOffset({ x: 0, y: 0 });
        } else {
          setScale(2.2);
          setOffset({ x: 0, y: 0 });
        }
        g.lastTap = 0;
        return;
      }
      g.lastTap = now;
      if (scale > 1.02) {
        e.stopPropagation();
        g.panning = true;
        g.pinching = false;
        g.startX = e.touches[0].clientX;
        g.startY = e.touches[0].clientY;
        g.startOffsetX = offset.x;
        g.startOffsetY = offset.y;
      }
    }
  };

  const handleTouchMove = (e) => {
    const g = gestureRef.current;
    if (g.pinching && e.touches.length === 2 && g.startDist > 0) {
      e.preventDefault();
      e.stopPropagation();
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      const nextScale = clampScale(g.startScale * (dist / g.startDist));
      setScale(nextScale);
      if (nextScale <= 1.02) setOffset({ x: 0, y: 0 });
      return;
    }
    if (g.panning && e.touches.length === 1 && scale > 1.02) {
      e.preventDefault();
      e.stopPropagation();
      const dx = e.touches[0].clientX - g.startX;
      const dy = e.touches[0].clientY - g.startY;
      const limit = Math.max(120, (scale - 1) * 260);
      setOffset({
        x: Math.max(-limit, Math.min(limit, g.startOffsetX + dx)),
        y: Math.max(-limit, Math.min(limit, g.startOffsetY + dy)),
      });
    }
  };

  const handleTouchEnd = () => {
    const g = gestureRef.current;
    g.pinching = false;
    g.panning = false;
    if (scale <= 1.02) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
    }
  };

  const adjustZoom = (delta) => {
    setScale((prev) => {
      const next = clampScale(prev + delta);
      if (next <= 1.02) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  return (
    <div
      onClick={onClose}
      style={{
        backgroundColor: "rgba(2, 6, 23, 0.94)",
        touchAction: "none",
      }}
      className="fixed inset-0 z-[120] overflow-hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="fixed top-4 right-4 z-[122] flex items-center gap-1.5"
      >
        <button
          type="button"
          onClick={() => adjustZoom(-0.5)}
          aria-label="Perkecil"
          className="px-2.5 py-2 rounded-full bg-white/90 text-slate-900 text-xs font-bold shadow-lg cursor-pointer"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => {
            setScale(1);
            setOffset({ x: 0, y: 0 });
          }}
          aria-label="Reset zoom"
          className="px-2.5 py-2 rounded-full bg-white/90 text-slate-900 text-[11px] font-bold shadow-lg cursor-pointer min-w-[46px]"
        >
          {Math.round(scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() => adjustZoom(0.5)}
          aria-label="Perbesar"
          className="px-2.5 py-2 rounded-full bg-white/90 text-slate-900 text-xs font-bold shadow-lg cursor-pointer"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => downloadStoryboardImage(src, title)}
          aria-label="Download storyboard"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-lg cursor-pointer transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pratinjau gambar"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-slate-900 text-xs font-bold shadow-lg cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>Tutup</span>
        </button>
      </div>

      {/* Table-cell vertical centering avoids Android WebView flex collapse bugs */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          display: "table",
          width: "100%",
          height: "100%",
          touchAction: "none",
        }}
      >
        <div
          style={{
            display: "table-cell",
            verticalAlign: "middle",
            textAlign: "center",
            padding: "64px 12px 24px 12px",
          }}
        >
          <img
            src={src}
            alt="Storyboard Zoom"
            draggable={false}
            onClick={(e) => e.stopPropagation()}
            style={{
              display: "inline-block",
              width: "100%",
              height: "auto",
              maxWidth: "760px",
              backgroundColor: "#ffffff",
              borderRadius: "12px",
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transformOrigin: "center center",
              transition: gestureRef.current.pinching || gestureRef.current.panning ? "none" : "transform 0.12s ease-out",
              userSelect: "none",
              WebkitUserSelect: "none",
              touchAction: "none",
            }}
          />
        </div>
      </div>
    </div>
  );
}
