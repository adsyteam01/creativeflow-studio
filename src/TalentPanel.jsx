import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderUp,
  Lock,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  Upload,
  UserCheck,
  X,
  ZoomIn,
} from "lucide-react";
import { TALENT_SUBMISSION_STATUSES } from "./workflowRules.js";
import { StoryboardLightbox, downloadStoryboardImage, compressStoryboardFile } from "./PreProductionPanel.jsx";
import AnimatedNumber from "./AnimatedNumber.jsx";

const STATUS_STYLE = {
  [TALENT_SUBMISSION_STATUSES.ASSIGNED]: {
    badge: "bg-sky-50 text-sky-700 border-sky-200",
    dot: "bg-sky-500",
    cardBorder: "border-sky-200/80",
    stepIndex: 0,
  },
  [TALENT_SUBMISSION_STATUSES.REVIEW]: {
    badge: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
    cardBorder: "border-amber-200/80",
    stepIndex: 2,
  },
  [TALENT_SUBMISSION_STATUSES.REVISION]: {
    badge: "bg-rose-50 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
    cardBorder: "border-rose-200/90",
    stepIndex: 3,
  },
  [TALENT_SUBMISSION_STATUSES.APPROVED]: {
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
    cardBorder: "border-emerald-200/80",
    stepIndex: 3,
  },
};

const FLOW_STEPS = [
  { key: "script", label: "Script / Produk" },
  { key: "upload", label: "Upload RAW" },
  { key: "review", label: "Review" },
  { key: "decision", label: "ACC / Revisi" },
];

function extractFirstCleanUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const m = s.match(/https?:\/\/[^\s]+/i);
  if (!m) return s;
  const first = m[0];
  const secondIdx = first.slice(8).search(/https?:\/\//i);
  return secondIdx >= 0 ? first.slice(0, secondIdx + 8) : first;
}

function formatDateId(iso) {
  const s = String(iso || "").trim();
  if (!s) return "-";
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return s;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export default function TalentPanel({
  submissions = [],
  tiktokAccounts = [],
  teamUsers = [],
  pilarTypes = [],
  formatTypes = [],
  currentUser = null,
  isTalent = false,
  canReview = false,
  isAuditor = false,
  onAuditorLocked,
  onCreateSubmission,
  onSubmitRaw,
  onReviewSubmission,
  onSendToEditor,
  onDeleteSubmission,
  externalOpenId = null,
  onClearExternalOpenId,
}) {
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeId, setActiveId] = useState(null);
  const [lightboxUrl, setLightboxUrl] = useState("");
  const [lightboxTitle, setLightboxTitle] = useState("");

  // Upload RAW form inside detail modal
  const [rawUrlDraft, setRawUrlDraft] = useState("");
  const [talentNoteDraft, setTalentNoteDraft] = useState("");
  const [isSubmittingRaw, setIsSubmittingRaw] = useState(false);

  // Review form inside detail modal
  const [showRevisionForm, setShowRevisionForm] = useState(false);
  const [revisionNoteDraft, setRevisionNoteDraft] = useState("");
  const [reviewOrderDeadline, setReviewOrderDeadline] = useState("");
  const [reviewOrderPriority, setReviewOrderPriority] = useState("Normal");
  const [reviewOrderEditor, setReviewOrderEditor] = useState("");
  const [isReviewing, setIsReviewing] = useState(false);
  const [isSendingToEditor, setIsSendingToEditor] = useState(false);

  // Create new Script/Produk modal (Talent or BM)
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCompressingStoryboard, setIsCompressingStoryboard] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: "",
    accountName: "",
    pillar: "",
    contentType: "",
    talentCount: 1,
    shootDate: "",
    location: "",
    yellowBasketType: "dengan_keranjang",
    assignedTalentEmail: "",
    referenceUrl: "",
    scriptText: "",
    storyboardUrl: "",
    rawFootageUrl: "",
  });

  const talentUsers = useMemo(
    () =>
      (Array.isArray(teamUsers) ? teamUsers : []).filter(
        (u) => String(u?.role || "").toLowerCase() === "talent"
      ),
    [teamUsers]
  );

  const editorUsers = useMemo(
    () =>
      (Array.isArray(teamUsers) ? teamUsers : []).filter((u) =>
        String(u?.role || "").toLowerCase().includes("editor")
      ),
    [teamUsers]
  );

  const accountOptions = useMemo(() => {
    const map = new Map();
    (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).forEach((a) => {
      const handle = String(a?.accountName || "").trim();
      const brand = String(a?.brandName || "").trim();
      const value = handle || brand;
      if (!value) return;
      if (!map.has(value)) {
        const label =
          brand && handle && brand.toLowerCase() !== handle.toLowerCase()
            ? `${handle} — ${brand}`
            : value;
        map.set(value, { value, brand: brand || handle, handle: handle || brand, label, account: a });
      }
    });
    return Array.from(map.values());
  }, [tiktokAccounts]);

  const pilarSet = useMemo(
    () => new Set((Array.isArray(pilarTypes) ? pilarTypes : []).map((t) => String(t).trim().toLowerCase())),
    [pilarTypes]
  );
  const formatSet = useMemo(
    () => new Set((Array.isArray(formatTypes) ? formatTypes : []).map((t) => String(t).trim().toLowerCase())),
    [formatTypes]
  );

  const selectedBrandPillarAndFormat = useMemo(() => {
    const selectedAccount = accountOptions.find((a) => a.value === createForm.accountName)?.account;
    const rawTypes = Array.isArray(selectedAccount?.contentTypes)
      ? selectedAccount.contentTypes.map((t) => String(t || "").trim()).filter(Boolean)
      : [];

    if (!createForm.accountName) {
      return {
        pillars: Array.isArray(pilarTypes) ? pilarTypes : [],
        formats: Array.isArray(formatTypes) ? formatTypes : [],
      };
    }

    const dbPillars = [];
    const dbFormats = [];
    rawTypes.forEach((t) => {
      const low = t.toLowerCase();
      if (pilarSet.has(low)) {
        if (!dbPillars.includes(t)) dbPillars.push(t);
      } else if (formatSet.has(low)) {
        if (!dbFormats.includes(t)) dbFormats.push(t);
      } else {
        if (!dbFormats.includes(t)) dbFormats.push(t);
      }
    });

    return {
      pillars: dbPillars.length > 0 ? dbPillars : Array.isArray(pilarTypes) ? pilarTypes : [],
      formats: dbFormats.length > 0 ? dbFormats : Array.isArray(formatTypes) ? formatTypes : [],
    };
  }, [accountOptions, createForm.accountName, pilarTypes, formatTypes, pilarSet, formatSet]);

  const scopedSubmissions = useMemo(() => {
    const list = Array.isArray(submissions) ? submissions : [];
    if (!isTalent) return list;
    const myEmail = String(currentUser?.email || "").trim().toLowerCase();
    const myUid = String(currentUser?.uid || currentUser?.id || "").trim();
    return list.filter((item) => {
      const assignedEmail = String(item?.assignedTalentEmail || "").trim().toLowerCase();
      const assignedUid = String(item?.assignedTalentUid || "").trim();
      if (!assignedEmail && !assignedUid) return true;
      return (myEmail && assignedEmail === myEmail) || (myUid && assignedUid === myUid);
    });
  }, [submissions, isTalent, currentUser]);

  const counts = useMemo(() => {
    const c = {
      assigned: 0,
      review: 0,
      revision: 0,
      approved: 0,
    };
    scopedSubmissions.forEach((item) => {
      const st = String(item?.status || TALENT_SUBMISSION_STATUSES.ASSIGNED);
      if (st === TALENT_SUBMISSION_STATUSES.REVIEW) c.review += 1;
      else if (st === TALENT_SUBMISSION_STATUSES.REVISION) c.revision += 1;
      else if (st === TALENT_SUBMISSION_STATUSES.APPROVED) c.approved += 1;
      else c.assigned += 1;
    });
    return c;
  }, [scopedSubmissions]);

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedSubmissions
      .filter((item) => {
        if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
        if (!q) return true;
        return [
          item.title,
          item.accountName,
          item.brand,
          item.pillar,
          item.contentType,
          item.assignedTalentName,
          item.location,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      })
      .sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
  }, [scopedSubmissions, statusFilter, searchQuery]);

  const activeItem = useMemo(
    () => scopedSubmissions.find((i) => (i.docId || i.id) === activeId) || null,
    [scopedSubmissions, activeId]
  );

  const openDetail = (item) => {
    setActiveId(item.docId || item.id);
    setRawUrlDraft(item.rawFootageUrl || "");
    setTalentNoteDraft(item.talentNote || "");
    setRevisionNoteDraft(item.reviewNote || "");
    setReviewOrderDeadline(item.deadline || "");
    setReviewOrderPriority(item.priority || "Normal");
    setReviewOrderEditor(item.assignedEditor || "");
    setShowRevisionForm(false);
  };

  React.useEffect(() => {
    if (!externalOpenId) return;
    const found = scopedSubmissions.find((i) => (i.docId || i.id) === externalOpenId);
    if (found) {
      openDetail(found);
    }
    if (typeof onClearExternalOpenId === "function") onClearExternalOpenId();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenId]);

  const handleSubmitRawForm = async (e) => {
    e.preventDefault();
    if (!activeItem) return;
    if (isAuditor) {
      if (typeof onAuditorLocked === "function") onAuditorLocked();
      return;
    }
    const cleanUrl = extractFirstCleanUrl(rawUrlDraft);
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      alert("Masukkan link folder/file RAW hasil shoot yang valid (diawali https://).");
      return;
    }
    setIsSubmittingRaw(true);
    try {
      await onSubmitRaw?.(activeItem, {
        rawFootageUrl: cleanUrl,
        talentNote: talentNoteDraft.trim(),
      });
      setActiveId(null);
    } finally {
      setIsSubmittingRaw(false);
    }
  };

  const handleApprove = async (alsoSendToEditor = false) => {
    if (!activeItem) return;
    if (isAuditor) {
      if (typeof onAuditorLocked === "function") onAuditorLocked();
      return;
    }
    setIsReviewing(true);
    try {
      await onReviewSubmission?.(activeItem, {
        status: TALENT_SUBMISSION_STATUSES.APPROVED,
        reviewNote: revisionNoteDraft.trim() || "RAW hasil shoot disetujui (ACC).",
        deadline: reviewOrderDeadline,
        priority: reviewOrderPriority,
        assignedEditor: reviewOrderEditor,
      });
      if (alsoSendToEditor && typeof onSendToEditor === "function" && !activeItem.isOrdered) {
        await onSendToEditor(activeItem, {
          deadline: reviewOrderDeadline,
          priority: reviewOrderPriority,
          assignedEditor: reviewOrderEditor,
        });
      }
      setActiveId(null);
    } finally {
      setIsReviewing(false);
    }
  };

  const handleSendApprovedToEditor = async () => {
    if (!activeItem) return;
    if (isAuditor) {
      if (typeof onAuditorLocked === "function") onAuditorLocked();
      return;
    }
    setIsSendingToEditor(true);
    try {
      await onSendToEditor?.(activeItem, {
        deadline: reviewOrderDeadline,
        priority: reviewOrderPriority,
        assignedEditor: reviewOrderEditor,
      });
      setActiveId(null);
    } finally {
      setIsSendingToEditor(false);
    }
  };

  const handleRequestRevision = async (e) => {
    e.preventDefault();
    if (!activeItem) return;
    if (isAuditor) {
      if (typeof onAuditorLocked === "function") onAuditorLocked();
      return;
    }
    if (!revisionNoteDraft.trim()) {
      alert("Isi catatan revisi terlebih dahulu agar Talent tahu bagian yang harus diperbaiki.");
      return;
    }
    setIsReviewing(true);
    try {
      await onReviewSubmission?.(activeItem, {
        status: TALENT_SUBMISSION_STATUSES.REVISION,
        reviewNote: revisionNoteDraft.trim(),
      });
      setShowRevisionForm(false);
      setActiveId(null);
    } finally {
      setIsReviewing(false);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (isAuditor) {
      if (typeof onAuditorLocked === "function") onAuditorLocked();
      return;
    }
    if (!createForm.title.trim()) {
      alert("Judul konten wajib diisi.");
      return;
    }
    if (!createForm.accountName) {
      alert("Akun TikTok wajib dipilih.");
      return;
    }
    if (!createForm.pillar || !createForm.contentType) {
      alert("Pilar Konten dan Jenis Konten wajib dipilih.");
      return;
    }
    const matchedAccount = accountOptions.find((a) => a.value === createForm.accountName);
    const matchedTalent = isTalent
      ? {
          name: currentUser?.name || currentUser?.email || "Talent",
          email: currentUser?.email || "",
          uid: currentUser?.uid || currentUser?.id || "",
        }
      : talentUsers.find(
          (u) => String(u.email || "").toLowerCase() === String(createForm.assignedTalentEmail || "").toLowerCase()
        );
    const cleanRaw = extractFirstCleanUrl(createForm.rawFootageUrl);
    await onCreateSubmission?.({
      title: createForm.title.trim(),
      accountName: matchedAccount?.handle || createForm.accountName,
      brand: matchedAccount?.brand || createForm.accountName,
      pillar: createForm.pillar.trim(),
      contentType: createForm.contentType.trim(),
      talentCount: Math.max(1, Number(createForm.talentCount) || 1),
      shootDate: createForm.shootDate.trim(),
      location: createForm.location.trim(),
      yellowBasketType: createForm.yellowBasketType,
      referenceUrl: extractFirstCleanUrl(createForm.referenceUrl),
      scriptText: createForm.scriptText.trim(),
      storyboardUrl: String(createForm.storyboardUrl || "").trim(),
      rawFootageUrl: /^https?:\/\//i.test(cleanRaw) ? cleanRaw : "",
      assignedTalentName: matchedTalent?.name || "",
      assignedTalentEmail: matchedTalent?.email || "",
      assignedTalentUid: matchedTalent?.uid || matchedTalent?.id || "",
    });
    setCreateForm({
      title: "",
      accountName: "",
      pillar: "",
      contentType: "",
      talentCount: 1,
      shootDate: "",
      location: "",
      yellowBasketType: "dengan_keranjang",
      assignedTalentEmail: "",
      referenceUrl: "",
      scriptText: "",
      storyboardUrl: "",
      rawFootageUrl: "",
    });
    setIsCreateOpen(false);
  };

  const kpiCards = [
    {
      key: TALENT_SUBMISSION_STATUSES.ASSIGNED,
      label: "Script / Produk",
      value: counts.assigned,
      sub: "Siap take & upload RAW",
      color: "text-sky-700",
      bg: "hover:border-sky-300",
    },
    {
      key: TALENT_SUBMISSION_STATUSES.REVIEW,
      label: "Menunggu Review",
      value: counts.review,
      sub: "Sudah kirim RAW",
      color: "text-amber-700",
      bg: "hover:border-amber-300",
    },
    {
      key: TALENT_SUBMISSION_STATUSES.REVISION,
      label: "Revisi",
      value: counts.revision,
      sub: "Perlu take / kirim ulang",
      color: "text-rose-700",
      bg: "hover:border-rose-300",
    },
    {
      key: TALENT_SUBMISSION_STATUSES.APPROVED,
      label: "ACC",
      value: counts.approved,
      sub: "RAW disetujui",
      color: "text-emerald-700",
      bg: "hover:border-emerald-300",
    },
  ];

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="bg-white/80 backdrop-blur-xl rounded-2xl border border-white/80 shadow-xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900">
              {isTalent ? "Ruang Kerja Talent" : "Talent: Script/Produk & Review RAW"}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200">
              {isTalent ? "Role Talent" : "Review BM"}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Alur: <span className="font-semibold text-slate-700">Script/Produk</span> →{" "}
            <span className="font-semibold text-slate-700">Upload RAW Hasil</span> →{" "}
            <span className="font-semibold text-slate-700">Review</span> →{" "}
            <span className="font-semibold text-slate-700">ACC / Revisi</span>
          </p>
        </div>

        {(isTalent || canReview) && (
          <button
            type="button"
            onClick={() => {
              if (isAuditor) {
                if (typeof onAuditorLocked === "function") onAuditorLocked();
                return;
              }
              setIsCreateOpen(true);
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-xs transition shrink-0 ${
              isAuditor ? "opacity-60 cursor-not-allowed" : "hover:bg-slate-800 cursor-pointer"
            }`}
          >
            {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
            {isTalent ? "Upload Script / Produk" : "Kirim Script / Produk ke Talent"}
          </button>
        )}
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {kpiCards.map((card) => {
          const isActive = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(isActive ? "ALL" : card.key)}
              className={`text-left rounded-2xl border p-3.5 transition cursor-pointer bg-white/80 backdrop-blur-xl shadow-xs ${
                isActive ? "border-slate-900 ring-2 ring-slate-900/10" : `border-white/80 ${card.bg}`
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {card.label}
                </span>
                <span className="text-[10px] font-semibold text-slate-400">
                  {isActive ? "Aktif" : "Filter →"}
                </span>
              </div>
              <div className={`text-2xl font-black mt-1 tabular-nums ${card.color}`}>
                <AnimatedNumber value={card.value} />
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white/80 backdrop-blur-xl rounded-2xl border border-white/80 shadow-xs p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {["ALL", ...Object.values(TALENT_SUBMISSION_STATUSES)].map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                  active
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100/90 hover:bg-slate-200/80 text-slate-700"
                }`}
              >
                {st === "ALL" ? `Semua (${scopedSubmissions.length})` : st}
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul, akun TikTok, pilar..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
          />
        </div>
      </div>

      {/* Cards Grid */}
      {filteredSubmissions.length === 0 ? (
        <div className="bg-white/80 backdrop-blur-xl rounded-2xl border border-white/80 p-10 text-center space-y-1.5">
          <ClipboardList className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-700">Belum ada tugas Script / Produk</div>
          <p className="text-xs text-slate-500">
            {isTalent
              ? "Saat Brand Manager mengirim script/produk atau kamu meng-uploadnya, tugasnya akan tampil di sini."
              : "Klik tombol 'Kirim Script / Produk ke Talent' untuk menambahkan tugas baru."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredSubmissions.map((item) => {
            const stStyle = STATUS_STYLE[item.status] || STATUS_STYLE[TALENT_SUBMISSION_STATUSES.ASSIGNED];
            const isApproved = item.status === TALENT_SUBMISSION_STATUSES.APPROVED;
            const isRevision = item.status === TALENT_SUBMISSION_STATUSES.REVISION;
            return (
              <div
                key={item.docId || item.id}
                onClick={() => openDetail(item)}
                className={`rounded-2xl border ${stStyle.cardBorder} bg-white/85 backdrop-blur-xl p-4 shadow-xs hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-3`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${stStyle.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${stStyle.dot}`} />
                        {item.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {item.accountName || item.brand || "Umum"}
                      </span>
                      {item.isOrdered && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                          Sudah di Editor
                        </span>
                      )}
                      {item.pillar && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                          {item.pillar}
                        </span>
                      )}
                      {item.contentType && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          {item.contentType}
                        </span>
                      )}
                      {item.yellowBasketType === "dengan_keranjang" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                          <ShoppingBag className="w-3 h-3" /> Keranjang Kuning
                        </span>
                      )}
                    </div>
                    {item.shootDate && (
                      <span className="text-[10px] font-bold text-slate-500 shrink-0">
                        Take: {formatDateId(item.shootDate)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-start gap-3">
                    {item.storyboardUrl && (
                      <img
                        src={item.storyboardUrl}
                        alt="Storyboard"
                        className="w-14 h-14 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-black text-slate-900 leading-snug">{item.title}</h3>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-semibold text-slate-500 mt-1">
                        {item.brand && item.brand !== item.accountName && (
                          <span className="inline-flex items-center gap-1">
                            <Package className="w-3 h-3 text-sky-600 shrink-0" />
                            {item.brand}
                          </span>
                        )}
                        <span>{item.talentCount || 1} Talent</span>
                      </div>
                    </div>
                  </div>

                  {/* Mini 4-step flow indicator */}
                  <div className="flex items-center gap-1">
                    {FLOW_STEPS.map((step, idx) => {
                      const activeStep =
                        isApproved
                          ? true
                          : isRevision
                            ? idx <= 3
                            : item.status === TALENT_SUBMISSION_STATUSES.REVIEW
                              ? idx <= 2
                              : idx === 0;
                      const barClass = !activeStep
                        ? "bg-slate-200"
                        : isRevision && idx === 3
                          ? "bg-rose-500"
                          : isApproved
                            ? "bg-emerald-500"
                            : item.status === TALENT_SUBMISSION_STATUSES.REVIEW && idx === 2
                              ? "bg-amber-500"
                              : "bg-sky-500";
                      return (
                        <div key={step.key} className="flex-1 space-y-1">
                          <div className={`h-1.5 rounded-full ${barClass}`} />
                          <div className="text-[9px] font-semibold text-slate-500 truncate">
                            {idx === 3 ? (isRevision ? "Revisi" : isApproved ? "ACC" : "ACC/Revisi") : step.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {isRevision && item.reviewNote && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-800 line-clamp-2">
                      <span className="font-bold">Revisi:</span> {item.reviewNote}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-3 text-slate-500 font-medium truncate">
                    {item.location && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" /> {item.location}
                      </span>
                    )}
                    {!isTalent && item.assignedTalentName && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <UserCheck className="w-3 h-3 shrink-0" /> {item.assignedTalentName}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-sky-700 shrink-0">
                    {item.status === TALENT_SUBMISSION_STATUSES.ASSIGNED
                      ? isTalent
                        ? "Upload RAW →"
                        : "Lihat Script →"
                      : item.status === TALENT_SUBMISSION_STATUSES.REVIEW
                        ? canReview
                          ? "Review Sekarang →"
                          : "Lihat Status →"
                        : item.status === TALENT_SUBMISSION_STATUSES.REVISION
                          ? isTalent
                            ? "Kirim Ulang →"
                            : "Lihat Revisi →"
                          : "Detail ACC →"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {activeItem &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setActiveId(null)}
            className="fixed inset-0 z-[105] bg-slate-950/50 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex items-start sm:items-center justify-center"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto"
            >
              {/* Modal Header */}
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${
                        (STATUS_STYLE[activeItem.status] || STATUS_STYLE[TALENT_SUBMISSION_STATUSES.ASSIGNED]).badge
                      }`}
                    >
                      {activeItem.status}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[10px] font-bold">
                      {activeItem.accountName || activeItem.brand}
                    </span>
                    {activeItem.pillar && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                        {activeItem.pillar}
                      </span>
                    )}
                    {activeItem.contentType && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                        {activeItem.contentType}
                      </span>
                    )}
                    {activeItem.yellowBasketType === "dengan_keranjang" && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                        Keranjang Kuning
                      </span>
                    )}
                  </div>
                  <h2 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                    {activeItem.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  className="p-2 rounded-xl hover:bg-slate-200/70 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
                {/* Step 1: Script & Produk */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <FileText className="w-4 h-4 text-sky-600" />
                    1. Info Konten & Script
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500">Akun TikTok:</span>{" "}
                      <span className="font-bold text-slate-800">{activeItem.accountName || activeItem.brand || "-"}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Brand:</span>{" "}
                      <span className="font-semibold text-slate-800">{activeItem.brand || "-"}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Pilar Konten:</span>{" "}
                      <span className="font-bold text-emerald-700">{activeItem.pillar || "-"}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Jenis Konten:</span>{" "}
                      <span className="font-bold text-amber-800">{activeItem.contentType || "-"}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Jadwal Take:</span>{" "}
                      <span className="font-bold text-slate-800">{formatDateId(activeItem.shootDate)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Jumlah Talent:</span>{" "}
                      <span className="font-semibold text-slate-800">{activeItem.talentCount || 1} orang</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Lokasi:</span>{" "}
                      <span className="font-semibold text-slate-800">{activeItem.location || "-"}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Keranjang Kuning:</span>{" "}
                      <span className="font-semibold text-slate-800">
                        {activeItem.yellowBasketType === "dengan_keranjang" ? "Ya (Keranjang Kuning)" : "Tidak"}
                      </span>
                    </div>
                  </div>
                  {activeItem.referenceUrl && (
                    <a
                      href={activeItem.referenceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Buka Link Referensi
                    </a>
                  )}
                  {activeItem.storyboardUrl ? (
                    <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                      <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between text-[11px] font-bold text-slate-700">
                        <span>Storyboard Visual</span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => downloadStoryboardImage(activeItem.storyboardUrl, activeItem.title)}
                            className="inline-flex items-center gap-1 text-emerald-700 hover:underline cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" /> Download
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setLightboxUrl(activeItem.storyboardUrl);
                              setLightboxTitle(activeItem.title);
                            }}
                            className="inline-flex items-center gap-1 text-sky-700 hover:underline cursor-pointer"
                          >
                            <ZoomIn className="w-3.5 h-3.5" /> Perbesar
                          </button>
                        </div>
                      </div>
                      <img
                        src={activeItem.storyboardUrl}
                        alt="Storyboard"
                        className="w-full max-h-48 object-contain bg-white"
                      />
                    </div>
                  ) : (
                    <div className="px-3 py-2 rounded-xl border border-dashed border-slate-200 bg-white/70 text-[11px] text-slate-400">
                      Storyboard: Belum diunggah
                    </div>
                  )}
                  <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {activeItem.scriptText || "Belum ada detail script."}
                  </div>
                </div>

                {/* Catatan Revisi / ACC banner */}
                {activeItem.status === TALENT_SUBMISSION_STATUSES.REVISION && activeItem.reviewNote && (
                  <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900 space-y-1">
                    <div className="font-black flex items-center gap-1.5">
                      <RotateCcw className="w-4 h-4" /> Catatan Revisi dari Reviewer
                    </div>
                    <p className="whitespace-pre-wrap">{activeItem.reviewNote}</p>
                  </div>
                )}

                {activeItem.status === TALENT_SUBMISSION_STATUSES.APPROVED && (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 space-y-1">
                    <div className="font-black flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> RAW Disetujui (ACC)
                    </div>
                    {activeItem.reviewNote && <p className="whitespace-pre-wrap">{activeItem.reviewNote}</p>}
                  </div>
                )}

                {/* Step 2: Upload RAW Hasil */}
                <form
                  onSubmit={handleSubmitRawForm}
                  className="rounded-2xl bg-sky-50/60 border border-sky-200/80 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <FolderUp className="w-4 h-4 text-sky-600" />
                      2. Upload Link RAW Hasil Shoot
                    </div>
                    {activeItem.rawFootageUrl && (
                      <a
                        href={extractFirstCleanUrl(activeItem.rawFootageUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" /> Buka Folder RAW
                      </a>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Link Google Drive Folder / File RAW
                    </label>
                    <input
                      type="url"
                      required
                      disabled={isAuditor || activeItem.status === TALENT_SUBMISSION_STATUSES.APPROVED}
                      value={rawUrlDraft}
                      onChange={(e) => setRawUrlDraft(e.target.value)}
                      placeholder="https://drive.google.com/drive/folders/..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Catatan Talent (opsional)
                    </label>
                    <textarea
                      rows={2}
                      disabled={isAuditor || activeItem.status === TALENT_SUBMISSION_STATUSES.APPROVED}
                      value={talentNoteDraft}
                      onChange={(e) => setTalentNoteDraft(e.target.value)}
                      placeholder="Contoh: Sudah take 3 angle + B-roll produk."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-100"
                    />
                  </div>

                  {activeItem.status !== TALENT_SUBMISSION_STATUSES.APPROVED && (isTalent || canReview) && !isAuditor && (
                    <button
                      type="submit"
                      disabled={isSubmittingRaw}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400 text-white text-xs font-bold transition cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {isSubmittingRaw
                        ? "Mengirim..."
                        : activeItem.status === TALENT_SUBMISSION_STATUSES.REVISION
                          ? "Kirim Ulang RAW untuk Review"
                          : activeItem.status === TALENT_SUBMISSION_STATUSES.REVIEW
                            ? "Perbarui Link RAW"
                            : "Upload RAW & Kirim untuk Review"}
                    </button>
                  )}
                </form>

                {/* Step 3 & 4: Review -> ACC / Revisi (BM) */}
                {canReview && activeItem.status === TALENT_SUBMISSION_STATUSES.REVIEW && (
                  <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-3.5 space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <Clock className="w-4 h-4 text-amber-600" />
                      3. Keputusan Review (ACC / Revisi)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs bg-white/80 p-2.5 rounded-xl border border-amber-200/70">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">Deadline Edit</label>
                        <input
                          type="date"
                          value={reviewOrderDeadline}
                          onChange={(e) => setReviewOrderDeadline(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">Prioritas</label>
                        <select
                          value={reviewOrderPriority}
                          onChange={(e) => setReviewOrderPriority(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="Normal">Normal</option>
                          <option value="Urgent">Urgent</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">Assign Editor</label>
                        <select
                          value={reviewOrderEditor}
                          onChange={(e) => setReviewOrderEditor(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="">Antrean Umum</option>
                          {editorUsers.map((ed) => (
                            <option key={ed.email || ed.name} value={ed.name || ed.email}>
                              {ed.name || ed.email}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {!showRevisionForm ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isReviewing}
                          onClick={() => handleApprove(true)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" /> ACC & Kirim ke Editor
                        </button>
                        <button
                          type="button"
                          disabled={isReviewing}
                          onClick={() => handleApprove(false)}
                          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" /> ACC Saja
                        </button>
                        <button
                          type="button"
                          disabled={isReviewing}
                          onClick={() => setShowRevisionForm(true)}
                          className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" /> Revisi
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleRequestRevision} className="space-y-2">
                        <textarea
                          rows={2}
                          required
                          value={revisionNoteDraft}
                          onChange={(e) => setRevisionNoteDraft(e.target.value)}
                          placeholder="Tulis bagian mana yang perlu di-take ulang atau diperbaiki..."
                          className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-white text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setShowRevisionForm(false)}
                            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            disabled={isReviewing}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" /> Kirim Catatan Revisi
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {canReview && activeItem.status === TALENT_SUBMISSION_STATUSES.APPROVED && !activeItem.isOrdered && !isAuditor && (
                  <div className="rounded-2xl bg-sky-50/80 border border-sky-200 p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-sky-900">Kirim Order ke Antrean Editor</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <input
                        type="date"
                        value={reviewOrderDeadline}
                        onChange={(e) => setReviewOrderDeadline(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <select
                        value={reviewOrderPriority}
                        onChange={(e) => setReviewOrderPriority(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        <option value="Normal">Normal</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                      <select
                        value={reviewOrderEditor}
                        onChange={(e) => setReviewOrderEditor(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        <option value="">Antrean Umum</option>
                        {editorUsers.map((ed) => (
                          <option key={ed.email || ed.name} value={ed.name || ed.email}>
                            {ed.name || ed.email}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={isSendingToEditor}
                      onClick={handleSendApprovedToEditor}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {isSendingToEditor ? "Mengirim ke Editor..." : "Kirim ke Antrean Editor"}
                    </button>
                  </div>
                )}

                {canReview && !isAuditor && onDeleteSubmission && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Hapus tugas "${activeItem.title}"?`)) {
                          onDeleteSubmission(activeItem);
                          setActiveId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Hapus Tugas
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Create Assignment Modal (Talent / BM) */}
      {isCreateOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setIsCreateOpen(false)}
            className="fixed inset-0 z-[105] bg-slate-950/50 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex items-start sm:items-center justify-center"
          >
            <form
              onSubmit={handleCreateSubmit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto"
            >
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-black text-slate-900">
                  {isTalent ? "Upload Script / Produk" : "Kirim Script / Produk ke Talent"}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Judul Konten *</label>
                  <input
                    type="text"
                    required
                    value={createForm.title}
                    onChange={(e) => setCreateForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Contoh: Demo Serum Vitamin C Pagi Hari"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Akun TikTok *</label>
                    <select
                      required
                      value={createForm.accountName}
                      onChange={(e) =>
                        setCreateForm((p) => ({
                          ...p,
                          accountName: e.target.value,
                          pillar: "",
                          contentType: "",
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800"
                    >
                      <option value="">-- Pilih Akun TikTok --</option>
                      {accountOptions.map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {!isTalent && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Assign Talent</label>
                    <select
                      value={createForm.assignedTalentEmail}
                      onChange={(e) =>
                        setCreateForm((p) => ({ ...p, assignedTalentEmail: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="">Semua Talent</option>
                      {talentUsers.map((u) => (
                        <option key={u.email} value={u.email}>
                          {u.name || u.email}
                        </option>
                      ))}
                    </select>
                  </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Pilar Konten *</label>
                    <select
                      required
                      value={createForm.pillar}
                      onChange={(e) => setCreateForm((p) => ({ ...p, pillar: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800"
                    >
                      <option value="">-- Pilih Pilar Konten --</option>
                      {selectedBrandPillarAndFormat.pillars.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Jenis Konten *</label>
                    <select
                      required
                      value={createForm.contentType}
                      onChange={(e) => setCreateForm((p) => ({ ...p, contentType: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800"
                    >
                      <option value="">-- Pilih Jenis Konten --</option>
                      {selectedBrandPillarAndFormat.formats.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tanggal Take</label>
                    <input
                      type="date"
                      value={createForm.shootDate}
                      onChange={(e) => setCreateForm((p) => ({ ...p, shootDate: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Jumlah Talent</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={createForm.talentCount}
                      onChange={(e) => setCreateForm((p) => ({ ...p, talentCount: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Lokasi</label>
                    <input
                      type="text"
                      value={createForm.location}
                      onChange={(e) => setCreateForm((p) => ({ ...p, location: e.target.value }))}
                      placeholder="Indoor / Outdoor"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Keranjang Kuning</label>
                    <select
                      value={createForm.yellowBasketType}
                      onChange={(e) =>
                        setCreateForm((p) => ({ ...p, yellowBasketType: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="dengan_keranjang">Dengan Keranjang Kuning</option>
                      <option value="tanpa_keranjang">Tanpa Keranjang Kuning</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Link Referensi</label>
                    <input
                      type="url"
                      value={createForm.referenceUrl}
                      onChange={(e) => setCreateForm((p) => ({ ...p, referenceUrl: e.target.value }))}
                      placeholder="https://vt.tiktok.com/..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Script Konten</label>
                  <textarea
                    rows={4}
                    value={createForm.scriptText}
                    onChange={(e) => setCreateForm((p) => ({ ...p, scriptText: e.target.value }))}
                    placeholder="Tulis hook, body, dan CTA untuk Talent..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Upload Gambar Storyboard (opsional)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isCompressingStoryboard}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setIsCompressingStoryboard(true);
                      try {
                        const dataUrl = await compressStoryboardFile(file);
                        setCreateForm((p) => ({ ...p, storyboardUrl: dataUrl }));
                      } catch {
                        alert("Gagal memproses gambar storyboard.");
                      } finally {
                        setIsCompressingStoryboard(false);
                      }
                    }}
                    className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-900 file:text-white file:text-xs file:font-bold hover:file:bg-slate-800 cursor-pointer"
                  />
                  {createForm.storyboardUrl && (
                    <div className="mt-2 relative inline-block rounded-xl overflow-hidden border border-slate-200 bg-white">
                      <img
                        src={createForm.storyboardUrl}
                        alt="Preview storyboard"
                        className="max-h-36 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => setCreateForm((p) => ({ ...p, storyboardUrl: "" }))}
                        className="absolute top-1 right-1 p-1 rounded-full bg-slate-900/80 text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
                {isTalent && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Link RAW Hasil Shoot (opsional — jika sudah ada)
                    </label>
                    <input
                      type="url"
                      value={createForm.rawFootageUrl}
                      onChange={(e) => setCreateForm((p) => ({ ...p, rawFootageUrl: e.target.value }))}
                      placeholder="https://drive.google.com/drive/folders/..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Jika diisi, tugas langsung masuk ke status <b>Menunggu Review</b>.
                    </p>
                  </div>
                )}
              </div>
              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  {isTalent
                    ? createForm.rawFootageUrl.trim()
                      ? "Upload Script & Kirim Review"
                      : "Simpan Script / Produk"
                    : "Kirim ke Talent"}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {lightboxUrl &&
        typeof document !== "undefined" &&
        createPortal(
          <StoryboardLightbox
            src={lightboxUrl}
            title={lightboxTitle}
            onClose={() => setLightboxUrl("")}
          />,
          document.body
        )}
    </div>
  );
}

const MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const DAY_LABELS_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function getLocalTodayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function TalentScheduleCalendar({ submissions = [], currentUser = null, onSelectSubmission }) {
  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const [selectedIso, setSelectedIso] = useState(todayIso);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());

  const mySubmissions = useMemo(() => {
    const list = Array.isArray(submissions) ? submissions : [];
    const myEmail = String(currentUser?.email || "").trim().toLowerCase();
    const myUid = String(currentUser?.uid || currentUser?.id || "").trim();
    return list.filter((item) => {
      const assignedEmail = String(item?.assignedTalentEmail || "").trim().toLowerCase();
      const assignedUid = String(item?.assignedTalentUid || "").trim();
      if (!assignedEmail && !assignedUid) return true;
      return (myEmail && assignedEmail === myEmail) || (myUid && assignedUid === myUid);
    });
  }, [submissions, currentUser]);

  const byDate = useMemo(() => {
    const map = {};
    mySubmissions.forEach((item) => {
      const d = String(item?.shootDate || "").trim();
      if (!d) return;
      if (!map[d]) map[d] = [];
      map[d].push(item);
    });
    return map;
  }, [mySubmissions]);

  const urgentItems = useMemo(
    () =>
      mySubmissions.filter(
        (item) =>
          item.status === TALENT_SUBMISSION_STATUSES.REVISION ||
          (item.status === TALENT_SUBMISSION_STATUSES.ASSIGNED &&
            item.shootDate &&
            item.shootDate < todayIso)
      ),
    [mySubmissions, todayIso]
  );

  const selectedItems = useMemo(() => byDate[selectedIso] || [], [byDate, selectedIso]);

  const firstDayOffset = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDayOffset; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ day: d, iso });
  }

  const getDateTone = (iso) => {
    const items = byDate[iso] || [];
    if (items.length === 0) return null;
    const hasRevision = items.some((i) => i.status === TALENT_SUBMISSION_STATUSES.REVISION);
    const hasOverdue = items.some(
      (i) => i.status === TALENT_SUBMISSION_STATUSES.ASSIGNED && iso < todayIso
    );
    if (hasRevision || hasOverdue) return { dot: "bg-rose-500", bg: "bg-rose-50 text-rose-700 border-rose-200" };
    const hasReview = items.some((i) => i.status === TALENT_SUBMISSION_STATUSES.REVIEW);
    if (hasReview) return { dot: "bg-amber-500", bg: "bg-amber-50 text-amber-800 border-amber-200" };
    const hasAssigned = items.some((i) => i.status === TALENT_SUBMISSION_STATUSES.ASSIGNED);
    if (hasAssigned) return { dot: "bg-sky-500", bg: "bg-sky-50 text-sky-700 border-sky-200" };
    return { dot: "bg-emerald-500", bg: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  };

  const shiftMonth = (delta) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const goToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedIso(todayIso);
  };

  return (
    <div className="bg-white/80 backdrop-blur-xl rounded-2xl border border-white/80 shadow-xs p-3.5 flex flex-col gap-3 h-full min-h-0">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-black text-slate-900 flex items-center gap-1.5">
            <CalendarDaysIconFallback /> Jadwal Take Talent
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Jadwal take & status RAW per tanggal
          </div>
        </div>
        <button
          type="button"
          onClick={goToday}
          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer shrink-0"
        >
          Hari Ini
        </button>
      </div>

      {/* Month header */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-xs font-black text-slate-800">
            {MONTH_NAMES_ID[viewMonth]} {viewYear}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="w-6 h-6 rounded-lg hover:bg-slate-100 text-slate-600 font-bold text-xs cursor-pointer"
              aria-label="Bulan sebelumnya"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="w-6 h-6 rounded-lg hover:bg-slate-100 text-slate-600 font-bold text-xs cursor-pointer"
              aria-label="Bulan berikutnya"
            >
              ›
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {DAY_LABELS_ID.map((lbl, idx) => (
            <div
              key={lbl}
              className={`text-[10px] font-bold ${idx === 0 ? "text-rose-500" : "text-slate-500"}`}
            >
              {lbl}
            </div>
          ))}
          {cells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} />;
            const tone = getDateTone(cell.iso);
            const isSelected = cell.iso === selectedIso;
            const isSunday = idx % 7 === 0;
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelectedIso(cell.iso)}
                className={`relative h-8 rounded-lg text-[11px] font-bold transition flex flex-col items-center justify-center border cursor-pointer ${
                  isSelected
                    ? "bg-sky-600 text-white border-sky-600 shadow-xs"
                    : tone
                      ? tone.bg
                      : isSunday
                        ? "border-transparent text-rose-500 hover:bg-rose-50"
                        : "border-transparent text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>{cell.day}</span>
                {tone && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full absolute bottom-0.5 ${
                      isSelected ? "bg-white" : tone.dot
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9px] font-semibold text-slate-500 pt-0.5">
          <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-sky-500" /> Take</span>
          <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Review</span>
          <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Revisi/Lewat</span>
          <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> ACC</span>
        </div>
      </div>

      {/* Selected date items + urgent reminder */}
      <div className="flex-1 min-h-0 flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs font-bold text-slate-800">
          <span>Jadwal ({formatDateId(selectedIso)})</span>
          <span className="text-[10px] font-semibold text-slate-500">{selectedItems.length} tugas</span>
        </div>

        <div className="flex-1 min-h-[140px] overflow-y-auto space-y-2 pr-0.5">
          {urgentItems.length > 0 && (
            <div className="p-2.5 rounded-xl bg-rose-600 text-white text-[11px] space-y-0.5">
              <div className="font-black">⚠ {urgentItems.length} tugas perlu perhatian!</div>
              <div className="text-rose-100 text-[10px]">
                Ada revisi atau jadwal take yang sudah lewat tanggal.
              </div>
            </div>
          )}

          {selectedItems.length === 0 ? (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-center text-[11px] text-slate-500">
              Belum ada jadwal take pada tanggal <b>{formatDateId(selectedIso)}</b>.
            </div>
          ) : (
            selectedItems.map((item) => {
              const stStyle = STATUS_STYLE[item.status] || STATUS_STYLE[TALENT_SUBMISSION_STATUSES.ASSIGNED];
              return (
                <button
                  key={item.docId || item.id}
                  type="button"
                  onClick={() => onSelectSubmission?.(item)}
                  className={`w-full text-left p-2.5 rounded-xl border ${stStyle.cardBorder} bg-white/90 hover:bg-white shadow-2xs transition cursor-pointer space-y-1`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold text-slate-600 truncate">
                      {item.accountName || item.brand || "Umum"}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold shrink-0 ${stStyle.badge}`}>
                      {item.status}
                    </span>
                  </div>
                  <div className="text-xs font-black text-slate-900 line-clamp-2">{item.title}</div>
                  <div className="text-[10px] text-slate-500 flex items-center justify-between gap-2">
                    <span className="truncate">{item.location || "-"}</span>
                    <span className="font-bold text-sky-700 shrink-0">Buka →</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function CalendarDaysIconFallback() {
  return <Clock className="w-4 h-4 text-emerald-600" />;
}
