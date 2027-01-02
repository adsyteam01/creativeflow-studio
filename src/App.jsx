import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, AlertCircle, Play, Pause, Volume2, VolumeX, Download, Bell, Film, LogOut, X, ChevronLeft, ChevronRight, CheckCircle2, RotateCcw, Send, Wrench, Eye, EyeOff, Trash2, Pencil, Home, FileText, TrendingUp, Smartphone, LayoutGrid, BarChart3, Users, Settings, Lock, Zap } from "lucide-react";
import { auth, db } from "./firebase";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, onAuthStateChanged, signOut } from "firebase/auth";
import { collection, doc, setDoc, addDoc, updateDoc, onSnapshot, query, orderBy, serverTimestamp, getDoc, getDocs, deleteDoc } from "firebase/firestore";

import { WORKFLOW_ROLES, ORDER_STATUSES, TALENT_SUBMISSION_STATUSES, normalizeWorkflowRole, isAuditorRole, isTalentRole, canReviewTalentSubmission,
  getRoleLabel, validateOrderTransition, canViewAllTiktokAccounts, canCreateTiktokAccount, canEditTiktokCard, canCreateOrder, canCurateOrder, canMarkPosted } from "./workflowRules.js";
import { dispatchWorkflowWaNotifications } from "./waWorkflowNotifier.js";
import PostingSchedulePanel, { ScheduleFormModal, OrderScheduleInfoCard, isOrderPostedStatus, isOrderReadyToPostStatus } from "./PostingSchedulePanel.jsx";
import PreProductionPanel, { SCRIPT_STATUSES, StoryboardLightbox, downloadStoryboardImage } from "./PreProductionPanel.jsx";
import TalentPanel, { TalentScheduleCalendar } from "./TalentPanel.jsx";
function lazyWithRetry(importer, key) {
  return lazy(() =>
    importer()
      .then((mod) => {
        try {
          sessionStorage.removeItem(`cf_chunk_retry_${key}`);
        } catch {}
        return mod;
      })
      .catch((err) => {
        try {
          const retryKey = `cf_chunk_retry_${key}`;
          if (!sessionStorage.getItem(retryKey)) {
            sessionStorage.setItem(retryKey, "1");
            window.location.reload();
            return new Promise(() => {});
          }
        } catch {}
        throw err;
      })
  );
}
const AnalyticsPanel = lazyWithRetry(() => import("./AnalyticsPanel.jsx"), "analytics");
const TiktokProfilePanel = lazyWithRetry(() => import("./TiktokProfilePanel.jsx"), "tiktok_profile");
const TiktokGrowthPanel = lazyWithRetry(() => import("./TiktokGrowthPanel.jsx"), "tiktok_growth");
import AnimatedNumber from "./AnimatedNumber.jsx";
import AppDownloadPromoModal from "./AppDownloadPromoModal.jsx";
import { DEV_PREVIEW_ROLES, DEV_PREVIEW_TEAM_USERS, DEV_PREVIEW_TIKTOK_ACCOUNTS, createDevPreviewOrders, createDevPreviewScripts, createDevPreviewTalentSubmissions, getDevPreviewUser } from "./devPreviewData.js";
const sendWorkflowWaViaApi = async ({ phone, message }) => {
  const cleanPhone = String(phone || "").replace(/[^0-9]/g, "");
  if (!cleanPhone) return;
  const res = await fetch("/api/send-wa", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: cleanPhone, message }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) {
    const errMsg = data?.error || `HTTP ${res.status}`;
    console.warn("[CF_WA_API_ERR]", errMsg);
    throw new Error(errMsg);
  }
};
function getWibDailySyncSlot(dateMs = Date.now()) {
  const shifted = new Date(dateMs + 7 * 3600000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  const hour = shifted.getUTCHours();
  if (hour < 8) return "";
  return `${y}-${m}-${d}-08`;
}
function isOrderVisibleToCurrentEditor(order, editorUser) {
  if (!order || !editorUser) return false;
  if (editorUser?.isDevPreview) return true;
  const edName = String(editorUser?.name || editorUser?.fullName || "").trim().toLowerCase();
  const edEmail = String(editorUser?.email || "").trim().toLowerCase();
  const edUid = String(editorUser?.uid || editorUser?.id || "").trim();

  const assignedName = String(order?.assignedEditor || order?.editorName || "").trim().toLowerCase();
  const assignedEmail = String(order?.assignedEditorEmail || order?.editorEmail || "").trim().toLowerCase();
  const assignedUid = String(order?.assignedEditorUid || order?.editorUid || "").trim();
  const claimedBy = String(order?.claimedBy || order?.takenBy || "").trim().toLowerCase();
  const submittedBy = String(order?.submittedBy || "").trim().toLowerCase();

  const matchesCurrentEditor = (valName, valEmail, valUid) => {
    if (valUid && edUid && valUid === edUid) return true;
    if (valEmail && edEmail && valEmail === edEmail) return true;
    if (valName && edName && valName === edName) return true;
    if (valName && edEmail && valName === edEmail) return true;
    return false;
  };

  if (assignedName || assignedEmail || assignedUid) {
    return matchesCurrentEditor(assignedName, assignedEmail, assignedUid);
  }

  const st = String(order?.status || "").trim();
  if (claimedBy || submittedBy) {
    return (
      (claimedBy && ((edName && claimedBy === edName) || (edEmail && claimedBy === edEmail))) ||
      (submittedBy && ((edName && submittedBy === edName) || (edEmail && submittedBy === edEmail)))
    );
  }

  return st === "Antrean";
}

function normalizeTeamRole(rawRole, fallback = WORKFLOW_ROLES.BRAND_MANAGER) {
  return normalizeWorkflowRole(rawRole, fallback);
}

const ROLES = [
  WORKFLOW_ROLES.BRAND_MANAGER,
  WORKFLOW_ROLES.PRODUCTION,
  WORKFLOW_ROLES.TALENT,
  WORKFLOW_ROLES.EDITOR,
  WORKFLOW_ROLES.PUBLISHER,
];

const AUDITOR_EMAILS = ["auditor@creativeflow.id", "auditor@adsyteam.id"];
const isDesignatedAuditorEmail = (email) => {
  const clean = String(email || "").trim().toLowerCase();
  return Boolean(clean && (AUDITOR_EMAILS.includes(clean) || clean.startsWith("auditor@")));
};
function sanitizeContentTypes(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const cleaned = String(item || "").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

const PLATFORMS = ["TikTok", "Instagram Reels", "YouTube Shorts"];
const PILAR_KONTEN_TYPES = [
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
const TIKTOK_CONTENT_TYPES = [...PILAR_KONTEN_TYPES, ...FORMAT_KONTEN_TYPES];
const PILAR_KONTEN_SET = new Set(PILAR_KONTEN_TYPES.map((t) => t.toLowerCase()));
const FORMAT_KONTEN_SET = new Set(FORMAT_KONTEN_TYPES.map((t) => t.toLowerCase()));

function getContentTypeChipClass(tag, isSelected = false) {
  const key = String(tag || "").trim().toLowerCase();
  if (PILAR_KONTEN_SET.has(key)) {
    return isSelected
      ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
      : "bg-emerald-50 text-emerald-700 border-emerald-200/90 hover:bg-emerald-100";
  }
  if (FORMAT_KONTEN_SET.has(key)) {
    return isSelected
      ? "bg-amber-400 text-slate-950 border-amber-500 shadow-2xs"
      : "bg-amber-50 text-amber-800 border-amber-200/90 hover:bg-amber-100";
  }
  return isSelected
    ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100";
}

const STATUS_CONFIG = {
  "Antrean": { label: "Antrean", badgeClass: "bg-sky-50 text-sky-700 border-sky-200", dotClass: "bg-sky-500" },
  "Sedang Dikerjakan": { label: "Sedang Dikerjakan", badgeClass: "bg-amber-50 text-amber-700 border-amber-200", dotClass: "bg-amber-500" },
  "Kurasi BM": { label: "Kurasi BM", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200", dotClass: "bg-indigo-500" },
  "Review": { label: "Kurasi BM", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200", dotClass: "bg-indigo-500" },
  "Revisi": { label: "Revisi", badgeClass: "bg-rose-50 text-rose-700 border-rose-200", dotClass: "bg-rose-500" },
  "Siap Posting": { label: "Siap Posting", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200", dotClass: "bg-emerald-500" },
  "Selesai": { label: "Siap Posting", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200", dotClass: "bg-emerald-500" },
  "Sudah Diposting": { label: "Sudah Diposting", badgeClass: "bg-sky-50 text-sky-700 border-sky-200", dotClass: "bg-sky-500" },
};

function getAccountWaStorageKey(prefix, user) {
  const uid = String(user?.uid || user?.id || "").trim();
  const email = String(user?.email || "").trim().toLowerCase();
  const name = String(user?.name || user?.fullName || "").trim().toLowerCase();
  const accountKey = uid || email || name || "guest";
  return `${prefix}_${encodeURIComponent(accountKey)}`;
}

function readWaListForUser(prefix, user) {
  try {
    const scopedKey = getAccountWaStorageKey(prefix, user);
    const rawScoped = localStorage.getItem(scopedKey);
    if (rawScoped !== null) {
      const parsed = JSON.parse(rawScoped);
      return Array.isArray(parsed) ? parsed : [];
    }
    return [];
  } catch {
    return [];
  }
}

function writeWaListForUser(prefix, user, list) {
  try {
    const scopedKey = getAccountWaStorageKey(prefix, user);
    localStorage.setItem(scopedKey, JSON.stringify((Array.isArray(list) ? list : []).slice(0, 100)));
  } catch {}
}

function isWaLogForCurrentAccount(log, user) {
  if (!log || !user) return false;
  const norm = (v) => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
  const userIds = new Set(
    [user?.uid, user?.userId, user?.id, user?.docId]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
  );
  const email = norm(user?.email);
  const name = norm(user?.name || user?.fullName);
  const phoneDigits = String(user?.whatsapp || user?.phone || "").replace(/\D/g, "");

  const logOwnerIds = new Set(
    [log?.ownerUid, log?.ownerUserId, log?.ownerId]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
  );
  const logOwnerEmail = norm(log?.ownerEmail);
  const logTargetIds = [log?.targetUid, log?.targetUserId, log?.targetId]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  const logTargetEmail = norm(log?.targetEmail);
  const logTargetName = norm(log?.targetName);
  const logPhoneDigits = String(log?.phone || "").replace(/\D/g, "");

  const hasExplicitTarget = Boolean(logTargetIds.length > 0 || logTargetEmail || logTargetName || logPhoneDigits);

  if (logTargetIds.some((id) => userIds.has(id))) return true;
  if (email && logTargetEmail && logTargetEmail === email) return true;
  if (name && logTargetName && logTargetName === name) {
    return true;
  }
  if (email && logTargetName && logTargetName === email) return true;
  if (phoneDigits && logPhoneDigits && phoneDigits === logPhoneDigits) return true;

  // Jika target sudah ditentukan secara eksplisit tapi tidak cocok dengan user ini, jangan cocokkan ke owner
  if (hasExplicitTarget) return false;

  if ([...logOwnerIds].some((id) => userIds.has(id))) return true;
  if (email && logOwnerEmail && logOwnerEmail === email) return true;

  return false;
}

function getWaAccountKey(user) {
  const uid = String(user?.uid || user?.id || "").trim();
  const email = String(user?.email || "").trim().toLowerCase();
  const name = String(user?.name || user?.fullName || "").trim().toLowerCase();
  return encodeURIComponent(uid || email || name || "guest");
}

function loadAccountWaStorage(prefix, user) {
  try {
    const key = `${prefix}_${getWaAccountKey(user)}`;
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAccountWaStorage(prefix, user, list) {
  try {
    const key = `${prefix}_${getWaAccountKey(user)}`;
    localStorage.setItem(key, JSON.stringify((Array.isArray(list) ? list : []).slice(0, 100)));
  } catch {}
}

function resolveWaCanonicalAccountKey(userOrMember, allMembers = []) {
  const uid = String(userOrMember?.uid || userOrMember?.userId || userOrMember?.id || userOrMember?.docId || "").trim();
  const email = String(userOrMember?.email || "").trim().toLowerCase();
  const name = String(userOrMember?.name || userOrMember?.fullName || "").trim().toLowerCase();

  const members = Array.isArray(allMembers) ? allMembers : [];
  const matched = members.find((m) => {
    if (!m) return false;
    const mUid = String(m?.uid || m?.userId || m?.id || m?.docId || "").trim();
    const mEmail = String(m?.email || "").trim().toLowerCase();
    const mName = String(m?.name || m?.fullName || "").trim().toLowerCase();
    if (uid && mUid && uid === mUid) return true;
    if (email && mEmail && email === mEmail) return true;
    if (name && mName && name === mName) return true;
    return false;
  });

  const cUid = String(matched?.uid || matched?.userId || matched?.id || matched?.docId || uid || "").trim();
  const cEmail = String(matched?.email || email || "").trim().toLowerCase();
  const cName = String(matched?.name || matched?.fullName || name || "").trim().toLowerCase();
  return encodeURIComponent(cUid || cEmail || cName || "guest");
}

function belongsToWaAccount(log, user) {
  if (!log || !user) return false;
  const norm = (v) => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
  const userIds = new Set(
    [user?.uid, user?.userId, user?.id, user?.docId]
      .map((v) => String(v || "").trim())
      .filter(Boolean)
  );
  const email = norm(user?.email);
  const name = norm(user?.name || user?.fullName);

  const logTargetIds = [log?.targetUid, log?.targetUserId, log?.targetId]
    .map((v) => String(v || "").trim())
    .filter(Boolean);
  const logTargetEmail = norm(log?.targetEmail);
  const logTargetName = norm(log?.targetName);
  const logBucketKey = String(log?.recipientBucketKey || "").trim();

  if (logTargetIds.some((id) => userIds.has(id))) return true;
  if (email && logTargetEmail && logTargetEmail === email) return true;
  if (name && logTargetName && logTargetName === name) {
    return true;
  }
  if (email && logTargetName && logTargetName === email) return true;

  if (logBucketKey) {
    const rawUserBucket = resolveWaCanonicalAccountKey(user);
    const nameOnlyBucket = name ? encodeURIComponent(name) : "";
    const emailOnlyBucket = email ? encodeURIComponent(email) : "";
    if (
      logBucketKey === rawUserBucket ||
      (nameOnlyBucket && logBucketKey === nameOnlyBucket) ||
      (emailOnlyBucket && logBucketKey === emailOnlyBucket)
    ) {
      return true;
    }
  }

  return false;
}

function normalizeWhatsApp(raw) {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

function extractRawWhatsAppField(obj) {
  if (!obj || typeof obj !== "object") return "";
  return (
    obj.whatsapp ||
    obj.wa ||
    obj.waNumber ||
    obj.whatsappNumber ||
    obj.phone ||
    obj.noWa ||
    obj.no_hp ||
    ""
  );
}

function resolveCurrentUserWhatsApp(user, usersList = []) {
  const direct = normalizeWhatsApp(extractRawWhatsAppField(user));
  if (direct) return direct;

  if (Array.isArray(usersList) && usersList.length > 0 && user) {
    const uid = String(user.uid || user.id || "").trim().toLowerCase();
    const email = String(user.email || "").trim().toLowerCase();
    const name = String(user.name || user.fullName || "").trim().toLowerCase();

    const matched = usersList.find((u) => {
      if (!u) return false;
      const uUid = String(u.uid || u.id || "").trim().toLowerCase();
      const uEmail = String(u.email || "").trim().toLowerCase();
      const uName = String(u.name || u.fullName || "").trim().toLowerCase();
      return (
        (uid && uUid && uid === uUid) ||
        (email && uEmail && email === uEmail) ||
        (name && uName && name === uName)
      );
    });

    const fromTeam = normalizeWhatsApp(extractRawWhatsAppField(matched));
    if (fromTeam) return fromTeam;
  }

  return "";
}

function BrandLogo({ sizeClass = "w-14 h-14 sm:w-16 sm:h-16", bordered = false }) {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className={
        sizeClass +
        " aspect-square rounded-xl flex items-center justify-center shrink-0" +
        (bordered ? " overflow-hidden bg-white border-2 border-amber-400 shadow-sm" : " bg-transparent")
      }
      aria-label="CreativeFlow Studio Logo"
    >
      {!imgError ? (
        <img
          src={bordered ? "/Logo_3.jpeg" : "/logo-transparent.png"}
          alt="CreativeFlow Studio Logo"
          onError={() => setImgError(true)}
          className={
            bordered
              ? "w-full h-full object-contain p-1"
              : "w-full h-full object-contain"
          }
        />
      ) : (
        <span className="font-bold text-xs text-sky-700">ADSY</span>
      )}
    </div>
  );
}

function extractGoogleDriveId(url) {
  if (!url) return "";
  const matchFile = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchFile && matchFile[1]) return matchFile[1];
  const matchId = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId && matchId[1]) return matchId[1];
  return "";
}

function extractGoogleDriveFolderId(url) {
  if (!url) return "";
  const matchFolder = String(url).match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/i);
  return matchFolder && matchFolder[1] ? matchFolder[1] : "";
}

function extractFirstValidUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const m = s.match(/https?:\/\/[^\s]+/i);
  if (!m) return s;
  const first = m[0];
  // Handle accidentally concatenated duplicate URLs with no whitespace
  const secondIdx = first.slice(8).search(/https?:\/\//i);
  return secondIdx >= 0 ? first.slice(0, secondIdx + 8) : first;
}

function formatBytesMB(bytes) {
  const num = Number(bytes) || 0;
  if (num <= 0) return "0 MB";
  const mb = num / (1024 * 1024);
  return mb >= 100 ? `${mb.toFixed(0)} MB` : `${mb.toFixed(1)} MB`;
}

async function downloadFileWithProgress(url, filename, onProgress) {
  if (!url) return { mode: "none" };
  const safeName = String(filename || "raw-video").replace(/[\\/:*?"<>|]/g, "_");

  // On native mobile/macOS WebView bridges, delegate directly to OS download manager
  if (typeof window !== "undefined") {
    if (window.AndroidBridge?.downloadFile) {
      window.AndroidBridge.downloadFile(url, safeName);
      return { mode: "native" };
    }
    if (window.webkit?.messageHandlers?.downloadFile) {
      window.webkit.messageHandlers.downloadFile.postMessage({ url, filename: safeName });
      return { mode: "native" };
    }
  }

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentType = String(res.headers.get("content-type") || "").toLowerCase();
    // If Google returns HTML (e.g. login or virus-scan confirm page), fallback to direct download
    if (contentType.includes("text/html")) {
      triggerDirectDownload(url, safeName);
      return { mode: "fallback" };
    }

    const total = Number(res.headers.get("content-length")) || 0;
    if (!res.body || typeof res.body.getReader !== "function") {
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      triggerDirectDownload(blobUrl, safeName);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      if (onProgress) onProgress({ loaded: blob.size, total: blob.size, percent: 100 });
      return { mode: "blob" };
    }

    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;
    let lastEmit = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength || value.length || 0;
      const now = Date.now();
      if (now - lastEmit >= 120) {
        lastEmit = now;
        const percent = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0;
        if (onProgress) onProgress({ loaded, total, percent });
      }
    }

    if (onProgress) onProgress({ loaded, total: total || loaded, percent: 100 });
    const blob = new Blob(chunks, { type: contentType || "application/octet-stream" });
    const blobUrl = URL.createObjectURL(blob);
    triggerDirectDownload(blobUrl, safeName);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
    return { mode: "stream" };
  } catch {
    triggerDirectDownload(url, safeName);
    return { mode: "fallback" };
  }
}

function triggerDirectDownload(url, filename = "raw-video") {
  if (!url) return;
  const safeName = String(filename || "raw-video").replace(/[\\/:*?"<>|]/g, "_");
  if (typeof window !== "undefined") {
    if (window.webkit?.messageHandlers?.downloadFile) {
      window.webkit.messageHandlers.downloadFile.postMessage({ url, filename: safeName });
      return;
    }
    if (window.AndroidBridge?.downloadFile) {
      window.AndroidBridge.downloadFile(url, safeName);
      return;
    }
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function VideoPreviewPlayer({ previewUrl, title, platform, compact = false }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [driveIframeFallback, setDriveIframeFallback] = useState(false);
  const [showOverlayControls, setShowOverlayControls] = useState(false);
  const videoRef = React.useRef(null);

  const driveId = useMemo(() => extractGoogleDriveId(previewUrl), [previewUrl]);
  const drivePreviewUrl = driveId ? "https://drive.google.com/file/d/" + driveId + "/preview?autoplay=1&loop=1" : "";
  const driveDownloadUrl = driveId ? "https://drive.google.com/uc?export=download&id=" + driveId : previewUrl;
  const useIframe = Boolean(driveId && driveIframeFallback);
  const directVideoSrc = driveId ? driveDownloadUrl : previewUrl;

  useEffect(() => {
    setDriveIframeFallback(false);
    setShowOverlayControls(false);
  }, [previewUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!directVideoSrc || useIframe || !el) {
      setIsPlaying(false);
      return;
    }
    el.currentTime = 0;
    el.loop = true;
    el.muted = false;
    setIsMuted(false);
    el.play()
      .then(() => setIsPlaying(true))
      .catch(() => {
        el.muted = true;
        setIsMuted(true);
        el.play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      });
  }, [directVideoSrc, useIframe]);

  const togglePlay = () => {
    if (!videoRef.current || !directVideoSrc) return;
    setShowOverlayControls(true);
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleDownload = async () => {
    if (!previewUrl) return;
    const safeName = (title || "video-9x16").toLowerCase().replace(/[^a-z0-9]+/g, "-") || "video-9x16";
    const filename = safeName + ".mp4";
    if (driveId) {
      if (window.webkit?.messageHandlers?.downloadFile) {
        window.webkit.messageHandlers.downloadFile.postMessage({
          url: driveDownloadUrl,
          filename,
        });
        return;
      }
      if (window.AndroidBridge?.downloadFile) {
        window.AndroidBridge.downloadFile(driveDownloadUrl, filename);
        return;
      }
      window.open(driveDownloadUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (window.webkit?.messageHandlers?.downloadFile) {
      window.webkit.messageHandlers.downloadFile.postMessage({
        url: previewUrl,
        filename,
      });
      return;
    }
    if (window.AndroidBridge?.downloadFile) {
      window.AndroidBridge.downloadFile(previewUrl, filename);
      return;
    }
    try {
      const response = await fetch(previewUrl);
      if (!response.ok) throw new Error("fetch failed");
      const blob = await response.blob();
      if (!blob || blob.size === 0) throw new Error("empty blob");
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(previewUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className={`w-full ${compact ? "" : "max-w-[270px] mx-auto"} flex flex-col gap-2`}>
      {!compact && (
        <div className="flex items-center justify-between gap-1.5">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-800 border border-sky-200 truncate">
            9:16 • {platform}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
            {driveId ? "Drive" : "MP4"}
          </span>
        </div>
      )}

      <div className="relative w-full aspect-[9/16] rounded-2xl overflow-hidden bg-slate-900 border-2 border-sky-200 shadow-sm block">
        {previewUrl ? (
          useIframe ? (
            <iframe
              src={drivePreviewUrl}
              title={title || "Preview Video Google Drive"}
              allow="autoplay; encrypted-media"
              allowFullScreen
              className="absolute -top-[2%] -left-[5%] w-[106%] h-[104%] border-0 block"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                src={directVideoSrc}
                muted={isMuted}
                loop
                playsInline
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onError={() => {
                  if (driveId && !driveIframeFallback) {
                    setDriveIframeFallback(true);
                  }
                }}
                onClick={togglePlay}
                className="w-full h-full object-cover cursor-pointer block"
              />
              {showOverlayControls && (
                <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between gap-1.5 bg-slate-950/70 backdrop-blur-xs text-white px-2.5 py-1.5 rounded-xl pointer-events-auto">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? "Jeda" : "Putar"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                  >
                    {isMuted ? <VolumeX className="w-3.5 h-3.5 text-amber-300" /> : <Volume2 className="w-3.5 h-3.5 text-sky-300" />}
                    <span>{isMuted ? "Mute" : "Audio"}</span>
                  </button>
                </div>
              )}
            </>
          )
        ) : (
          <div className="w-full h-full p-4 text-center text-slate-300 flex flex-col items-center justify-center gap-2">
            <div className="w-10 h-10 rounded-full bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
              <Film className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-white">Frame Vertikal 9:16</p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Belum ada link preview untuk <span className="text-amber-300">{title}</span>.
            </p>
          </div>
        )}
      </div>

      {previewUrl && !useIframe && showOverlayControls && (
        <div className="w-full grid grid-cols-2 gap-1.5 bg-slate-100 border border-slate-200 p-1.5 rounded-xl">
          <button
            type="button"
            onClick={togglePlay}
            className="w-full h-8 inline-flex items-center justify-center gap-1 px-2 rounded-lg bg-white hover:bg-sky-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 text-sky-700" /> : <Play className="w-3.5 h-3.5 text-sky-700" />}
            {isPlaying ? "Jeda" : "Putar"}
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className="w-full h-8 inline-flex items-center justify-center gap-1 px-2 rounded-lg bg-white hover:bg-amber-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
            title={isMuted ? "Nyalakan Suara" : "Bisukan"}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5 text-amber-600" /> : <Volume2 className="w-3.5 h-3.5 text-sky-700" />}
            <span>{isMuted ? "Mute" : "Audio"}</span>
          </button>
        </div>
      )}

      {previewUrl && driveId && (
        <a
          href={previewUrl}
          target="_blank"
          rel="noreferrer"
          className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold transition"
        >
          Buka di Google Drive
        </a>
      )}

      {previewUrl && (
        <button
          type="button"
          onClick={handleDownload}
          className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
        >
          <Download className="w-3.5 h-3.5" />
          Unduh Video
        </button>
      )}
      

    </div>
  );
}

function parseReferenceVideoInfo(referenceUrl = "", brief = "") {
  const rawRef = String(referenceUrl || "").trim();
  const briefUrls = String(brief || "").match(/https?:\/\/[^\s"'<>]+/gi) || [];
  const isPlayableSocialOrVideo = (u) => {
    const l = String(u || "").toLowerCase();
    return (
      Boolean(extractGoogleDriveId(u)) ||
      l.includes("tiktok.com") ||
      l.includes("instagram.com") ||
      l.includes("facebook.com") ||
      l.includes("fb.watch") ||
      /\.mp4(\?|$)/i.test(l)
    );
  };
  const briefVideoUrl = briefUrls.find(isPlayableSocialOrVideo) || "";
  const url =
    rawRef && isPlayableSocialOrVideo(rawRef)
      ? rawRef
      : briefVideoUrl || rawRef || briefUrls[0] || "";
  if (!url) {
    return { url: "", kind: "none", badge: "Referensi", openLabel: "Buka Referensi", embedUrl: "", driveId: "" };
  }
  const low = url.toLowerCase();
  const driveId = extractGoogleDriveId(url);
  if (driveId) {
    return {
      url,
      kind: "drive_file",
      badge: "Drive",
      openLabel: "Buka di Google Drive",
      embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
      downloadUrl: `https://drive.google.com/uc?export=download&id=${driveId}`,
      driveId,
    };
  }
  if (low.includes("drive.google.com")) {
    return {
      url,
      kind: "drive_folder",
      badge: "Drive",
      openLabel: "Buka di Google Drive",
      embedUrl: "",
      driveId: "",
    };
  }
  if (low.includes("tiktok.com")) {
    const ttMatch = url.match(/\/(?:video|v)\/(\d+)/i);
    const ttId = ttMatch && ttMatch[1] ? ttMatch[1] : "";
    return {
      url,
      kind: "tiktok",
      badge: "TikTok",
      openLabel: "Buka di TikTok",
      embedUrl: ttId ? `https://www.tiktok.com/embed/v2/${ttId}` : "",
      driveId: "",
    };
  }
  if (low.includes("instagram.com")) {
    const igMatch = url.match(/instagram\.com\/(?:[^/]+\/)?(reel|reels|p|tv)\/([a-zA-Z0-9_-]+)/i);
    const igType = igMatch && igMatch[1] ? (igMatch[1].toLowerCase() === "reels" ? "reel" : igMatch[1].toLowerCase()) : "reel";
    const igCode = igMatch && igMatch[2] ? igMatch[2] : "";
    return {
      url,
      kind: "instagram",
      badge: "Instagram",
      openLabel: "Buka di Instagram",
      embedUrl: igCode ? `https://www.instagram.com/${igType}/${igCode}/embed/` : "",
      driveId: "",
    };
  }
  if (low.includes("facebook.com") || low.includes("fb.watch")) {
    return {
      url,
      kind: "facebook",
      badge: "Facebook",
      openLabel: "Buka di Facebook",
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`,
      driveId: "",
    };
  }
  if (/\.mp4(\?|$)/i.test(low)) {
    return {
      url,
      kind: "mp4",
      badge: "MP4",
      openLabel: "Buka Link Referensi",
      embedUrl: "",
      driveId: "",
    };
  }
  return {
    url,
    kind: "link",
    badge: "Link",
    openLabel: "Buka Link Referensi",
    embedUrl: "",
    driveId: "",
  };
}

const tiktokRefVideoCache = new Map();
const TT_REF_SESSION_KEY = "cf_tt_ref_cache_v1";

function readTtRefSessionCache(url) {
  if (tiktokRefVideoCache.has(url)) return tiktokRefVideoCache.get(url);
  try {
    const raw = window.sessionStorage.getItem(TT_REF_SESSION_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    const entry = parsed?.[url];
    if (entry && Date.now() - Number(entry.savedAt || 0) < 2 * 60 * 60 * 1000) {
      tiktokRefVideoCache.set(url, entry);
      return entry;
    }
  } catch (_) {}
  return undefined;
}

function writeTtRefSessionCache(url, value) {
  const entry = { ...value, savedAt: Date.now() };
  tiktokRefVideoCache.set(url, entry);
  try {
    const raw = window.sessionStorage.getItem(TT_REF_SESSION_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[url] = entry;
    window.sessionStorage.setItem(TT_REF_SESSION_KEY, JSON.stringify(parsed));
  } catch (_) {}
}

function ReferenceVideoPlayer({ referenceUrl, brief, title }) {
  const info = useMemo(() => parseReferenceVideoInfo(referenceUrl, brief), [referenceUrl, brief]);
  const [driveFallbackIframe, setDriveFallbackIframe] = useState(false);
  const [resolvedTiktokPlayUrl, setResolvedTiktokPlayUrl] = useState("");
  const [resolvedTiktokVideoId, setResolvedTiktokVideoId] = useState("");
  const [resolvedTiktokCover, setResolvedTiktokCover] = useState("");
  const [resolvingTiktok, setResolvingTiktok] = useState(false);
  const [tiktokLoadFailed, setTiktokLoadFailed] = useState(false);
  const [isDownloadingRef, setIsDownloadingRef] = useState(false);

  useEffect(() => {
    setDriveFallbackIframe(false);
    setResolvedTiktokPlayUrl("");
    setResolvedTiktokVideoId("");
    setResolvedTiktokCover("");
    setTiktokLoadFailed(false);
    if (info.kind !== "tiktok" || !info.url) {
      setResolvingTiktok(false);
      return;
    }
    const cached = readTtRefSessionCache(info.url);
    if (cached && typeof cached === "object") {
      setResolvedTiktokPlayUrl(cached.playUrl || "");
      setResolvedTiktokVideoId(cached.videoId || "");
      setResolvedTiktokCover(cached.cover || "");
      setResolvingTiktok(false);
      if (!cached.playUrl && !cached.videoId) setTiktokLoadFailed(true);
      return;
    }
    let cancelled = false;
    setResolvingTiktok(true);
    fetch(`/api/tiktok-video?url=${encodeURIComponent(info.url)}`)
      .then((res) => res.json().catch(() => ({})))
      .then((data) => {
        if (cancelled) return;
        const play = data?.ok && data?.playUrl ? String(data.playUrl).trim() : "";
        const vidId = data?.ok && data?.videoId ? String(data.videoId).trim() : "";
        const cov = data?.ok && data?.cover ? String(data.cover).trim() : "";
        if (play || vidId) {
          writeTtRefSessionCache(info.url, { playUrl: play, videoId: vidId, cover: cov });
        }
        setResolvedTiktokPlayUrl(play);
        setResolvedTiktokVideoId(vidId);
        setResolvedTiktokCover(cov);
        if (!play && !vidId) setTiktokLoadFailed(true);
      })
      .catch(() => {
        if (cancelled) return;
        setResolvedTiktokPlayUrl("");
        setResolvedTiktokVideoId("");
        setResolvedTiktokCover("");
        setTiktokLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setResolvingTiktok(false);
      });
    return () => {
      cancelled = true;
    };
  }, [info.kind, info.url]);

  const directRefVideoUrl =
    info.kind === "mp4"
      ? info.url
      : info.kind === "drive_file" && !driveFallbackIframe
      ? info.downloadUrl
      : info.kind === "tiktok" && resolvedTiktokPlayUrl
      ? resolvedTiktokPlayUrl
      : "";

  const effectiveEmbedUrl =
    info.kind === "tiktok" && resolvedTiktokVideoId
      ? `https://www.tiktok.com/embed/v2/${resolvedTiktokVideoId}`
      : info.embedUrl;

  const handleDownloadRef = async () => {
    if (!info.url) return;
    if (info.kind === "drive_file" && info.downloadUrl) {
      const safeName = (title || "referensi-drive").toLowerCase().replace(/[^a-z0-9]+/g, "-") || "referensi-drive";
      if (window.webkit?.messageHandlers?.downloadFile) {
        window.webkit.messageHandlers.downloadFile.postMessage({
          url: info.downloadUrl,
          filename: `${safeName}.mp4`,
        });
        return;
      }
      window.open(info.downloadUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (info.kind === "tiktok") {
      setIsDownloadingRef(true);
      try {
        const safeName = (title || "referensi-tiktok").toLowerCase().replace(/[^a-z0-9]+/g, "-") || "referensi-tiktok";
        const filename = `${safeName}.mp4`;
        const proxyPath = `/api/tiktok-video?url=${encodeURIComponent(info.url)}&download=1`;
        const absoluteProxyUrl = `${window.location.origin}${proxyPath}`;
        if (window.webkit?.messageHandlers?.downloadFile) {
          window.webkit.messageHandlers.downloadFile.postMessage({
            url: absoluteProxyUrl,
            filename,
          });
          return;
        }
        const res = await fetch(proxyPath);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (!blob || blob.size === 0) throw new Error("empty blob");
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500);
      } catch {
        window.open(info.url, "_blank", "noopener,noreferrer");
      } finally {
        setIsDownloadingRef(false);
      }
      return;
    }
    if (info.kind === "mp4") {
      try {
        const res = await fetch(info.url);
        if (!res.ok) throw new Error("fetch failed");
        const blob = await res.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        const safeName = (title || "referensi-9x16").toLowerCase().replace(/[^a-z0-9]+/g, "-");
        a.download = `${safeName}.mp4`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(blobUrl);
        return;
      } catch {
        window.open(info.url, "_blank", "noopener,noreferrer");
        return;
      }
    }
    window.open(info.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="w-full h-full flex flex-col gap-2">
      <div className="relative w-full aspect-[9/16] rounded-2xl overflow-hidden bg-slate-900 border-2 border-violet-200 shadow-sm flex items-center justify-center">
        {!info.url ? (
          <div className="p-3 text-center text-slate-300 flex flex-col items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-violet-500/20 border border-violet-400/40 flex items-center justify-center text-violet-300">
              <Film className="w-4 h-4" />
            </div>
            <p className="text-xs font-semibold text-white">Video Referensi</p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Belum ada link referensi untuk order ini.
            </p>
          </div>
        ) : resolvingTiktok ? (
          <div className="p-3 text-center text-slate-300 flex flex-col items-center gap-2">
            <div className="w-7 h-7 rounded-full border-2 border-violet-400/40 border-t-violet-300 animate-spin" />
            <p className="text-[11px] text-slate-300">Memuat video TikTok...</p>
          </div>
        ) : directRefVideoUrl ? (
          <video
            src={directRefVideoUrl}
            poster={resolvedTiktokCover || undefined}
            controls
            preload="metadata"
            playsInline
            loop
            muted={false}
            onError={() => {
              if (info.kind === "drive_file" && !driveFallbackIframe) {
                setDriveFallbackIframe(true);
              } else if (info.kind === "tiktok") {
                setResolvedTiktokPlayUrl("");
                setTiktokLoadFailed(true);
              }
            }}
            className="w-full h-full object-cover block"
          />
        ) : effectiveEmbedUrl && !(info.kind === "tiktok" && tiktokLoadFailed && !resolvedTiktokVideoId) ? (
          <iframe
            src={effectiveEmbedUrl}
            title={`Referensi ${info.badge}`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0 block bg-white"
          />
        ) : (
          <div className="p-3 text-center text-slate-300 flex flex-col items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-violet-500/20 border border-violet-400/40 flex items-center justify-center text-violet-300">
              <Film className="w-4 h-4" />
            </div>
            <p className="text-xs font-semibold text-white">Referensi {info.badge}</p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Preview langsung tidak tersedia untuk link ini. Gunakan tombol di bawah untuk membuka.
            </p>
          </div>
        )}
      </div>

      {info.url && (
        <>
          <a
            href={info.url}
            target="_blank"
            rel="noreferrer"
            className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold transition text-center truncate"
          >
            {info.openLabel}
          </a>
          <button
            type="button"
            disabled={isDownloadingRef}
            onClick={handleDownloadRef}
            className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400 text-white text-xs font-semibold transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            {isDownloadingRef ? "Mengunduh..." : "Unduh Video"}
          </button>
        </>
      )}
    </div>
  );
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("Render error tertangkap AppErrorBoundary:", error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-slate-950 text-white p-6 flex items-center justify-center">
          <div className="max-w-xl w-full rounded-2xl border border-rose-500/40 bg-slate-900 p-5 space-y-3">
            <h2 className="text-base font-bold text-rose-400">Terjadi Error Render pada Komponen</h2>
            <pre className="text-xs bg-slate-950 p-3 rounded-xl overflow-x-auto text-rose-200 whitespace-pre-wrap">
              {String(this.state.error?.stack || this.state.error?.message || this.state.error)}
            </pre>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-xs font-semibold cursor-pointer"
            >
              Coba Render Ulang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function CreativeFlowApp() {
  const [currentUser, setCurrentUser] = useState(null);
  const [activeLeftNav, setActiveLeftNav] = useState("dashboard");
  const navHistoryRef = useRef(["dashboard"]);
  const navHistoryIdxRef = useRef(0);
  const isNavTraversingRef = useRef(false);

  const pushNavStateToNative = () => {
    try {
      const idx = navHistoryIdxRef.current;
      const len = navHistoryRef.current.length;
      window.webkit?.messageHandlers?.navState?.postMessage({
        canBack: idx > 0,
        canForward: idx < len - 1,
      });
    } catch (_) {}
  };

  useEffect(() => {
    if (isNavTraversingRef.current) {
      isNavTraversingRef.current = false;
      pushNavStateToNative();
      return;
    }
    const hist = navHistoryRef.current;
    const idx = navHistoryIdxRef.current;
    if (hist[idx] !== activeLeftNav) {
      const sliced = hist.slice(0, idx + 1);
      sliced.push(activeLeftNav);
      // Keep at most 15 navigation steps
      const trimmed = sliced.length > 15 ? sliced.slice(sliced.length - 15) : sliced;
      navHistoryRef.current = trimmed;
      navHistoryIdxRef.current = trimmed.length - 1;
    }
    pushNavStateToNative();
  }, [activeLeftNav]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.__cfNav = {
      home: () => {
        setActiveLeftNav("dashboard");
      },
      back: () => {
        // 1. Close topmost open modal/popup/lightbox first before navigating tab history
        if (typeof document !== "undefined") {
          const overlays = Array.from(document.querySelectorAll(".fixed.inset-0")).filter((el) => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          });
          if (overlays.length > 0) {
            overlays.sort((a, b) => {
              const za = parseInt(window.getComputedStyle(a).zIndex || "0", 10) || 0;
              const zb = parseInt(window.getComputedStyle(b).zIndex || "0", 10) || 0;
              return za - zb;
            });
            const top = overlays[overlays.length - 1];
            const closeBtn = Array.from(top.querySelectorAll("button")).find((btn) => {
              const label = (btn.getAttribute("aria-label") || "").trim().toLowerCase();
              const text = (btn.textContent || "").trim().toLowerCase();
              return (
                label.includes("tutup") ||
                label.includes("close") ||
                text === "tutup" ||
                text === "batal"
              );
            });
            if (closeBtn) {
              closeBtn.click();
            } else {
              top.click();
            }
            return true;
          }
        }
        // 2. Otherwise step back through the 15-step tab history
        if (navHistoryIdxRef.current <= 0) return false;
        navHistoryIdxRef.current -= 1;
        isNavTraversingRef.current = true;
        setActiveLeftNav(navHistoryRef.current[navHistoryIdxRef.current]);
        return true;
      },
      forward: () => {
        if (navHistoryIdxRef.current >= navHistoryRef.current.length - 1) return false;
        navHistoryIdxRef.current += 1;
        isNavTraversingRef.current = true;
        setActiveLeftNav(navHistoryRef.current[navHistoryIdxRef.current]);
        return true;
      },
    };
    pushNavStateToNative();
    return () => {
      try {
        delete window.__cfNav;
      } catch (_) {}
    };
  }, []);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profileOverrides, setProfileOverrides] = useState({});
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [profilePhotoDraft, setProfilePhotoDraft] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileEmailDraft, setProfileEmailDraft] = useState("");
  const [profileWaDraft, setProfileWaDraft] = useState("");
  const [uiTheme, setUiTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("cf_ui_theme");
      return saved === "default" ? "default" : "liquidglass";
    } catch {
      return "liquidglass";
    }
  });
  const [profileThemeDraft, setProfileThemeDraft] = useState(() => {
    try {
      const saved = localStorage.getItem("cf_ui_theme");
      return saved === "default" ? "default" : "liquidglass";
    } catch {
      return "liquidglass";
    }
  });
  const resolveEffectiveMode = (modeValue) => {
    if (modeValue === "dark") return "dark";
    if (modeValue === "light") return "light";
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return "light";
  };
  const [uiMode, setUiMode] = useState(() => {
    try {
      const saved = localStorage.getItem("cf_ui_mode");
      return saved === "dark" || saved === "light" || saved === "system" ? saved : "system";
    } catch {
      return "system";
    }
  });
  const [profileModeDraft, setProfileModeDraft] = useState(() => {
    try {
      const saved = localStorage.getItem("cf_ui_mode");
      return saved === "dark" || saved === "light" || saved === "system" ? saved : "system";
    } catch {
      return "system";
    }
  });
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  useEffect(() => {
    const applyMode = () => {
      if (typeof document !== "undefined") {
        document.documentElement.dataset.theme = uiTheme === "liquidglass" ? "liquidglass" : "default";
        document.documentElement.dataset.mode = resolveEffectiveMode(uiMode);
      }
    };
    applyMode();
    try {
      localStorage.setItem("cf_ui_theme", uiTheme === "liquidglass" ? "liquidglass" : "default");
      localStorage.setItem("cf_ui_mode", uiMode === "dark" || uiMode === "light" ? uiMode : "system");
    } catch {
      // ignore storage errors
    }
    if (uiMode !== "system" || typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyMode();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    if (typeof mq.addListener === "function") {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
    return undefined;
  }, [uiTheme, uiMode]);

  useEffect(() => {
    const remoteTheme = currentUser?.uiTheme;
    if (remoteTheme === "liquidglass" || remoteTheme === "default") {
      setUiTheme(remoteTheme);
    }
  }, [currentUser?.uiTheme]);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [androidUpdateInfo, setAndroidUpdateInfo] = useState(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const bridge = window.AndroidBridge;
    if (!bridge || typeof bridge.getAppVersionCode !== "function") return;
    let cancelled = false;
    fetch(`/app-version.json?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((info) => {
        if (cancelled || !info) return;
        const remoteCode = Number(info.androidVersionCode || 0);
        const localCode = Number(bridge.getAppVersionCode() || 0);
        if (remoteCode > localCode && info.androidApkUrl) {
          setAndroidUpdateInfo({
            versionCode: remoteCode,
            versionName: String(info.androidVersionName || `${remoteCode}`),
            apkUrl: String(info.androidApkUrl),
            notes: String(info.notes || ""),
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Disable Android APK pull-to-refresh whenever any popup/modal is open
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const bridge = window.AndroidBridge;
    if (!bridge || typeof bridge.setPullToRefreshEnabled !== "function") return;
    let lastState = null;
    const syncPullToRefresh = () => {
      const hasOpenModal = Boolean(document.querySelector(".fixed.inset-0"));
      const shouldEnable = !hasOpenModal;
      if (shouldEnable !== lastState) {
        lastState = shouldEnable;
        try {
          bridge.setPullToRefreshEnabled(shouldEnable);
        } catch {
          // ignore bridge error
        }
      }
    };
    syncPullToRefresh();
    const observer = new MutationObserver(syncPullToRefresh);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      try {
        bridge.setPullToRefreshEnabled(true);
      } catch {
        // ignore bridge error
      }
    };
  }, []);
  const [auditorToastMsg, setAuditorToastMsg] = useState("");
  const auditorToastTimerRef = useRef(null);
  const triggerAuditorLockToast = (customMsg) => {
    setAuditorToastMsg(customMsg || "Mode Auditor: hanya bisa melihat (aksi dikunci).");
    if (auditorToastTimerRef.current) clearTimeout(auditorToastTimerRef.current);
    auditorToastTimerRef.current = setTimeout(() => setAuditorToastMsg(""), 2400);
  };
  const [successToastMsg, setSuccessToastMsg] = useState("");
  const successToastTimerRef = useRef(null);
  const triggerSuccessToast = (msg) => {
    setSuccessToastMsg(String(msg || ""));
    if (successToastTimerRef.current) clearTimeout(successToastTimerRef.current);
    successToastTimerRef.current = setTimeout(() => setSuccessToastMsg(""), 3000);
  };
  const profileBtnRef = useRef(null);
  const pendingOrderedScriptIdRef = useRef(null);
  const [profilePopupPos, setProfilePopupPos] = useState({ left: 16, bottom: 84, width: 380 });
  const resolvedUserName = currentUser?.name || currentUser?.displayName || auth?.currentUser?.displayName || "Pengguna";
  const resolvedUserRole = currentUser?.role || "Editor";
  const resolvedUserEmail = currentUser?.email || auth?.currentUser?.email || "";

  const profileStorageKey = `cf_profile_${String(resolvedUserEmail || resolvedUserName || "default").trim().toLowerCase()}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(profileStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        setProfileOverrides(parsed && typeof parsed === "object" ? parsed : {});
      } else {
        setProfileOverrides({});
      }
    } catch {
      setProfileOverrides({});
    }
  }, [profileStorageKey]);

  const displayUserName = (profileOverrides.name || resolvedUserName || "User").trim();
  const displayUserEmail = (profileOverrides.email ?? resolvedUserEmail ?? "").trim();
  const displayUserWa = (
    profileOverrides.whatsapp ??
    currentUser?.whatsapp ??
    currentUser?.wa ??
    currentUser?.phone ??
    ""
  ).trim();
  const displayUserPhoto =
    profileOverrides.photo ||
    currentUser?.photoURL ||
    currentUser?.photo ||
    currentUser?.avatar ||
    "";

  const updateProfilePopupPosition = () => {
    if (typeof window === "undefined") return;
    const isDesktop = window.innerWidth >= 1024;
    const el = profileBtnRef.current;
    const rect = el ? el.getBoundingClientRect() : null;
    const popupWidth = Math.min(416, window.innerWidth - 24);
    if (!isDesktop || !rect || (rect.width === 0 && rect.height === 0)) {
      const centeredLeft = Math.max(12, Math.round((window.innerWidth - popupWidth) / 2));
      setProfilePopupPos({ left: centeredLeft, bottom: 0, width: popupWidth, centered: true });
      return;
    }
    const clampedLeft = Math.max(12, Math.min(rect.left, window.innerWidth - popupWidth - 12));
    const bottomOffset = Math.max(12, window.innerHeight - rect.top + 10);
    setProfilePopupPos({ left: clampedLeft, bottom: bottomOffset, width: popupWidth, centered: false });
  };

  const handleCloseProfileModal = () => {
    document.documentElement.dataset.theme = uiTheme;
    document.documentElement.dataset.mode = resolveEffectiveMode(uiMode);
    setProfileThemeDraft(uiTheme);
    setProfileModeDraft(uiMode);
    setIsProfileModalOpen(false);
  };

  const handleOpenProfileModal = () => {
    if (isProfileModalOpen) {
      handleCloseProfileModal();
      return;
    }
    updateProfilePopupPosition();
    requestAnimationFrame(() => {
      updateProfilePopupPosition();
      setTimeout(() => {
        updateProfilePopupPosition();
      }, 220);
    });
    setProfileNameDraft(displayUserName);
    setProfileEmailDraft(displayUserEmail);
    setProfileWaDraft(displayUserWa);
    setProfilePhotoDraft(displayUserPhoto);
    setProfileThemeDraft(uiTheme);
    setProfileModeDraft(uiMode);
    setProfileError("");
    setIsProfileModalOpen(true);
  };

  const handleProfilePhotoChange = (e) => {
    const file = e.target.files?.[0];
    setProfileError("");
    if (!file) return;
    const maxBytes = 5 * 1024 * 1024;
    if (!file.type.startsWith("image/")) {
      setProfileError("Format file harus berupa gambar (JPG, PNG, atau WebP).");
      e.target.value = "";
      return;
    }
    if (file.size > maxBytes) {
      setProfileError("Ukuran gambar melebihi batas maksimal 5 MB. Pilih file yang lebih kecil.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 320;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const targetW = Math.max(1, Math.round((img.width || maxDim) * scale));
          const targetH = Math.max(1, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const compressed = canvas.toDataURL("image/jpeg", 0.82);
            setProfilePhotoDraft(compressed);
            return;
          }
        } catch {
          // fallback ke data URL asli jika canvas gagal
        }
        setProfilePhotoDraft(reader.result);
      };
      img.onerror = () => {
        setProfileError("Gagal memproses file gambar. Coba pilih gambar lain.");
      };
      img.src = reader.result;
    };
    reader.onerror = () => {
      setProfileError("Gagal membaca file gambar. Coba pilih ulang.");
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    const cleanedName = String(profileNameDraft || "").trim();
    const cleanedEmail = String(profileEmailDraft || "").trim();
    const rawWa = String(profileWaDraft || "").trim();
    const cleanedWa =
      typeof normalizeWhatsApp === "function"
        ? normalizeWhatsApp(rawWa)
        : rawWa.replace(/[^0-9]/g, "");

    if (!cleanedName) {
      setProfileError("Nama tampilan tidak boleh kosong.");
      return;
    }
    if (cleanedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setProfileError("Format email belum valid.");
      return;
    }
    if (rawWa && (!cleanedWa || cleanedWa.length < 8)) {
      setProfileError("Nomor WhatsApp minimal 8 digit.");
      return;
    }

    setIsSavingProfile(true);
    setProfileError("");

    const nextTheme = profileThemeDraft === "liquidglass" ? "liquidglass" : "default";
    const nextMode = profileModeDraft === "dark" || profileModeDraft === "light" ? profileModeDraft : "system";
    const nextData = {
      name: cleanedName,
      email: cleanedEmail,
      whatsapp: cleanedWa,
      photo: profilePhotoDraft || "",
      uiTheme: nextTheme,
      uiMode: nextMode,
    };

    setUiTheme(nextTheme);
    setUiMode(nextMode);
    setProfileOverrides(nextData);
    try {
      localStorage.setItem(profileStorageKey, JSON.stringify(nextData));
      const newKey = `cf_profile_${String(cleanedEmail || cleanedName || "default").trim().toLowerCase()}`;
      if (newKey !== profileStorageKey) {
        localStorage.setItem(newKey, JSON.stringify(nextData));
      }
    } catch {
      // Abaikan jika penyimpanan penuh
    }

    const targetUserDocId =
      currentUser?.docId || currentUser?.id || auth?.currentUser?.uid || "";

    if (db && targetUserDocId && typeof setDoc === "function" && typeof doc === "function") {
      try {
        const firestorePayload = {
          name: cleanedName,
          displayName: cleanedName,
          ...(cleanedEmail ? { email: cleanedEmail } : {}),
          whatsapp: cleanedWa,
          photoURL: profilePhotoDraft || "",
          uiTheme: nextTheme,
          updatedAt: typeof serverTimestamp === "function" ? serverTimestamp() : new Date().toISOString(),
        };
        await setDoc(doc(db, "teamUsers", String(targetUserDocId)), firestorePayload, { merge: true });
      } catch (err) {
        console.error("Gagal menyinkronkan profil ke Firestore:", err);
        setProfileError("Tersimpan di browser, tetapi sinkronisasi ke Firestore gagal. Coba lagi.");
        setIsSavingProfile(false);
        return;
      }
    }

    if (typeof setCurrentUser === "function" && currentUser) {
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              name: cleanedName,
              displayName: cleanedName,
              ...(cleanedEmail ? { email: cleanedEmail } : {}),
              whatsapp: cleanedWa,
              photoURL: profilePhotoDraft || "",
              uiTheme: nextTheme,
            }
          : prev
      );
    }
    if (typeof setEditWaNumber === "function") {
      setEditWaNumber(cleanedWa);
    }

    setIsSavingProfile(false);
    setIsProfileModalOpen(false);
  };  const [newContentType, setNewContentType] = useState("");
  const [newPillar, setNewPillar] = useState("");
  const [newBrand, setNewBrand] = useState("");
  const [selectedOrderAccounts, setSelectedOrderAccounts] = useState([]);
  const [editWaNumber, setEditWaNumber] = useState("");
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState("login");
  const [devPreviewRole, setDevPreviewRole] = useState(null);
  const [devPreviewUseRealtime, setDevPreviewUseRealtime] = useState(true);
  const devPreviewRoleRef = useRef(null);
  const [teamUsers, setTeamUsers] = useState(() => {
    try {
      const raw = localStorage.getItem("cf_cache_team_users_v1");
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const waRoutingMembersRef = useRef([]);
  const [onlinePresenceMap, setOnlinePresenceMap] = useState({});
  const [presenceTick, setPresenceTick] = useState(0);

  useEffect(() => {
    const tickTimer = setInterval(() => setPresenceTick((t) => t + 1), 10000);
    let unsub = null;
    try {
      unsub = onSnapshot(collection(db, "user_presence"), (snap) => {
        const nextMap = {};
        snap.forEach((d) => {
          const data = d.data() || {};
          const emailKey = String(data.email || "").trim().toLowerCase();
          const idKey = String(data.userId || d.id || "").trim().toLowerCase();
          const seenMs =
            typeof data.lastSeenMs === "number"
              ? data.lastSeenMs
              : data.lastSeen?.toMillis
              ? data.lastSeen.toMillis()
              : typeof data.lastSeen === "number"
              ? data.lastSeen
              : 0;
          const payload = {
            online: Boolean(data.online),
            lastSeenMs: seenMs,
          };
          if (emailKey) nextMap[emailKey] = payload;
          if (idKey) nextMap[idKey] = payload;
        });
        setOnlinePresenceMap(nextMap);
      });
    } catch (_) {}

    const userEmail = String(currentUser?.email || "").trim().toLowerCase();
    const userId = String(currentUser?.docId || currentUser?.id || currentUser?.uid || "").trim();
    const docKey = (userId || userEmail).replace(/[^a-z0-9._-]/gi, "_");

    const sendHeartbeat = (isOnlineNow) => {
      if (!docKey) return;
      const isConnected = typeof navigator !== "undefined" ? navigator.onLine !== false : true;
      setDoc(
        doc(db, "user_presence", docKey),
        {
          userId: userId || docKey,
          email: userEmail,
          name: currentUser?.name || currentUser?.displayName || userEmail,
          online: Boolean(isOnlineNow && isConnected),
          lastSeenMs: Date.now(),
          lastSeen: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
    };

    sendHeartbeat(true);
    const hbTimer = setInterval(() => {
      sendHeartbeat(navigator.onLine !== false);
    }, 20000);

    const onNetOnline = () => sendHeartbeat(true);
    const onNetOffline = () => sendHeartbeat(false);
    const onPageHide = () => sendHeartbeat(false);
    const onBeforeUnload = () => sendHeartbeat(false);

    window.addEventListener("online", onNetOnline);
    window.addEventListener("offline", onNetOffline);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      clearInterval(tickTimer);
      clearInterval(hbTimer);
      window.removeEventListener("online", onNetOnline);
      window.removeEventListener("offline", onNetOffline);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      sendHeartbeat(false);
      if (typeof unsub === "function") unsub();
    };
  }, [currentUser?.email, currentUser?.docId, currentUser?.id, currentUser?.uid, currentUser?.name, currentUser?.displayName]);


  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regRole, setRegRole] = useState("Brand Manager");
  const [regWhatsapp, setRegWhatsapp] = useState("");
  const [authError, setAuthError] = useState("");
  const [waLogs, setWaLogs] = useState([]);
  const [readWaLogIds, setReadWaLogIds] = useState([]);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  useEffect(() => {
    if (!currentUser) {
      setWaLogs([]);
      setReadWaLogIds([]);
      return;
    }
    const scopedLogs = loadAccountWaStorage("cf_wa_logs", currentUser).filter((item) =>
      belongsToWaAccount(item, currentUser) || isWaLogForCurrentAccount(item, currentUser)
    );
    const scopedReadIds = loadAccountWaStorage("cf_read_wa_logs", currentUser);
    setWaLogs(scopedLogs);
    setReadWaLogIds(scopedReadIds);

    if (typeof onSnapshot !== "function" || typeof collection !== "function" || !db) {
      return;
    }

    let unsubscribe = () => {};
    try {
      const logsQuery = typeof query === "function" && typeof orderBy === "function"
        ? collection(db, "waLogs")
        : collection(db, "waLogs");
      unsubscribe = onSnapshot(
        logsQuery,
        (snapshot) => {
          const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
          const cutoffMs = Date.now() - SEVEN_DAYS_MS;
          const expiredDocIds = [];

          const resolveLogTimestampMs = (data = {}, fallbackId = "") => {
            if (typeof data?.createdAtMs === "number" && Number.isFinite(data.createdAtMs) && data.createdAtMs > 0) {
              return data.createdAtMs;
            }
            if (typeof data?.createdAt?.toMillis === "function") {
              const ms = data.createdAt.toMillis();
              if (Number.isFinite(ms) && ms > 0) return ms;
            }
            if (typeof data?.createdAt === "string" || data?.createdAt instanceof Date) {
              const parsed = new Date(data.createdAt).getTime();
              if (Number.isFinite(parsed) && parsed > 0) return parsed;
            }
            const idMatch = String(data?.id || fallbackId || "").match(/^wa_(d{10,})_/);
            if (idMatch) {
              const ms = Number(idMatch[1]);
              if (Number.isFinite(ms) && ms > 0) return ms;
            }
            return null;
          };

          const remoteItems = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() || {};
            const tsMs = resolveLogTimestampMs(data, docSnap.id);
            if (tsMs !== null && tsMs < cutoffMs) {
              expiredDocIds.push(docSnap.id);
              return;
            }
            const item = { id: data.id || docSnap.id, docId: docSnap.id, ...data };
            if (data?.event === "Orderan Baru Masuk Antrean") {
              if (import.meta.env.DEV) console.debug("[CF_WA_DEBUG]", {
                docId: docSnap.id,
                itemTarget: { name: item.targetName, email: item.targetEmail, uid: item.targetUid, bucket: item.recipientBucketKey, ownerUid: item.ownerUid },
                editorUser: { uid: currentUser?.uid, id: currentUser?.id, email: currentUser?.email, name: currentUser?.name, role: currentUser?.role },
                belongs: belongsToWaAccount(item, currentUser),
                isForCurrent: isWaLogForCurrentAccount(item, currentUser),
              });
            }
            if (belongsToWaAccount(item, currentUser) || isWaLogForCurrentAccount(item, currentUser)) {
              remoteItems.push(item);
            }
          });
          if (expiredDocIds.length > 0 && typeof deleteDoc === "function" && typeof doc === "function") {
            Promise.allSettled(
              expiredDocIds.map((expiredId) => deleteDoc(doc(db, "waLogs", expiredId)))
            ).catch(() => {});
          }
          remoteItems.sort((a, b) => (Number(b?.createdAtMs || b?.createdAt?.toMillis?.() || 0) - Number(a?.createdAtMs || a?.createdAt?.toMillis?.() || 0)));
          const deduped = [];
          const seen = new Set();
          for (const item of remoteItems) {
            const key = String(item?.id || item?.docId || "");
            if (key && seen.has(key)) continue;
            if (key) seen.add(key);
            deduped.push(item);
          }
          const nextLogs = deduped.slice(0, 100);
          setWaLogs(nextLogs);
          saveAccountWaStorage("cf_wa_logs", currentUser, nextLogs);
        },
        (err) => {
          console.warn("Sinkronisasi waLogs Firestore terganggu:", err?.message || err);
        }
      );
    } catch (err) {
      console.warn("Gagal memasang listener waLogs:", err?.message || err);
    }

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [currentUser?.uid, currentUser?.id, currentUser?.email, currentUser?.name, currentUser?.role, currentUser?.whatsapp]);

  useEffect(() => {
    if (!currentUser) {
      setWaLogs([]);
      setReadWaLogIds([]);
      return;
    }
    const loadedLogs = readWaListForUser("cf_wa_logs", currentUser).filter((item) =>
      isWaLogForCurrentAccount(item, currentUser)
    );
    const loadedReadIds = readWaListForUser("cf_read_wa_logs", currentUser);
    setWaLogs(loadedLogs);
    setReadWaLogIds(loadedReadIds);
  }, [currentUser?.uid, currentUser?.id, currentUser?.email, currentUser?.name, currentUser?.whatsapp]);
  const [showPassword, setShowPassword] = useState(false);
  const [showResetForm, setShowResetForm] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState("");
  const [sendingReset, setSendingReset] = useState(false);

  const [orders, setOrders] = useState(() => {
    try {
      const raw = localStorage.getItem("cf_cache_orders_v1");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [preProductionScripts, setPreProductionScripts] = useState(() => {
    try {
      const raw = localStorage.getItem("cf_cache_scripts_v1");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("Semua");
  const [platformFilter, setPlatformFilter] = useState("Semua");

  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [batchCount, setBatchCount] = useState(1);
  const [newTitle, setNewTitle] = useState("");
  const [newPlatform, setNewPlatform] = useState("TikTok");
  const [newYellowBasket, setNewYellowBasket] = useState("dengan_keranjang");
  const [newBrief, setNewBrief] = useState("");
  const [newRawFootageUrl, setNewRawFootageUrl] = useState("");
  const [newRawFootageByAccount, setNewRawFootageByAccount] = useState({});
  const [newStoryboardUrl, setNewStoryboardUrl] = useState("");
  const [orderStoryboardZoomUrl, setOrderStoryboardZoomUrl] = useState("");
  const [talentCalendarOpenId, setTalentCalendarOpenId] = useState(null);
  const [talentSubmissions, setTalentSubmissions] = useState(() => {
    try {
      const raw = localStorage.getItem("cf_cache_talent_submissions_v1");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [rawDownloadState, setRawDownloadState] = useState({
    loading: false,
    downloading: false,
    message: "",
    error: "",
    folderName: "",
    files: [],
    currentFileName: "",
    fileIndex: 0,
    totalFiles: 0,
    loaded: 0,
    total: 0,
    percent: 0,
  });
  const [newReferenceUrl, setNewReferenceUrl] = useState("");
  const [newDeadline, setNewDeadline] = useState("");
  const [newPriority, setNewPriority] = useState("Normal");
  const [newAssignedEditor, setNewAssignedEditor] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [isEditingOrder, setIsEditingOrder] = useState(false);
  const [isSavingOrderEdit, setIsSavingOrderEdit] = useState(false);
  const [editOrderForm, setEditOrderForm] = useState({
    title: "",
    yellowBasketType: "dengan_keranjang",
    assignedEditor: "",
    deadline: "",
    priority: "Normal",
    referenceUrl: "",
    brief: "",
    rawFootageUrl: "",
  });
  const [showContentHistory, setShowContentHistory] = useState(false);
  const [editorPillarFilter, setEditorPillarFilter] = useState("Semua");

  // Fashtrack Konten state (Team Produksi submih video hasil langsung ke BM)
  const [isFashtrackOpen, setIsFashtrackOpen] = useState(false);
  const [ftBrand, setFtBrand] = useState("");
  const [ftTitle, setFtTitle] = useState("");
  const [ftReferenceUrl, setFtReferenceUrl] = useState("");
  const [ftBrief, setFtBrief] = useState("");
  const [ftVideoUrl, setFtVideoUrl] = useState("");
  const [ftPostingDate, setFtPostingDate] = useState("");
  const [ftPostingTime, setFtPostingTime] = useState("");
  const [ftCaption, setFtCaption] = useState("");
  const [ftYellowBasket, setFtYellowBasket] = useState("dengan_keranjang");
  const [ftContentType, setFtContentType] = useState("");
  const [ftPillar, setFtPillar] = useState("");
  const [ftSelectedAccounts, setFtSelectedAccounts] = useState([]);
  const [ftVideoByAccount, setFtVideoByAccount] = useState({});
  const [ftAccBm, setFtAccBm] = useState(false);
  const [ftIsTiktokDropdownOpen, setFtIsTiktokDropdownOpen] = useState(false);
  const [showProductivityPanel, setShowProductivityPanel] = useState(false);
  const [productivityRange, setProductivityRange] = useState("30d");
  const [productivityRoleFilter, setProductivityRoleFilter] = useState("Semua");
  const [productivitySearch, setProductivitySearch] = useState("");
  const [summaryPopupKey, setSummaryPopupKey] = useState(null);
  const [orderNavList, setOrderNavList] = useState([]);
  const selectedOrder = useMemo(() => {
    const list = Array.isArray(orders) ? orders : [];
    const targetId = typeof selectedOrderId !== "undefined" ? selectedOrderId : null;
    if (!targetId) return null;
    return (
      list.find(
        (o) =>
          String(o?.docId || "") === String(targetId) ||
          String(o?.id || "") === String(targetId)
      ) || null
    );
  }, [orders, selectedOrderId]);
  const [isWaModalOpen, setIsWaModalOpen] = useState(false);
  const [waPopoverPos, setWaPopoverPos] = useState({ top: 72, right: 24, width: 380 });
  const [tiktokProfileCache, setTiktokProfileCache] = useState(() => {
    try {
      const raw = localStorage.getItem("cf_cache_tiktok_profile_v1");
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  const [tiktokProfileCacheLoaded, setTiktokProfileCacheLoaded] = useState(false);
  const tiktokProfileCacheRef = useRef({});
  useEffect(() => {
    tiktokProfileCacheRef.current = tiktokProfileCache;
  }, [tiktokProfileCache]);
  const [syncingTiktokAccount, setSyncingTiktokAccount] = useState("");
  const [tiktokSyncError, setTiktokSyncError] = useState("");
  const autoTiktokSyncRanSlotRef = useRef("");
  const [tiktokAccounts, setTiktokAccounts] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("cf_tiktok_accounts") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [isTiktokDropdownOpen, setIsTiktokDropdownOpen] = useState(false);
  const [activeTiktokAccountId, setActiveTiktokAccountId] = useState(null);
  const [tiktokDrawerTab, setTiktokDrawerTab] = useState("monitoring"); // "monitoring" | "edit"
  const [viewsDraftMap, setViewsDraftMap] = useState({});
  const [savingViewsOrderId, setSavingViewsOrderId] = useState(null);
  const [editTtBrandName, setEditTtBrandName] = useState("");
  const [editTtAccountName, setEditTtAccountName] = useState("");
  const [editTtSelectedTypes, setEditTtSelectedTypes] = useState([]);
  const [removedTtTypes, setRemovedTtTypes] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("cf_removed_tiktok_content_types") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [editTtCustomType, setEditTtCustomType] = useState("");
  const [isSavingTtEdit, setIsSavingTtEdit] = useState(false);
  const [isDeletingTtAccount, setIsDeletingTtAccount] = useState(false);
  const [postingOrderDocId, setPostingOrderDocId] = useState(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [showRevisionInput, setShowRevisionInput] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  const [showEditorSubmitTab, setShowEditorSubmitTab] = useState(false);
  const [isReplacingEditorLink, setIsReplacingEditorLink] = useState(false);
  const [replacementEditorUrl, setReplacementEditorUrl] = useState("");
  const [isSavingReplacementLink, setIsSavingReplacementLink] = useState(false);
  const [editorVideoUrl, setEditorVideoUrl] = useState("");
  const [pendingDeleteOrder, setPendingDeleteOrder] = useState(null);
  const [scheduleModalState, setScheduleModalState] = useState({ isOpen: false, mode: "create", targetOrder: null, isSaving: false });
  const [accountSearchQuery, setAccountSearchQuery] = useState("");
  const [accountStatusFilter, setAccountStatusFilter] = useState("Semua");
  const [accountPlatformFilter, setAccountPlatformFilter] = useState("Semua");
  const [tiktokContentFilter, setTiktokContentFilter] = useState("Semua"); // "Semua" | "Siap Posting" | "Sudah Diposting" | "Proses"
  const [selectedEditorContentType, setSelectedEditorContentType] = useState("Semua");
  const [editorContentPopupType, setEditorContentPopupType] = useState(null);
  const [brandManagerContentTypes, setBrandManagerContentTypes] = useState([]);
  const [ttBrandLogo, setTtBrandLogo] = useState("");
  const [editTtBrandLogo, setEditTtBrandLogo] = useState("");
  const [isAddTiktokModalOpen, setIsAddTiktokModalOpen] = useState(false);
  const [publisherOrderTab, setPublisherOrderTab] = useState("ready");
  const [publisherAccountPopup, setPublisherAccountPopup] = useState(null);
  const [publisherSummaryPopup, setPublisherSummaryPopup] = useState(null);
  const [ttBrandName, setTtBrandName] = useState("");
  const [ttAccountName, setTtAccountName] = useState("");
  const [ttSelectedTypes, setTtSelectedTypes] = useState([]);

  const readImageFileAsDataUrl = (file) =>
    new Promise((resolve, reject) => {
      if (!file) return resolve("");
      if (!file.type || !file.type.startsWith("image/")) {
        return reject(new Error("File harus berupa gambar (PNG, JPG, WEBP, dll)."));
      }
      if (file.size > 900 * 1024) {
        return reject(new Error("Ukuran logo maksimal 900 KB agar penyimpanan tetap ringan."));
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Gagal membaca file logo."));
      reader.readAsDataURL(file);
    });

  const handleTtLogoFileChange = async (e, target = "add") => {
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      if (target === "edit") {
        setEditTtBrandLogo(dataUrl);
      } else {
        setTtBrandLogo(dataUrl);
      }
    } catch (err) {
      alert(err?.message || "Gagal memuat logo.");
    } finally {
      e.target.value = "";
    }
  };

  const clearRemovedTtType = (targetName) => {
    const key = String(targetName || "").trim().toLowerCase();
    if (!key) return;
    setRemovedTtTypes((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const next = list.filter((item) => String(item || "").trim().toLowerCase() !== key);
      try {
        localStorage.setItem("cf_removed_tiktok_content_types", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const toggleEditTtContentType = (typeName) => {
    const clean = String(typeName || "").trim();
    if (!clean || typeof setEditTtSelectedTypes !== "function") return;
    setEditTtSelectedTypes((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const exists = list.some((item) => String(item || "").trim().toLowerCase() === clean.toLowerCase());
      if (!exists) {
        clearRemovedTtType(clean);
      }
      const next = exists
        ? list.filter((item) => String(item || "").trim().toLowerCase() !== clean.toLowerCase())
        : [...list, clean];
      return typeof sanitizeContentTypes === "function" ? sanitizeContentTypes(next) : next;
    });
  };

  const handleAddEditTtCustomType = (eOrValue) => {
    if (eOrValue && typeof eOrValue.preventDefault === "function") {
      eOrValue.preventDefault();
    }
    const rawInput =
      typeof eOrValue === "string"
        ? eOrValue
        : (typeof editTtCustomType !== "undefined" ? editTtCustomType : "");
    const cleanedCandidate =
      typeof sanitizeContentTypes === "function"
        ? sanitizeContentTypes([rawInput])[0] || String(rawInput || "").trim()
        : String(rawInput || "").trim();
    if (!cleanedCandidate) return;

    clearRemovedTtType(cleanedCandidate);

    if (typeof setEditTtSelectedTypes === "function") {
      setEditTtSelectedTypes((prev) => {
        const current = Array.isArray(prev) ? prev : [];
        const exists = current.some(
          (item) => String(item || "").trim().toLowerCase() === cleanedCandidate.toLowerCase()
        );
        return exists ? current : [...current, cleanedCandidate];
      });
    }
    if (typeof setEditTtCustomType === "function") {
      setEditTtCustomType("");
    }
  };

    const toggleTtContentType = (typeName) => {
    setTtSelectedTypes((prev) =>
      prev.includes(typeName) ? prev.filter((item) => item !== typeName) : [...prev, typeName]
    );
  };

  const handleSaveTiktokAccount = async (e) => {
    e.preventDefault();
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    if (!canCreateTiktokAccount(currentUser?.role)) return;
    const cleanBrand = ttBrandName.trim();
    let cleanAccount = ttAccountName.trim();
    if (!cleanBrand || !cleanAccount || (Array.isArray(ttSelectedTypes) ? ttSelectedTypes.length : 0) === 0) return;
    if (!cleanAccount.startsWith("@")) cleanAccount = "@" + cleanAccount;

    const cleanTypes = Array.isArray(ttSelectedTypes) ? ttSelectedTypes : [];
    const existingAccount = (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).find(
      (item) => String(item?.accountName || "").toLowerCase() === cleanAccount.toLowerCase()
    );

    setIsSavingTtEdit(true);
    const createdAtMs = existingAccount?.createdAtMs || Date.now();
    const existingDocId = String(existingAccount?.docId || "").trim();
    const existingId = String(existingAccount?.id || "").trim();
    const hasFirestoreId = Boolean(existingDocId || (existingId && !existingId.startsWith("tt_")));
    const firestoreDocId = existingDocId || (hasFirestoreId ? existingId : "");

    const cleanLogo = (ttBrandLogo || "").trim();
    const actorUid = String(currentUser?.uid || currentUser?.userId || currentUser?.id || "").trim();
    const actorName = String(currentUser?.name || currentUser?.fullName || currentUser?.email || "").trim();

    const payload = {
      brandName: cleanBrand,
      accountName: cleanAccount,
      logoUrl: cleanLogo,
      brandLogo: cleanLogo,
      contentTypes: sanitizeContentTypes(cleanTypes),
      createdAtMs,
      updatedAtMs: Date.now(),
      ...(existingAccount ? {} : { createdByUid: actorUid, createdByName: actorName }),
    };

    try {
      let resolvedId = firestoreDocId || ("tt_" + Date.now());
      let resolvedDocId = firestoreDocId || "";

      if (db && typeof addDoc === "function" && typeof setDoc === "function" && typeof doc === "function" && typeof collection === "function") {
        if (firestoreDocId) {
          await setDoc(doc(db, "tiktokAccounts", firestoreDocId), { id: firestoreDocId, ...payload }, { merge: true });
          resolvedId = firestoreDocId;
          resolvedDocId = firestoreDocId;
        } else {
          const docRef = await addDoc(collection(db, "tiktokAccounts"), payload);
          resolvedId = docRef.id;
          resolvedDocId = docRef.id;
          await setDoc(docRef, { id: docRef.id }, { merge: true });
        }
      }

      const nextItem = {
        ...(existingAccount || {}),
        id: resolvedId,
        docId: resolvedDocId || existingAccount?.docId,
        ...payload,
      };

      setTiktokAccounts((prev) => {
        const safe = Array.isArray(prev) ? prev : [];
        const normHandle = cleanAccount.toLowerCase();
        const withoutDupes = safe.filter((item) => {
          if (!item) return false;
          const itemDocId = String(item.docId || "").trim();
          const itemId = String(item.id || "").trim();
          const itemHandle = String(item.accountName || "").trim().toLowerCase();
          const sameDoc = (resolvedDocId && itemDocId === resolvedDocId) || (existingDocId && itemDocId === existingDocId);
          const sameId = (resolvedId && itemId === resolvedId) || (existingId && itemId === existingId);
          const sameHandle = normHandle && itemHandle === normHandle;
          return !(sameDoc || sameId || sameHandle);
        });
        const updated = [nextItem, ...withoutDupes];
        try {
          localStorage.setItem("cf_tiktok_accounts", JSON.stringify(updated));
        } catch {}
        return updated;
      });

      if (typeof setIsAddTiktokModalOpen === "function") setIsAddTiktokModalOpen(false);
      if (typeof setTtBrandName === "function") setTtBrandName("");
      if (typeof setTtAccountName === "function") setTtAccountName("");
      if (typeof setTtSelectedTypes === "function") setTtSelectedTypes([]);
      if (typeof setTtBrandLogo === "function") setTtBrandLogo("");
      if (typeof setTiktokDrawerTab === "function") setTiktokDrawerTab("monitoring");
    } catch (err) {
      console.error("Gagal menyimpan akun TikTok ke Firestore:", err);
    } finally {
      setIsSavingTtEdit(false);
    }
  };

  const handleDeleteTiktokAccount = async () => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    if (!activeTiktokAccount) return;
    const confirmed = window.confirm(
      "Hapus akun TikTok " + (activeTiktokAccount.accountName || activeTiktokAccount.brandName) + "? Riwayat order yang sudah ada tetap aman."
    );
    if (!confirmed) return;

    setIsDeletingTtAccount(true);
    const targetId = activeTiktokAccount.id;
    try {
      const hasFirestoreId = Boolean(targetId && !String(targetId).startsWith("tt_"));
      if (hasFirestoreId) {
        await deleteDoc(doc(db, "tiktokAccounts", targetId));
      }
      setTiktokAccounts((prev) => {
        const safe = Array.isArray(prev) ? prev : [];
        const remaining = safe.filter((item) => item.id !== targetId);
        try {
          localStorage.setItem("cf_tiktok_accounts", JSON.stringify(remaining));
        } catch {}
        return remaining;
      });
      setActiveTiktokAccountId(null);
    } catch (err) {
      console.error("Gagal menghapus akun TikTok:", err);
    } finally {
      setIsDeletingTtAccount(false);
    }
  };

  const handleMarkOrderAsPosted = async (order) => {
    if (!order || !order.docId) return;
    if (!canMarkPosted(currentUser?.role)) return;
    setPostingOrderDocId(order.docId);
    try {
      const postedNowMs = Date.now();
      const publisherUid = String(
        currentUser?.uid || currentUser?.userId || currentUser?.id || currentUser?.docId || ""
      ).trim();
      const publisherEmail = String(currentUser?.email || "").trim().toLowerCase();
      const matchedTeamMember = Array.isArray(typeof teamUsers !== "undefined" ? teamUsers : null)
        ? teamUsers.find((m) => {
            const mIds = [m?.uid, m?.userId, m?.id, m?.docId]
              .map((v) => String(v || "").trim())
              .filter(Boolean);
            const mEmail = String(m?.email || "").trim().toLowerCase();
            return (publisherUid && mIds.includes(publisherUid)) || (publisherEmail && mEmail === publisherEmail);
          })
        : null;
      const emailPrefix = publisherEmail && publisherEmail.includes("@")
        ? publisherEmail.split("@")[0]
        : "";
      const publisherLabel =
        String(
          currentUser?.name ||
            currentUser?.displayName ||
            currentUser?.fullName ||
            matchedTeamMember?.name ||
            matchedTeamMember?.displayName ||
            matchedTeamMember?.fullName ||
            emailPrefix ||
            ""
        ).trim() || "Publisher";

      const postedPatch = {
        status: ORDER_STATUSES.POSTED,
        isPosted: true,
        postedAtMs: postedNowMs,
        postedAtIso: new Date(postedNowMs).toISOString(),
        postedAt: serverTimestamp(),
        postedBy: publisherLabel,
        postedByName: publisherLabel,
        postedByUid: publisherUid,
        postedByEmail: publisherEmail,
      };

      await updateDoc(doc(db, "orders", order.docId), postedPatch);
      if (typeof setOrders === "function") {
        setOrders((prev) =>
          (Array.isArray(prev) ? prev : []).map((item) => {
            const match =
              (order.docId && item.docId === order.docId) ||
              (order.id && item.id === order.id);
            return match ? { ...item, ...postedPatch } : item;
          })
        );
      }
      if (typeof setSelectedOrder === "function") {
        setSelectedOrder((prev) =>
          prev && ((order.docId && prev.docId === order.docId) || (order.id && prev.id === order.id))
            ? { ...prev, ...postedPatch }
            : prev
        );
      }
      await dispatchWorkflowWaNotifications({
        eventType: "posted_completed",
        order: { ...order, status: ORDER_STATUSES.POSTED, isPosted: true },
        teamMembers: waRoutingMembersRef.current.length ? waRoutingMembersRef.current : (typeof teamUsers !== "undefined" ? teamUsers : []),
        actor: typeof currentUser !== "undefined" ? currentUser : {},
        videoUrl: order.videoUrl || order.resultUrl || "",
        postUrl: order.postUrl || order.publishedUrl || "",
        sendFn: async ({ phone, message }) => {
          const cleanPhone = String(phone || "").replace(/[^0-9]/g, "");
          if (!cleanPhone) return;
          const res = await fetch("/api/send-wa", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ phone: cleanPhone, message }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok || payload?.ok === false) {
            throw new Error(payload?.error || `HTTP ${res.status}`);
          }
        },
      });
      const postedRecipients = Array.from(
        new Set(
          [
            order.assignedEditor || order.editorName || "",
            order.creatorName || order.requestedBy || order.requestedByEmail || "",
          ]
            .map((v) => String(v || "").trim())
            .filter(Boolean)
        )
      );
      const finalPostedRecipients =
        postedRecipients.length > 0
          ? postedRecipients
          : [order.accountName || order.brand || currentUser?.name || "Tim"];

      for (const postedTarget of finalPostedRecipients) {
      }
    } catch (err) {
      console.error("Gagal menandai konten sebagai sudah diposting:", err);
    } finally {
      setPostingOrderDocId(null);
    }
  };


  const applyReadyToPostWithSchedule = async (targetOrd, scheduleData = {}) => {
    if (!targetOrd || !targetOrd.docId) return;
    if (!canCurateOrder(currentUser?.role)) return;
    const nextStatus = ORDER_STATUSES.READY_TO_POST;
    const scheduledDate = String(scheduleData.scheduledDate || "").trim();
    const scheduledTime = String(scheduleData.scheduledTime || "").trim();
    const scheduledCaption = String(scheduleData.scheduledCaption || "").trim();
    const scheduledAt = scheduledDate
      ? new Date(`${scheduledDate}T${scheduledTime || "10:00"}:00`).toISOString()
      : "";

    const patchFields = {
      status: nextStatus,
      curatedAt: typeof serverTimestamp === "function" ? serverTimestamp() : new Date().toISOString(),
      scheduledDate,
      scheduledTime,
      scheduledCaption,
      scheduledAt,
    };

    await updateDoc(doc(db, "orders", targetOrd.docId), patchFields);

    if (typeof setOrders === "function") {
      setOrders((prev) =>
        (Array.isArray(prev) ? prev : []).map((item) => {
          const match =
            (targetOrd.docId && item.docId === targetOrd.docId) ||
            (targetOrd.id && item.id === targetOrd.id);
          return match ? { ...item, ...patchFields } : item;
        })
      );
    }
    if (typeof setSelectedOrder === "function") {
      setSelectedOrder((prev) =>
        prev && ((targetOrd.docId && prev.docId === targetOrd.docId) || (targetOrd.id && prev.id === targetOrd.id))
          ? { ...prev, ...patchFields }
          : prev
      );
    }

    const mergedReadyOrder = { ...targetOrd, ...patchFields };
    await dispatchWorkflowWaNotifications({
      eventType: "ready_to_post",
      order: mergedReadyOrder,
      teamMembers: waRoutingMembersRef.current.length ? waRoutingMembersRef.current : (typeof teamUsers !== "undefined" ? teamUsers : []),
      actor: typeof currentUser !== "undefined" ? currentUser : {},
      videoUrl:
        mergedReadyOrder.videoUrl ||
        mergedReadyOrder.previewUrl ||
        mergedReadyOrder.resultUrl ||
        "",
      note: scheduledCaption || mergedReadyOrder.briefNote || mergedReadyOrder.brief || "",
      sendFn: sendWorkflowWaViaApi,
    });
  };

  const handleSaveScheduleUpdate = async ({ scheduledDate, scheduledTime, scheduledCaption }) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    if (!(Boolean(isBrandManager || (typeof canCurateOrder === "function" && canCurateOrder(currentUser?.role))))) return;
    const targetOrd = scheduleModalState.targetOrder || selectedOrder;
    if (!targetOrd || !targetOrd.docId) return;
    setScheduleModalState((prev) => ({ ...prev, isSaving: true }));
    try {
      const scheduledAt = scheduledDate
        ? new Date(`${scheduledDate}T${scheduledTime || "10:00"}:00`).toISOString()
        : "";
      const patchFields = {
        scheduledDate,
        scheduledTime,
        scheduledCaption,
        scheduledAt,
      };
      await updateDoc(doc(db, "orders", targetOrd.docId), patchFields);
      if (typeof setOrders === "function") {
        setOrders((prev) =>
          (Array.isArray(prev) ? prev : []).map((item) => {
            const match =
              (targetOrd.docId && item.docId === targetOrd.docId) ||
              (targetOrd.id && item.id === targetOrd.id);
            return match ? { ...item, ...patchFields } : item;
          })
        );
      }
      if (typeof setSelectedOrder === "function") {
        setSelectedOrder((prev) =>
          prev && ((targetOrd.docId && prev.docId === targetOrd.docId) || (targetOrd.id && prev.id === targetOrd.id))
            ? { ...prev, ...patchFields }
            : prev
        );
      }
      setScheduleModalState({ isOpen: false, mode: "create", targetOrder: null, isSaving: false });
    } catch (err) {
      console.error("Gagal menyimpan jadwal posting:", err);
      alert(err?.message || "Gagal menyimpan jadwal posting.");
      setScheduleModalState((prev) => ({ ...prev, isSaving: false }));
    }
  };

  const handleApproveComplete = () => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    if (!selectedOrder || !selectedOrder.docId) return;
    if (!canCurateOrder(currentUser?.role)) return;
    setScheduleModalState({
      isOpen: true,
      mode: "create",
      targetOrder: selectedOrder,
      isSaving: false,
    });
  };

  const handleSaveMyWhatsApp = async (e) => {
    e.preventDefault();
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    if (!currentUser) return;
    const cleanPhone = normalizeWhatsApp(editWaNumber);
    if (!cleanPhone || (cleanPhone?.length ?? 0) < 10) return;
    await updateDoc(doc(db, "teamUsers", currentUser.id), { whatsapp: cleanPhone });
    setCurrentUser((prev) => ({ ...prev, whatsapp: cleanPhone }));
  };

  const handleMarkAllWaAsRead = () => {
    setReadWaLogIds(() => {
      const allIds = (Array.isArray(waLogs) ? waLogs : []).map((l) => l.id).filter(Boolean);
      saveAccountWaStorage("cf_read_wa_logs", currentUser, allIds);
      return allIds;
    });
  };



    const appendWaLogEntry = async ({ event, recipientObj, memberPool, resolvedTargetName, resolvedTargetEmail, resolvedTargetUid, resolvedPhone, message, nowTime } = {}) => {
    const recipientBucketKey = resolveWaCanonicalAccountKey(recipientObj, memberPool);
    const actorUid = String(currentUser?.uid || currentUser?.userId || currentUser?.id || currentUser?.docId || "").trim();
    const actorEmail = String(currentUser?.email || "").trim().toLowerCase();

    const entry = {
      id: "wa_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      event: event || "Notifikasi Order",
      targetName: resolvedTargetName,
      targetEmail: resolvedTargetEmail,
      targetUid: resolvedTargetUid,
      recipientBucketKey,
      ownerUid: actorUid,
      ownerEmail: actorEmail,
      phone: resolvedPhone || "-",
      message: message || "",
      time: nowTime,
      createdAtMs: Date.now(),
    };

    const isValidTargetPhone = /^62[1-9][0-9]{7,12}$/.test(String(resolvedPhone || ""));

    const targetStorageKey = `cf_wa_logs_${recipientBucketKey}`;
    try {
      const existingRaw = localStorage.getItem(targetStorageKey);
      const existingList = existingRaw ? JSON.parse(existingRaw) : [];
      const safeList = Array.isArray(existingList) ? existingList : [];
      const nextTargetList = [entry, ...safeList].slice(0, 100);
      localStorage.setItem(targetStorageKey, JSON.stringify(nextTargetList));
    } catch {}

    if (currentUser && belongsToWaAccount(entry, currentUser)) {
      setWaLogs((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const next = [entry, ...list].filter((item) => belongsToWaAccount(item, currentUser));
        saveAccountWaStorage("cf_wa_logs", currentUser, next);
        return next;
      });
    }

    try {
      if (typeof addDoc === "function" && typeof collection === "function" && typeof db !== "undefined" && db) {
        if (import.meta.env.DEV) console.info("[CF_WA_WRITE] mengirim ke Firestore waLogs:", entry.event, entry.targetName);
        await addDoc(collection(db, "waLogs"), {
          ...entry,
          createdAt: typeof serverTimestamp === "function" ? serverTimestamp() : new Date().toISOString(),
        });
      }
        if (import.meta.env.DEV) console.info("[CF_WA_WRITE] sukses masuk waLogs:", entry.id, entry.event);
    } catch (err) {
      console.warn("Simpan log WA ke Firestore dilewati/gagal:", err?.message || err);
    }
    };


  const handleLogin = async (e) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    setAuthError("");
    const emailVal = String(loginEmail || "").trim();
    const passVal = String(loginPassword || "");
    if (!emailVal || !passVal) {
      setAuthError("Email dan kata sandi wajib diisi.");
      return;
    }
    setSubmittingAuth(true);
    try {
      await signInWithEmailAndPassword(auth, emailVal, passVal);
    } catch (err) {
      console.error("Login gagal:", err);
      setAuthError(err?.message || "Gagal masuk. Periksa kembali email dan kata sandi.");
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleSendPasswordReset = async (e) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    setResetError("");
    setResetMessage("");
    const emailVal = String(resetEmail || "").trim();
    if (!emailVal) {
      setResetError("Email wajib diisi.");
      return;
    }
    setSendingReset(true);
    try {
      await sendPasswordResetEmail(auth, emailVal);
      setResetMessage(`Tautan reset kata sandi telah dikirim ke ${emailVal}. Periksa kotak masuk atau folder spam.`);
    } catch (err) {
      console.error("Gagal mengirim email reset password:", err);
      setResetError(err?.message || "Gagal mengirim tautan reset kata sandi. Periksa kembali email kamu.");
    } finally {
      setSendingReset(false);
    }
  };

  const enterDevPreview = (role) => {
    if (!import.meta.env.DEV) return;
    const isAlreadyInPreview = Boolean(devPreviewRoleRef.current);
    devPreviewRoleRef.current = role;
    setDevPreviewRole(role);
    setCurrentUser(getDevPreviewUser(role));
    if (!isAlreadyInPreview && !devPreviewUseRealtime) {
      setTeamUsers(DEV_PREVIEW_TEAM_USERS);
      setTiktokAccounts(DEV_PREVIEW_TIKTOK_ACCOUNTS);
      setOrders(createDevPreviewOrders());
      setPreProductionScripts(createDevPreviewScripts());
      setTalentSubmissions(createDevPreviewTalentSubmissions());
    } else if (role === WORKFLOW_ROLES.TALENT && talentSubmissions.length === 0) {
      setTalentSubmissions(createDevPreviewTalentSubmissions());
    }
    if (role === WORKFLOW_ROLES.TALENT) {
      setActiveLeftNav("talent");
    } else if (activeLeftNav === "talent" && !canReviewTalentSubmission(role) && !isAuditorRole(role)) {
      setActiveLeftNav("dashboard");
    }
    setAuthLoading(false);
    setSelectedOrderId(null);
  };

  const exitDevPreview = () => {
    if (!import.meta.env.DEV) return;
    devPreviewRoleRef.current = null;
    setDevPreviewRole(null);
    setCurrentUser(null);
    setTeamUsers([]);
    setOrders([]);
    setPreProductionScripts([]);
    setTalentSubmissions([]);
    setSelectedOrderId(null);
  };

  useEffect(() => {
    setRawDownloadState({
      loading: false,
      downloading: false,
      message: "",
      error: "",
      folderName: "",
      files: [],
      currentFileName: "",
      fileIndex: 0,
      totalFiles: 0,
      loaded: 0,
      total: 0,
      percent: 0,
    });
    setIsReplacingEditorLink(false);
    setReplacementEditorUrl("");
  }, [selectedOrderId]);

  const handleDownloadSingleRawFile = async (file, existingFiles = null, index = 1, totalCount = 1) => {
    const fileName = file?.name || "raw-video.mp4";
    const fileUrl = file?.downloadUrl || file?.url || "";
    if (!fileUrl) return;
    setRawDownloadState((prev) => ({
      ...prev,
      loading: false,
      downloading: true,
      error: "",
      message: `Mengunduh: ${fileName}`,
      files: existingFiles ?? prev.files,
      currentFileName: fileName,
      fileIndex: index,
      totalFiles: totalCount,
      loaded: 0,
      total: 0,
      percent: 0,
    }));

    const result = await downloadFileWithProgress(fileUrl, fileName, ({ loaded, total, percent }) => {
      setRawDownloadState((prev) => ({
        ...prev,
        downloading: true,
        loaded,
        total,
        percent,
      }));
    });

    if (result?.mode === "native") {
      setRawDownloadState((prev) => ({
        ...prev,
        downloading: false,
        percent: 100,
        message: `Unduhan "${fileName}" dikirim ke pengelola unduhan perangkat.`,
      }));
      return;
    }

    if (result?.mode === "fallback") {
      setRawDownloadState((prev) => ({
        ...prev,
        downloading: false,
        percent: 100,
        message: `Unduhan "${fileName}" dimulai lewat browser.`,
      }));
      return;
    }

    setRawDownloadState((prev) => ({
      ...prev,
      downloading: false,
      percent: 100,
      message: `Selesai mengunduh: ${fileName}`,
    }));
  };

  const handleDownloadRawFootage = async (rawUrl, titleHint = "raw-video") => {
    const cleanUrl = extractFirstValidUrl(rawUrl);
    if (!cleanUrl) return;
    const safeBase =
      String(titleHint || "raw-video")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "raw-video";

    const folderId = extractGoogleDriveFolderId(cleanUrl);
    if (folderId) {
      setRawDownloadState({
        loading: true,
        downloading: false,
        message: "",
        error: "",
        folderName: "",
        files: [],
        currentFileName: "",
        fileIndex: 0,
        totalFiles: 0,
        loaded: 0,
        total: 0,
        percent: 0,
      });
      try {
        const res = await fetch(`/api/gdrive-folder?id=${encodeURIComponent(folderId)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || "Gagal membaca isi folder Google Drive.");
        }
        const files = Array.isArray(data.files) ? data.files : [];
        if (files.length === 0) {
          setRawDownloadState((prev) => ({
            ...prev,
            loading: false,
            downloading: false,
            message: "",
            error: "Folder kosong atau akses folder belum dibuka ('Siapa saja yang memiliki link').",
            folderName: data.folderName || "",
            files: [],
          }));
          return;
        }
        setRawDownloadState((prev) => ({
          ...prev,
          loading: false,
          downloading: true,
          folderName: data.folderName || "",
          files,
          totalFiles: files.length,
        }));
        for (let i = 0; i < files.length; i += 1) {
          const f = files[i];
          await handleDownloadSingleRawFile(
            { name: f.name || `${safeBase}-${i + 1}.mp4`, downloadUrl: f.downloadUrl },
            files,
            i + 1,
            files.length
          );
        }
        if (files.length > 1) {
          setRawDownloadState((prev) => ({
            ...prev,
            downloading: false,
            percent: 100,
            message: `Selesai memproses ${files.length} file dari folder "${data.folderName || "RAW"}".`,
          }));
        }
      } catch (err) {
        setRawDownloadState((prev) => ({
          ...prev,
          loading: false,
          downloading: false,
          message: "",
          error: err?.message || "Gagal mengambil daftar file folder. Gunakan tombol Buka Drive.",
          folderName: "",
          files: [],
        }));
      }
      return;
    }

    const fileId = extractGoogleDriveId(cleanUrl);
    if (fileId) {
      const directUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
      await handleDownloadSingleRawFile({ name: `${safeBase}.mp4`, downloadUrl: directUrl }, [], 1, 1);
      return;
    }

    await handleDownloadSingleRawFile({ name: `${safeBase}.mp4`, downloadUrl: cleanUrl }, [], 1, 1);
  };

  const updateScriptRecord = async (scriptObj, patch) => {
    const targetId = scriptObj?.docId || scriptObj?.id;
    if (!targetId) return;
    const nextPatch = { ...patch, updatedAtMs: Date.now() };
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      setPreProductionScripts((prev) =>
        (Array.isArray(prev) ? prev : []).map((s) =>
          (s.docId || s.id) === targetId ? { ...s, ...nextPatch } : s
        )
      );
      return;
    }
    if (typeof db !== "undefined" && typeof doc === "function" && typeof updateDoc === "function") {
      await updateDoc(doc(db, "preProductionScripts", String(targetId)), nextPatch);
    }
  };

  const handleSavePreProdScript = async ({ existingId, payload }) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    const nowMs = Date.now();
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      if (existingId) {
        setPreProductionScripts((prev) =>
          (Array.isArray(prev) ? prev : []).map((s) =>
            (s.docId || s.id) === existingId ? { ...s, ...payload, updatedAtMs: nowMs } : s
          )
        );
      } else {
        const newId = `SCR-DEV-${nowMs}`;
        setPreProductionScripts((prev) => [
          { docId: newId, id: newId, ...payload, takeStatusByBrand: {}, createdAtMs: nowMs, updatedAtMs: nowMs },
          ...(Array.isArray(prev) ? prev : []),
        ]);
      }
      return;
    }
    if (typeof db !== "undefined") {
      if (existingId) {
        await updateDoc(doc(db, "preProductionScripts", String(existingId)), {
          ...payload,
          updatedAtMs: nowMs,
        });
      } else {
        await addDoc(collection(db, "preProductionScripts"), {
          id: `SCR-${nowMs}`,
          ...payload,
          takeStatusByBrand: {},
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        });
      }
    }
  };

  const handleTogglePreProdTakeBrand = async (scriptObj, brand, nextVal, rawUrl = null) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    const brands = Array.isArray(scriptObj?.selectedBrands) ? scriptObj.selectedBrands : [];
    const nextTakeMap = { ...(scriptObj?.takeStatusByBrand || {}), [brand]: nextVal };
    const actorLabel = String(currentUser?.name || currentUser?.email || scriptObj?.authorName || "").trim();
    const nextTakeByBrand = { ...(scriptObj?.takeDoneByBrand || {}) };
    if (nextVal && actorLabel) {
      nextTakeByBrand[brand] = actorLabel;
    } else if (!nextVal) {
      delete nextTakeByBrand[brand];
    }
    const allDone = brands.length > 0 && brands.every((b) => Boolean(nextTakeMap[b]));
    const nextStatus = allDone
      ? SCRIPT_STATUSES.DONE_TAKE
      : scriptObj?.status === SCRIPT_STATUSES.DONE_TAKE
      ? SCRIPT_STATUSES.APPROVED_SHOOT
      : scriptObj?.status;

    // Update raw footage map ONLY if a non-empty string was explicitly provided
    // (never overwrite a saved link with undefined / empty string on checkbox toggle)
    const hasValidRawUrl = typeof rawUrl === "string" && rawUrl.trim() !== "" && rawUrl.trim() !== "undefined";
    const nextRawMap = hasValidRawUrl
      ? { ...(scriptObj?.rawFootageByBrand || {}), [brand]: rawUrl.trim() }
      : null;

    await updateScriptRecord(scriptObj, {
      takeStatusByBrand: nextTakeMap,
      takeDoneByBrand: nextTakeByBrand,
      ...(nextRawMap ? { rawFootageByBrand: nextRawMap, rawFootageUrl: rawUrl.trim() } : {}),
      ...(nextVal && actorLabel ? { takeDoneBy: actorLabel } : {}),
      ...(nextStatus ? { status: nextStatus } : {}),
    });
  };

  const handleUpdatePreProdRawFootage = async (scriptObj, brand, rawUrl) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    const cleanUrl = String(rawUrl || "").trim();
    const nextRawMap = {
      ...(scriptObj?.rawFootageByBrand || {}),
      [brand]: cleanUrl,
    };
    await updateScriptRecord(scriptObj, {
      rawFootageByBrand: nextRawMap,
      // Selalu update field flat agar form order punya referensi terbaru untuk brand ini
      rawFootageUrl: cleanUrl,
    });
  };

  const handleDeletePreProdScript = async (scriptObj) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    const targetId = scriptObj?.docId || scriptObj?.id;
    if (!targetId) return;
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      setPreProductionScripts((prev) =>
        (Array.isArray(prev) ? prev : []).filter((s) => (s.docId || s.id) !== targetId)
      );
      return;
    }
    if (typeof db !== "undefined" && typeof doc === "function" && typeof deleteDoc === "function") {
      await deleteDoc(doc(db, "preProductionScripts", String(targetId)));
    }
  };

  const handleSendScriptToOrder = async (scriptObj, brandNameOrNames) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    if (!scriptObj) return;

    const isBatch = Array.isArray(brandNameOrNames);
    const brandNames = isBatch ? brandNameOrNames : [brandNameOrNames];
    const firstBrand = brandNames[0] || "";

    const list = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];

    // Cari semua akun yang cocok untuk semua brand yang dikirim
    const selectedAccs = [];
    const perAccRaw = {};
    brandNames.forEach(bn => {
      const matched = list.find(
        (a) =>
          String(a?.brandName || "").trim().toLowerCase() === String(bn || "").trim().toLowerCase() ||
          String(a?.accountName || "").trim().toLowerCase().includes(String(bn || "").trim().toLowerCase())
      );
      const targetAccName = matched?.accountName || bn;
      if (targetAccName) {
        if (!selectedAccs.includes(targetAccName)) {
          selectedAccs.push(targetAccName);
        }
        const rawForBrand = String(scriptObj.rawFootageByBrand?.[bn] || "").trim();
        if (rawForBrand) {
          perAccRaw[targetAccName] = rawForBrand;
        }
      }
    });

    const firstAccName = selectedAccs[0] || "";
    const scriptText = String(scriptObj.scriptsByBrand?.[firstBrand] || "").trim();

    const rawCategory = String(scriptObj.category || "").trim();
    const categoryParts = rawCategory.split("•").map((s) => s.trim()).filter(Boolean);
    const derivedPillar = scriptObj.pillar || (categoryParts.length > 1 ? categoryParts[0] : "");
    const derivedContentType =
      scriptObj.contentType ||
      (categoryParts.length > 1 ? categoryParts.slice(1).join(" • ") : rawCategory);

    const metaLines = [
      derivedPillar ? `Pilar: ${derivedPillar}` : "",
      scriptObj.location ? `Lokasi: ${scriptObj.location}` : "",
      scriptObj.talentCount ? `Talent: ${scriptObj.talentCount} orang` : "",
      scriptObj.shootDate ? `Tanggal Take: ${scriptObj.shootDate}` : "",
    ]
      .filter(Boolean)
      .join(" | ");
    const combinedBrief = [metaLines, scriptText].filter(Boolean).join("\n\n");

    const scriptYbRaw = String(scriptObj?.yellowBasketType || "").trim().toLowerCase();
    const resolvedYellowBasket =
      scriptYbRaw === "dengan_keranjang" || scriptObj?.hasYellowBasket === true
        ? "dengan_keranjang"
        : "tanpa_keranjang";
    const resolvedStoryboard = String(scriptObj.storyboardUrl || "").trim();

    // Jika semua akun target sudah punya Link RAW Footage valid, langsung buat order tanpa membuka modal
    const allHaveValidRaw =
      selectedAccs.length > 0 &&
      selectedAccs.every((accName) => /^https?:\/\//i.test(String(perAccRaw[accName] || "").trim()));

    if (allHaveValidRaw) {
      const targetScriptId = scriptObj?.docId || scriptObj?.id || null;
      const nowMs = Date.now();
      const batchGroupId = selectedAccs.length > 1 ? `BATCH-${nowMs}` : "";
      const isDevPrev = Boolean(import.meta.env.DEV && currentUser?.isDevPreview);
      try {
        for (let i = 0; i < selectedAccs.length; i += 1) {
          const accName = selectedAccs[i];
          const bn = brandNames[i] || firstBrand;
          const accRawUrl = String(perAccRaw[accName] || "").trim();
          const accScriptText = String(scriptObj.scriptsByBrand?.[bn] || scriptText).trim();
          const accBrief = [metaLines, accScriptText].filter(Boolean).join("\n\n");
          const itemOrder = {
            id: `ORD-${nowMs}-${i + 1}`,
            batchId: "",
            batchGroupId,
            batchIndex: i + 1,
            batchTotal: selectedAccs.length,
            title: isBatch ? `${scriptObj.title} (${bn})` : `${scriptObj.title} (${firstBrand})`,
            baseTitle: scriptObj.title,
            brand: bn || accName,
            brandCategory: bn || accName,
            contentCategory: derivedContentType,
            accountName: accName,
            platform: "TikTok",
            contentType: derivedContentType,
            type: derivedContentType,
            pillar: derivedPillar,
            yellowBasketType: resolvedYellowBasket,
            hasYellowBasket: resolvedYellowBasket === "dengan_keranjang",
            brief: accBrief,
            rawFootageUrl: accRawUrl,
            storyboardUrl: resolvedStoryboard,
            referenceUrl: String(scriptObj.referenceUrl || "").trim(),
            deadline: "",
            priority: "Normal",
            assignedEditor: "",
            status: "Antrean",
            isPosted: false,
            requestedByUid: currentUser?.uid || currentUser?.id || "",
            requestedByEmail: String(currentUser?.email || "").trim().toLowerCase(),
            requestedBy: currentUser?.name || currentUser?.email || "Brand Manager",
            requestedByRole: currentUser?.role || WORKFLOW_ROLES.BRAND_MANAGER,
            createdAt: new Date().toISOString(),
          };
          if (isDevPrev) {
            itemOrder.docId = `dev-${itemOrder.id}`;
            setOrders((prev) => [itemOrder, ...(Array.isArray(prev) ? prev : [])]);
          } else if (typeof db !== "undefined" && typeof addDoc === "function" && typeof collection === "function") {
            const docRef = await addDoc(collection(db, "orders"), itemOrder);
            itemOrder.docId = docRef.id;
            await dispatchWorkflowWaNotifications({
              eventType: "order_created",
              order: itemOrder,
              teamMembers: waRoutingMembersRef.current.length ? waRoutingMembersRef.current : (typeof teamUsers !== "undefined" ? teamUsers : []),
              actor: typeof currentUser !== "undefined" ? currentUser : {},
              note: accBrief,
              sendFn: sendWorkflowWaViaApi,
            });
          }
        }
        if (targetScriptId) {
          if (isDevPrev) {
            setPreProductionScripts((prev) =>
              (Array.isArray(prev) ? prev : []).map((s) =>
                String(s.docId || s.id) === String(targetScriptId)
                  ? { ...s, isOrdered: true, orderedAtMs: nowMs, updatedAtMs: nowMs }
                  : s
              )
            );
          } else if (typeof db !== "undefined" && typeof doc === "function" && typeof updateDoc === "function") {
            await updateDoc(doc(db, "preProductionScripts", String(targetScriptId)), {
              isOrdered: true,
              orderedAtMs: nowMs,
              updatedAtMs: nowMs,
            });
          }
        }
        triggerSuccessToast(`Berhasil mengirim ${selectedAccs.length} order ke antrean Editor!`);
        return;
      } catch (err) {
        console.error("[CF_DIRECT_ORDER_ERR]", err);
        alert(err?.message || "Gagal mengirim order otomatis.");
        return;
      }
    }

    setNewTitle(`${scriptObj.title}${isBatch ? "" : ` (${firstBrand})`}`);
    setNewBrand(firstAccName);
    setSelectedOrderAccounts(selectedAccs);

    if (derivedPillar) setNewPillar(derivedPillar);
    if (derivedContentType) setNewContentType(derivedContentType);
    setNewBrief(combinedBrief);
    setNewReferenceUrl(scriptObj.referenceUrl || "");

    // Prioritaskan link spesifik brand (atau brand pertama jika batch)
    const brandRawUrl = (
      String(scriptObj.rawFootageByBrand?.[firstBrand] || "").trim() ||
      String(scriptObj.rawFootageUrl || "").trim()
    );
    setNewRawFootageUrl(brandRawUrl);
    setNewRawFootageByAccount(perAccRaw);
    setNewStoryboardUrl(resolvedStoryboard);
    setNewYellowBasket(resolvedYellowBasket);
    setIsNewOrderOpen(true);

    // Simpan ID script yang sedang dikirim — baru ditandai isOrdered: true SETELAH order benar-benar disubmit
    const targetId = scriptObj?.docId || scriptObj?.id || null;
    pendingOrderedScriptIdRef.current = targetId ? String(targetId) : null;
  };

  const handleSaveOrderMetrics = async (orderObj, metricsPayload) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    const targetId = orderObj?.docId || orderObj?.id;
    if (!targetId) return;
    const patch = {
      viewsCount: Number(metricsPayload?.viewsCount) || 0,
      likesCount: Number(metricsPayload?.likesCount) || 0,
      commentsCount: Number(metricsPayload?.commentsCount) || 0,
      sharesCount: Number(metricsPayload?.sharesCount) || 0,
      avgWatchTimeSec: Number(metricsPayload?.avgWatchTimeSec) || 0,
      completionRatePct: Number(metricsPayload?.completionRatePct) || 0,
      metricsUpdatedAtMs: Date.now(),
      metricsUpdatedBy: currentUser?.name || currentUser?.email || "Tim",
    };
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      setOrders((prev) =>
        (Array.isArray(prev) ? prev : []).map((o) =>
          (o.docId || o.id) === targetId ? { ...o, ...patch } : o
        )
      );
      return;
    }
    if (typeof db !== "undefined" && typeof doc === "function" && typeof updateDoc === "function") {
      await updateDoc(doc(db, "orders", String(targetId)), patch);
    }
  };

  const handleRegister = async (e) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    setAuthError("");

    const nameVal = String(regName || "").trim();
    const emailVal = String(regEmail || "").trim();
    const passVal = String(regPassword || "");
    const whatsappVal = String(regWhatsapp || "").trim();
    const roleVal = String(regRole || WORKFLOW_ROLES.EDITOR).trim() || WORKFLOW_ROLES.EDITOR;

    if (!nameVal || !emailVal || !passVal) {
      setAuthError("Nama lengkap, email, dan kata sandi wajib diisi.");
      return;
    }

    if (passVal.length < 6) {
      setAuthError("Kata sandi minimal 6 karakter.");
      return;
    }

    setSubmittingAuth(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, emailVal, passVal);
      const uid = cred?.user?.uid || "";

      const newProfile = {
        uid,
        name: nameVal,
        email: emailVal,
        role: normalizeWorkflowRole(roleVal, WORKFLOW_ROLES.BRAND_MANAGER),
        whatsapp: whatsappVal,
      };

      if (uid && typeof setDoc === "function" && typeof doc === "function" && typeof db !== "undefined" && db) {
        await setDoc(
          doc(db, "teamUsers", uid),
          {
            ...newProfile,
            createdAt: typeof serverTimestamp === "function" ? serverTimestamp() : new Date().toISOString(),
            updatedAt: typeof serverTimestamp === "function" ? serverTimestamp() : new Date().toISOString(),
          },
          { merge: true }
        );
      }

      setCurrentUser((prev) => ({
        ...(prev?.uid === uid ? prev : {}),
        id: uid,
        ...newProfile,
      }));
      setRegName("");
      setRegEmail("");
      setRegPassword("");
      setRegWhatsapp("");
      setAuthMode("login");
    } catch (err) {
      console.error("Pendaftaran akun tim gagal:", err);
      setAuthError(err?.message || "Gagal mendaftarkan akun tim. Coba periksa kembali data Anda.");
    } finally {
      setSubmittingAuth(false);
    }
  };

    const openTiktokAccountManager = (accountOrId = null, tab = "monitoring") => {
    const accountsList = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
    const targetAccount =
      typeof accountOrId === "string"
        ? accountsList.find(
            (acc) => String(acc?.id || "") === accountOrId || String(acc?.docId || "") === accountOrId
          ) || null
        : accountOrId;

    const resolvedId =
      typeof accountOrId === "string"
        ? accountOrId
        : targetAccount?.id || targetAccount?.docId || null;

    if (typeof setActiveTiktokAccountId === "function") {
      setActiveTiktokAccountId(resolvedId);
    }
    if (typeof setTiktokDrawerTab === "function") {
      setTiktokDrawerTab(tab === "edit" ? "edit" : "monitoring");
    }
    if (!resolvedId && canCreateTiktokAccount(currentUser?.role) && typeof setIsAddTiktokModalOpen === "function") {
      setIsAddTiktokModalOpen(true);
      return;
    }

    if (targetAccount) {
      const brandVal = targetAccount.brandName || targetAccount.brand || "";
      const accNameVal =
        targetAccount.accountName || targetAccount.tiktokAccountName || targetAccount.handle || "";
      const rawTypes = Array.isArray(targetAccount.contentTypes)
        ? targetAccount.contentTypes
        : Array.isArray(targetAccount.selectedTypes)
        ? targetAccount.selectedTypes
        : [];
      const cleanTypes =
        typeof sanitizeContentTypes === "function"
          ? sanitizeContentTypes(rawTypes)
          : rawTypes.filter(Boolean);

      if (typeof setEditTtBrandName === "function") setEditTtBrandName(String(brandVal));
      if (typeof setEditTtAccountName === "function") setEditTtAccountName(String(accNameVal));
      
      setEditTtSelectedTypes(cleanTypes);
      const logoVal = targetAccount.logoUrl || targetAccount.brandLogo || "";
      if (typeof setEditTtBrandLogo === "function") setEditTtBrandLogo(String(logoVal));
      if (typeof setEditTtCustomType === "function") setEditTtCustomType("");
    }
  };

    const handleUpdateTiktokAccountDetail = async (eOrPayload, maybeUpdates = null) => {
    if (eOrPayload && typeof eOrPayload.preventDefault === "function") {
      eOrPayload.preventDefault();
    }
    const targetAccount =
      eOrPayload && typeof eOrPayload === "object" && !eOrPayload.preventDefault
        ? eOrPayload
        : (typeof activeTiktokAccount !== "undefined" ? activeTiktokAccount : null);
    const resolvedDocId = targetAccount?.docId || targetAccount?.id;
    if (!resolvedDocId) return;

    const cleanBrand =
      typeof editTtBrandName !== "undefined"
        ? String(editTtBrandName || "").trim()
        : String(targetAccount?.brandName || targetAccount?.brand || "").trim();
    const cleanAccount =
      typeof editTtAccountName !== "undefined"
        ? String(editTtAccountName || "").trim()
        : String(targetAccount?.accountName || targetAccount?.tiktokAccountName || targetAccount?.handle || "").trim();
    const rawTypes = Array.isArray(editTtSelectedTypes)
      ? editTtSelectedTypes
      : Array.isArray(targetAccount?.contentTypes)
      ? targetAccount.contentTypes
      : [];
    const removedSetSave = new Set(
      (Array.isArray(removedTtTypes) ? removedTtTypes : []).map((x) => String(x || "").trim().toLowerCase())
    );
    const filteredRawTypes = (Array.isArray(rawTypes) ? rawTypes : []).filter(
      (t) => !removedSetSave.has(String(t || "").trim().toLowerCase())
    );
    const cleanTypes =
      typeof sanitizeContentTypes === "function" ? sanitizeContentTypes(filteredRawTypes) : filteredRawTypes;
    const cleanLogo =
      typeof editTtBrandLogo !== "undefined"
        ? String(editTtBrandLogo || "").trim()
        : String(targetAccount?.logoUrl || targetAccount?.brandLogo || "").trim();

    const updates =
      maybeUpdates && typeof maybeUpdates === "object"
        ? maybeUpdates
        : {
            brandName: cleanBrand,
            accountName: cleanAccount,
            contentTypes: cleanTypes,
            selectedTypes: cleanTypes,
            logoUrl: cleanLogo,
            brandLogo: cleanLogo,
            ...(typeof editTiktokHandle !== "undefined" ? { handle: String(editTiktokHandle || "").trim() } : {}),
            ...(typeof editTiktokPic !== "undefined" ? { picName: String(editTiktokPic || "").trim() } : {}),
            ...(typeof editTiktokNotes !== "undefined" ? { notes: String(editTiktokNotes || "").trim() } : {}),
            updatedAt: new Date().toISOString(),
          };

    try {
      const ref = doc(db, "tiktokAccounts", resolvedDocId);
      try {
        await updateDoc(ref, updates);
      } catch (updateErr) {
        if (
          String(updateErr?.code || "").includes("not-found") ||
          String(updateErr?.message || "").includes("No document to update")
        ) {
          await setDoc(ref, { id: targetAccount?.id || resolvedDocId, ...updates }, { merge: true });
        } else {
          throw updateErr;
        }
      }

      if (typeof setTiktokAccounts === "function") {
        setTiktokAccounts((prev) => {
          const safePrev = Array.isArray(prev) ? prev : [];
          const mapped = safePrev.map((acc) => {
            const accId = acc?.docId || acc?.id;
            if (accId !== resolvedDocId) return acc;
            return {
              ...acc,
              ...updates,
              logoUrl: updates.logoUrl !== undefined ? updates.logoUrl : acc.logoUrl,
              brandLogo: updates.brandLogo !== undefined ? updates.brandLogo : acc.brandLogo,
            };
          });
          try {
            localStorage.setItem("cf_tiktok_accounts", JSON.stringify(mapped));
          } catch {}
          return mapped;
        });
      }

      // Tutup popup Edit Akun setelah berhasil disimpan agar langsung kembali ke dasbor
      if (typeof setActiveTiktokAccountId === "function") {
        setActiveTiktokAccountId(null);
      }
      if (typeof setTiktokDrawerTab === "function") {
        setTiktokDrawerTab("monitoring");
      }
    } catch (err) {
      console.error("Gagal memperbarui detail akun TikTok:", err);
      alert(err?.message || "Gagal menyimpan perubahan akun TikTok.");
    }
  };

  const isOrderMatchedToTiktokAccount = (order, account) => {
    if (!order || !account) return false;

    const norm = (v) =>
      String(v || "")
        .trim()
        .toLowerCase()
        .replace(/^@+/, "");

    const accIds = [account.id, account.docId]
      .filter(Boolean)
      .map((v) => String(v).trim().toLowerCase());
    const orderAccId = String(order.tiktokAccountId || order.accountId || "")
      .trim()
      .toLowerCase();
    if (orderAccId && accIds.includes(orderAccId)) return true;

    const accKeys = new Set(
      [account.accountName, account.tiktokAccountName, account.brandName]
        .map(norm)
        .filter(Boolean)
    );
    const orderKeys = [order.accountName, order.tiktokAccountName, order.brand]
      .map(norm)
      .filter(Boolean);

    if (accKeys.size === 0 || orderKeys.length === 0) return false;
    if (orderKeys.some((k) => accKeys.has(k))) return true;

    const compact = (v) =>
      norm(v)
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

    const accCompactList = Array.from(accKeys).map(compact).filter(Boolean);
    const orderCompactList = orderKeys.map(compact).filter(Boolean);

    return orderCompactList.some((ok) =>
      accCompactList.some(
        (ak) =>
          (ok.length >= 3 && ak.includes(ok)) ||
          (ak.length >= 3 && ok.includes(ak))
      )
    );
  };

  const editors = useMemo(() => {
    const list = Array.isArray(teamUsers) ? teamUsers : [];
    return list.filter((u) => {
      const r = String(u?.role || "").toLowerCase();
      return r.includes("editor");
    });
  }, [teamUsers]);

    const activeTiktokAccount = useMemo(() => {
    if (!activeTiktokAccountId || !Array.isArray(tiktokAccounts)) return null;
    return tiktokAccounts.find((acc) => acc.id === activeTiktokAccountId) || null;
  }, [tiktokAccounts, activeTiktokAccountId]);

    const availableContentTypes = useMemo(() => {
    const raw =
      (typeof activeTiktokAccount !== "undefined" && Array.isArray(activeTiktokAccount?.contentTypes) && activeTiktokAccount.contentTypes.length > 0
        ? activeTiktokAccount.contentTypes
        : null) ||
      (typeof editTtSelectedTypes !== "undefined" && Array.isArray(editTtSelectedTypes) && editTtSelectedTypes.length > 0
        ? editTtSelectedTypes
        : null) ||
      (Array.isArray(tiktokAccounts) ? tiktokAccounts.flatMap((a) => a?.contentTypes || []) : []);
    const cleaned = typeof sanitizeContentTypes === "function" ? sanitizeContentTypes(raw) : raw;
    const unique = Array.from(new Set((Array.isArray(cleaned) ? cleaned : []).filter(Boolean)));
    return unique.length > 0 ? unique : (Array.isArray(TIKTOK_CONTENT_TYPES) ? TIKTOK_CONTENT_TYPES : []);
  }, [activeTiktokAccount, editTtSelectedTypes, tiktokAccounts]);

    const mainFilteredOrders = useMemo(() => {
    const list = Array.isArray(orders) ? orders : [];
    const q = String(typeof searchQuery !== "undefined" ? searchQuery : "").trim().toLowerCase();
    const stFilter = typeof statusFilter !== "undefined" ? statusFilter : "Semua";
    const pfFilter = typeof platformFilter !== "undefined" ? platformFilter : "Semua";

    const roleStr = String(
      (typeof currentUser !== "undefined" && currentUser?.role) ||
        (typeof activeRole !== "undefined" ? activeRole : "") ||
        ""
    )
      .trim()
      .toLowerCase();
    const bmRole =
      roleStr.includes("brand manager") ||
      roleStr.includes("brand management") ||
      roleStr === "manager" ||
      roleStr === "admin" ||
      roleStr === "owner";
    const edRole = roleStr.includes("editor");
    const smmRole = roleStr.includes("sosial media") || roleStr.includes("social media") || roleStr === "smm" || roleStr === "sosmed";
    const pubRole = roleStr.includes("publisher") || roleStr === "pub" || roleStr === "penerbit";

    return list.filter((order) => {
      if (!order) return false;
      const st = String(order.status || "").trim();
      const isAlreadyPosted =
        Boolean(order.isPosted) ||
        Boolean(order.postedAt) ||
        st.toLowerCase() === "sudah diposting" ||
        st.toLowerCase() === "sudah diupload" ||
        st.toLowerCase() === "sudah di-upload";

      if (bmRole) {
        const isSuperView = roleStr === "admin" || roleStr === "owner";
        if (!isSuperView) {
          const myUid = String(currentUser?.uid || currentUser?.id || "").trim().toLowerCase();
          const myEmail = String(currentUser?.email || "").trim().toLowerCase();
          const myName = String(currentUser?.name || currentUser?.fullName || "").trim().toLowerCase();
          const orderUid = String(order?.requestedByUid || order?.createdByUid || "").trim().toLowerCase();
          const orderEmail = String(order?.requestedByEmail || order?.createdByEmail || "").trim().toLowerCase();
          const orderName = String(order?.requestedBy || order?.createdBy || "").trim().toLowerCase();

          const matchesUid = Boolean(myUid && orderUid && myUid === orderUid);
          const matchesEmail = Boolean(myEmail && orderEmail && myEmail === orderEmail);
          const matchesName = Boolean(myName && orderName && myName === orderName);
          const hasAnyOwnerMeta = Boolean(orderUid || orderEmail || orderName);

          if (!hasAnyOwnerMeta || (!matchesUid && !matchesEmail && !matchesName)) {
            return false;
          }
        }
      } else if (edRole) {
        const isEditorQueueOrRevision =
          st === "Antrean" || st === "Sedang Dikerjakan" || st === "Revisi";
        if (!isEditorQueueOrRevision) return false;
      } else if (smmRole || pubRole) {
        const isPublishQueue =
          st === "Siap Posting" || st === "Selesai" || st === "Sudah Diposting" || isAlreadyPosted;
        if (!isPublishQueue) return false;
      }

      const matchesSearch =
        !q ||
        String(order.title || "").toLowerCase().includes(q) ||
        String(order.brand || "").toLowerCase().includes(q) ||
        String(order.accountName || "").toLowerCase().includes(q) ||
        String(order.id || "").toLowerCase().includes(q);
      const matchesStatus = !stFilter || stFilter === "Semua" || st === stFilter;
      const matchesPlatform = !pfFilter || pfFilter === "Semua" || order.platform === pfFilter;
      return matchesSearch && matchesStatus && matchesPlatform;
    });
  }, [orders, searchQuery, statusFilter, platformFilter, currentUser]);

  const isOrderOwnedByCurrentAccount = (order) => {
    if (currentUser?.isDevPreview) return true;
    const roleStr = String(currentUser?.role || "").trim().toLowerCase();
    const isBm =
      roleStr.includes("brand manager") ||
      roleStr.includes("brand management") ||
      roleStr === "manager" ||
      roleStr === "admin" ||
      roleStr === "owner";
    if (!isBm) {
      if (roleStr.includes("editor") && typeof currentUser !== "undefined" && currentUser) {
        return isOrderVisibleToCurrentEditor(order, currentUser);
      }
      return true;
    }

    const myUid = String(currentUser?.uid || currentUser?.id || "").trim();
    const myEmail = String(currentUser?.email || "").trim().toLowerCase();
    const myName = String(currentUser?.name || "").trim().toLowerCase();
    const orderUid = String(order?.requestedByUid || "").trim();
    const orderEmail = String(order?.requestedByEmail || "").trim().toLowerCase();
    const orderReqBy = String(order?.requestedBy || "").trim().toLowerCase();

    if (orderUid) return Boolean(myUid && orderUid === myUid);
    if (orderEmail) return Boolean(myEmail && orderEmail === myEmail);
    if (orderReqBy) return Boolean((myName && orderReqBy === myName) || (myEmail && orderReqBy === myEmail));
    return false;
  };

    const filteredOrders = useMemo(() => (Array.isArray(orders) ? orders : []).filter((order) => {
    if (!isOrderOwnedByCurrentAccount(order)) return false;
    const q = searchQuery.toLowerCase();
    const matchesSearch = (order.title || "").toLowerCase().includes(q) || (order.brand || "").toLowerCase().includes(q) || (order.id || "").toLowerCase().includes(q);
    return matchesSearch && (statusFilter === "Semua" || order.status === statusFilter) && (platformFilter === "Semua" || order.platform === platformFilter);
  }), [orders, searchQuery, statusFilter, platformFilter, currentUser]);

  const normalizedRole = String((typeof currentUser !== "undefined" && currentUser?.role) || "").trim().toLowerCase();
  const isAuditor =
    isAuditorRole(currentUser?.role) ||
    normalizedRole === "auditor" ||
    normalizedRole.includes("auditor");
  // Auditor mirrors exact Brand Manager UI/visibility, while all mutations are strictly locked
  const isBrandManager =
    isAuditor ||
    normalizeWorkflowRole(currentUser?.role) === WORKFLOW_ROLES.BRAND_MANAGER ||
    normalizedRole.includes("brand manager") ||
    normalizedRole === "manager" ||
    normalizedRole === "admin" ||
    normalizedRole === "owner";
  const isEditor = !isAuditor && normalizedRole.includes("editor");
  const isTalent = !isAuditor && isTalentRole(currentUser?.role);
  const canReviewTalent = isAuditor || canReviewTalentSubmission(currentUser?.role);

  useEffect(() => {
    if (isTalent && activeLeftNav !== "talent") {
      setActiveLeftNav("talent");
    }
  }, [isTalent, activeLeftNav]);

  const handleCreateTalentSubmission = async (payload) => {
    const now = Date.now();
    const newId = `TAL-${now}`;
    const hasRaw = /^https?:\/\//i.test(String(payload?.rawFootageUrl || "").trim());
    const record = {
      docId: newId,
      id: newId,
      ...payload,
      rawFootageUrl: hasRaw ? String(payload.rawFootageUrl).trim() : "",
      talentNote: "",
      reviewNote: "",
      status: hasRaw ? TALENT_SUBMISSION_STATUSES.REVIEW : TALENT_SUBMISSION_STATUSES.ASSIGNED,
      ...(hasRaw ? { submittedAtMs: now } : {}),
      createdByName: String(currentUser?.name || currentUser?.email || "Team").trim(),
      createdAtMs: now,
      updatedAtMs: now,
    };
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      setTalentSubmissions((prev) => [record, ...(Array.isArray(prev) ? prev : [])]);
      if (typeof showSuccessToast === "function") showSuccessToast("Script / Produk berhasil dikirim ke Talent (Mode Lokal).");
      return;
    }
    if (typeof db !== "undefined" && typeof doc === "function" && typeof setDoc === "function") {
      await setDoc(doc(db, "talentSubmissions", newId), record);
      if (typeof showSuccessToast === "function") showSuccessToast("Script / Produk berhasil dikirim ke Talent.");
    }
  };

  const handleSubmitTalentRaw = async (item, { rawFootageUrl, talentNote }) => {
    const targetId = String(item?.docId || item?.id || "").trim();
    if (!targetId) return;
    const now = Date.now();
    const patch = {
      rawFootageUrl: String(rawFootageUrl || "").trim(),
      talentNote: String(talentNote || "").trim(),
      status: TALENT_SUBMISSION_STATUSES.REVIEW,
      submittedAtMs: now,
      updatedAtMs: now,
    };
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      setTalentSubmissions((prev) =>
        (Array.isArray(prev) ? prev : []).map((t) =>
          String(t.docId || t.id || "").trim() === targetId ? { ...t, ...patch } : t
        )
      );
      if (typeof showSuccessToast === "function") showSuccessToast("RAW berhasil dikirim! Status: Menunggu Review (Mode Lokal).");
      return;
    }
    if (typeof db !== "undefined" && typeof doc === "function" && typeof updateDoc === "function") {
      await updateDoc(doc(db, "talentSubmissions", targetId), patch);
      if (typeof showSuccessToast === "function") showSuccessToast("RAW berhasil dikirim! Status: Menunggu Review.");
    }
  };

  const handleReviewTalentSubmission = async (item, { status, reviewNote }) => {
    const targetId = String(item?.docId || item?.id || "").trim();
    if (!targetId) return;
    const now = Date.now();
    const patch = {
      status,
      reviewNote: String(reviewNote || "").trim(),
      reviewedByName: String(currentUser?.name || currentUser?.email || "Reviewer").trim(),
      reviewedAtMs: now,
      updatedAtMs: now,
    };
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      setTalentSubmissions((prev) =>
        (Array.isArray(prev) ? prev : []).map((t) =>
          String(t.docId || t.id || "").trim() === targetId ? { ...t, ...patch } : t
        )
      );
      if (typeof showSuccessToast === "function") {
        showSuccessToast(
          status === TALENT_SUBMISSION_STATUSES.APPROVED
            ? "RAW Talent disetujui (ACC)."
            : "Catatan revisi berhasil dikirim ke Talent."
        );
      }
      return;
    }
    if (typeof db !== "undefined" && typeof doc === "function" && typeof updateDoc === "function") {
      await updateDoc(doc(db, "talentSubmissions", targetId), patch);
      if (typeof showSuccessToast === "function") {
        showSuccessToast(
          status === TALENT_SUBMISSION_STATUSES.APPROVED
            ? "RAW Talent disetujui (ACC)."
            : "Catatan revisi berhasil dikirim ke Talent."
        );
      }
    }
  };

  const handleSendTalentToEditor = async (item, { deadline = "", priority = "Normal", assignedEditor = "" } = {}) => {
    if (!item || item.isOrdered) return;
    const rawUrl = String(item.rawFootageUrl || "").trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      alert("Link RAW hasil shoot belum valid sebelum dikirim ke Editor.");
      return;
    }
    const nowMs = Date.now();
    const orderId = `ORD-${nowMs}-1`;
    const metaLines = [
      item.pillar ? `Pilar: ${item.pillar}` : "",
      item.location ? `Lokasi: ${item.location}` : "",
      `Talent: ${item.talentCount || 1} orang`,
      item.shootDate ? `Tanggal Take: ${item.shootDate}` : "",
    ].filter(Boolean).join(" | ");
    const brief = [metaLines, String(item.scriptText || "").trim()].filter(Boolean).join("\n\n");
    const accName = String(item.accountName || item.brand || "").trim();
    const bn = String(item.brand || accName).trim();
    const isYellow = item.yellowBasketType === "dengan_keranjang";
    const newOrder = {
      id: orderId,
      batchId: "",
      batchGroupId: "",
      batchIndex: 1,
      batchTotal: 1,
      title: `${item.title} (${bn})`,
      baseTitle: item.title,
      brand: bn,
      brandCategory: bn,
      contentCategory: item.contentType || "",
      accountName: accName,
      platform: "TikTok",
      contentType: item.contentType || "",
      type: item.contentType || "",
      pillar: item.pillar || "",
      yellowBasketType: isYellow ? "dengan_keranjang" : "tanpa_keranjang",
      hasYellowBasket: isYellow,
      brief,
      rawFootageUrl: rawUrl,
      storyboardUrl: String(item.storyboardUrl || "").trim(),
      referenceUrl: String(item.referenceUrl || "").trim(),
      deadline: String(deadline || "").trim(),
      priority: String(priority || "Normal").trim(),
      assignedEditor: String(assignedEditor || "").trim(),
      status: "Antrean",
      isPosted: false,
      sourceTalentId: String(item.docId || item.id || ""),
      requestedByUid: currentUser?.uid || currentUser?.id || "",
      requestedByEmail: String(currentUser?.email || "").trim().toLowerCase(),
      requestedBy: currentUser?.name || currentUser?.email || "Brand Manager",
      requestedByRole: currentUser?.role || WORKFLOW_ROLES.BRAND_MANAGER,
      createdAt: new Date().toISOString(),
    };
    const targetId = String(item.docId || item.id || "").trim();
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      newOrder.docId = `dev-${orderId}`;
      setOrders((prev) => [newOrder, ...(Array.isArray(prev) ? prev : [])]);
      setTalentSubmissions((prev) =>
        (Array.isArray(prev) ? prev : []).map((t) =>
          String(t.docId || t.id || "").trim() === targetId
            ? { ...t, isOrdered: true, orderedOrderId: orderId, updatedAtMs: nowMs }
            : t
        )
      );
      if (typeof showSuccessToast === "function") showSuccessToast("Order berhasil dikirim ke antrean Editor (Mode Lokal)!");
      return;
    }
    if (typeof db !== "undefined" && typeof addDoc === "function" && typeof collection === "function") {
      const docRef = await addDoc(collection(db, "orders"), newOrder);
      newOrder.docId = docRef.id;
      await updateDoc(doc(db, "talentSubmissions", targetId), {
        isOrdered: true,
        orderedOrderId: docRef.id,
        updatedAtMs: nowMs,
      });
      await dispatchWorkflowWaNotifications({
        eventType: "order_created",
        order: newOrder,
        teamMembers: waRoutingMembersRef.current.length ? waRoutingMembersRef.current : (typeof teamUsers !== "undefined" ? teamUsers : []),
        actor: typeof currentUser !== "undefined" ? currentUser : {},
        note: brief,
        sendFn: sendWorkflowWaViaApi,
      });
      if (typeof showSuccessToast === "function") showSuccessToast("Order berhasil dikirim ke antrean Editor!");
    }
  };

  const handleDeleteTalentSubmission = async (item) => {
    const targetId = String(item?.docId || item?.id || "").trim();
    if (!targetId) return;
    if (import.meta.env.DEV && currentUser?.isDevPreview) {
      setTalentSubmissions((prev) =>
        (Array.isArray(prev) ? prev : []).filter((t) => String(t.docId || t.id || "").trim() !== targetId)
      );
      return;
    }
    if (typeof db !== "undefined" && typeof doc === "function" && typeof deleteDoc === "function") {
      await deleteDoc(doc(db, "talentSubmissions", targetId));
    }
  };

    const scopedOrdersForStats = useMemo(
    () => (Array.isArray(orders) ? orders.filter((o) => isOrderOwnedByCurrentAccount(o)) : []),
    [orders, currentUser]
  );

    const stats = useMemo(() => ({
    total: (scopedOrdersForStats?.length ?? 0),
    queue: scopedOrdersForStats.filter((o) => o.status === "Antrean").length,
    inProgress: scopedOrdersForStats.filter((o) => o.status === "Sedang Dikerjakan" || o.status === "Revisi").length,
    reviewDone: scopedOrdersForStats.filter((o) => o.status === "Review" || o.status === "Selesai").length,
  }), [scopedOrdersForStats]);

  const dockBadgeCount = useMemo(() => {
    if (!currentUser) return 0;
    const roleKey = normalizeWorkflowRole(currentUser?.role);
    const ordersList = Array.isArray(orders) ? orders : [];
    const scriptsList = Array.isArray(preProductionScripts) ? preProductionScripts : [];
    if (roleKey === WORKFLOW_ROLES.EDITOR) {
      return ordersList.filter((o) => {
        if (!isOrderVisibleToCurrentEditor(o, currentUser)) return false;
        const st = String(o?.status || "").trim();
        return st === ORDER_STATUSES.REVISION || st === ORDER_STATUSES.QUEUE || st === ORDER_STATUSES.IN_PROGRESS;
      }).length;
    }
    if (isBrandManager || roleKey === WORKFLOW_ROLES.SOCIAL_MEDIA_MANAGER) {
      const curateCount = ordersList.filter((o) => {
        const st = String(o?.status || "").trim();
        return st === ORDER_STATUSES.BM_CURATION || st === "Review";
      }).length;
      const readyTakeCount = isBrandManager
        ? scriptsList.filter((s) => s?.status === SCRIPT_STATUSES.APPROVED_SHOOT).length
        : 0;
      return curateCount + readyTakeCount;
    }
    if (roleKey === WORKFLOW_ROLES.PUBLISHER) {
      return ordersList.filter((o) => isOrderReadyToPostStatus(o)).length;
    }
    if (roleKey === WORKFLOW_ROLES.PRODUCTION) {
      return scriptsList.filter(
        (s) => s?.status === SCRIPT_STATUSES.REVISION || s?.status === SCRIPT_STATUSES.APPROVED_SHOOT
      ).length;
    }
    return 0;
  }, [currentUser, orders, preProductionScripts, isBrandManager]);

  const prevDockBadgeRef = useRef(null);
  const badgeInitReadyRef = useRef(false);

  const prevWaLogIdRef = useRef(null);
  const waLogInitReadyRef = useRef(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      badgeInitReadyRef.current = true;
      waLogInitReadyRef.current = true;
    }, 4000);
    return () => window.clearTimeout(t);
  }, []);

  const dispatchNativeNotification = (title, body) => {
    const cleanTitle = String(title || "CreativeFlow Studio").replace(/\*/g, "").trim();
    const cleanBody = String(body || "").replace(/\*/g, "").trim();
    if (!cleanBody) return;
    try {
      window.webkit?.messageHandlers?.notify?.postMessage({ title: cleanTitle, body: cleanBody });
    } catch (_) {}
    try {
      window.AndroidBridge?.notify?.(cleanTitle, cleanBody);
    } catch (_) {}
  };

  // Forward newest incoming WA workflow log directly to macOS & Android native notifications
  useEffect(() => {
    const list = Array.isArray(waLogs) ? waLogs : [];
    const latest = list[0];
    const latestId = latest?.id || latest?.docId || "";
    if (!waLogInitReadyRef.current) {
      prevWaLogIdRef.current = latestId || prevWaLogIdRef.current;
      return;
    }
    if (!currentUser || !latestId || latestId === prevWaLogIdRef.current) return;
    prevWaLogIdRef.current = latestId;

    const rawMessage = String(latest?.message || "").trim();
    if (!rawMessage) return;
    const roleLabel = String(latest?.targetRole || latest?.event || "Notifikasi Tim").trim();
    const title = `CreativeFlow · ${roleLabel}`;
    dispatchNativeNotification(title, rawMessage);
  }, [waLogs, currentUser]);

  useEffect(() => {
    document.title = dockBadgeCount > 0 ? `(${dockBadgeCount}) CreativeFlow Studio` : "CreativeFlow Studio";
    try {
      window.webkit?.messageHandlers?.dockBadge?.postMessage(dockBadgeCount);
    } catch (_) {}
    try {
      window.AndroidBridge?.setBadge?.(dockBadgeCount);
    } catch (_) {}

    const prev = prevDockBadgeRef.current;
    prevDockBadgeRef.current = dockBadgeCount;
    if (!currentUser || !badgeInitReadyRef.current || prev === null || dockBadgeCount <= prev) {
      return;
    }

    const diff = dockBadgeCount - prev;
    const roleKey = normalizeWorkflowRole(currentUser?.role);
    const allOrd = Array.isArray(orders) ? orders : [];
    const latestOrder = allOrd
      .slice()
      .sort((a, b) => Number(b?.updatedAtMs || b?.createdAtMs || 0) - Number(a?.updatedAtMs || a?.createdAtMs || 0))[0];

    let header = "NOTIFIKASI TUGAS BARU";
    let title = "CreativeFlow Studio";
    if (roleKey === WORKFLOW_ROLES.EDITOR) {
      header = "ORDER / REVISI EDITOR";
      title = "Order Video Baru";
    } else if (isBrandManager || roleKey === WORKFLOW_ROLES.SOCIAL_MEDIA_MANAGER) {
      header = "REVIEW & FEEDBACK BM";
      title = "Perlu Review / Feedback";
    } else if (roleKey === WORKFLOW_ROLES.PUBLISHER) {
      header = "VIDEO SIAP DIPOSTING";
      title = "Video Siap Posting";
    } else if (roleKey === WORKFLOW_ROLES.PRODUCTION) {
      header = "UPDATE PRA-PRODUKSI";
      title = "Update Pra-Produksi";
    }

    const lines = [
      header,
      latestOrder?.id ? `Kode: ${latestOrder.id}` : "",
      latestOrder?.title ? `Judul: ${latestOrder.title}` : "",
      latestOrder?.accountName || latestOrder?.brand ? `Akun: ${latestOrder.accountName || latestOrder.brand}` : "",
      latestOrder?.status ? `Status: ${latestOrder.status}` : "",
      `Tugas baru: +${diff} (Total menunggu: ${dockBadgeCount})`,
    ].filter(Boolean);

    dispatchNativeNotification(title, lines.join("\n"));
  }, [dockBadgeCount, currentUser, isBrandManager, orders]);

  const productivityData = useMemo(() => {
    const rawOrders = Array.isArray(orders) ? orders : [];
    const roleStr = String(currentUser?.role || "").trim().toLowerCase();
    const isAdminOrOwner = roleStr === "admin" || roleStr === "owner";
    const normalizedCurrentRole =
      typeof normalizeWorkflowRole === "function"
        ? normalizeWorkflowRole(currentUser?.role, "")
        : roleStr;
    const isBmUser =
      normalizedCurrentRole === WORKFLOW_ROLES.BRAND_MANAGER ||
      roleStr.includes("brand manager") ||
      roleStr.includes("brand management") ||
      roleStr === "manager" ||
      roleStr === "bm";
    const isEditorUser = roleStr.includes("editor");

    const myUid = String(currentUser?.uid || currentUser?.id || "").trim().toLowerCase();
    const myEmail = String(currentUser?.email || "").trim().toLowerCase();
    const myName = String(currentUser?.name || currentUser?.fullName || "").trim().toLowerCase();

    const matchesCurrentBm = (order) => {
      const oUid = String(order?.requestedByUid || order?.createdByUid || "").trim().toLowerCase();
      const oEmail = String(order?.requestedByEmail || order?.createdByEmail || "").trim().toLowerCase();
      const oName = String(order?.requestedBy || order?.createdBy || "").trim().toLowerCase();
      return (
        Boolean(myUid && oUid && myUid === oUid) ||
        Boolean(myEmail && oEmail && myEmail === oEmail) ||
        Boolean(myName && oName && myName === oName)
      );
    };

    const matchesCurrentEditor = (order) => {
      const fields = [
        order?.assignedEditor,
        order?.editorName,
        order?.claimedBy,
        order?.submittedBy,
      ]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter(Boolean);
      const assignedEmail = String(order?.assignedEditorEmail || "").trim().toLowerCase();
      const assignedUid = String(order?.assignedEditorUid || "").trim().toLowerCase();

      return (
        Boolean(myUid && assignedUid && myUid === assignedUid) ||
        Boolean(myEmail && assignedEmail && myEmail === assignedEmail) ||
        (Boolean(myName) && fields.some((f) => f === myName || f.includes(myName))) ||
        (Boolean(myEmail) && fields.some((f) => f.includes(myEmail)))
      );
    };

    const canViewAllTeamProductivity = isAdminOrOwner || isBmUser;

    const scopedOrders = canViewAllTeamProductivity
      ? rawOrders.filter(Boolean)
      : rawOrders.filter((order) => {
          if (!order) return false;
          if (isEditorUser) return matchesCurrentEditor(order);
          return matchesCurrentBm(order) || matchesCurrentEditor(order);
        });

    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const cutoffMs =
      productivityRange === "today"
        ? new Date(new Date().setHours(0, 0, 0, 0)).getTime()
        : productivityRange === "7d"
        ? now - 7 * dayMs
        : productivityRange === "30d"
        ? now - 30 * dayMs
        : 0;

    const filteredByPeriod = scopedOrders.filter((order) => {
      if (!cutoffMs) return true;
      const rawDate =
        order?.createdAt ||
        order?.submittedAt ||
        order?.completedAt ||
        order?.updatedAt ||
        "";
      const parsed = Date.parse(rawDate);
      if (Number.isNaN(parsed)) return true;
      return parsed >= cutoffMs;
    });

    const editorMap = new Map();
    const bmMap = new Map();
    const productionMap = new Map();
    const publisherMap = new Map();

    const ensureBucket = (map, key, label, roleLabel) => {
      const cleanKey = String(key || "").trim().toLowerCase();
      const cleanLabel = String(label || key || "").trim();
      const canonicalKey = (cleanLabel || cleanKey).toLowerCase();
      if (!canonicalKey) return null;

      let existing = map.get(canonicalKey) || null;

      if (!existing) {
        for (const bucket of map.values()) {
          const bNameKey = String(bucket?.name || "").trim().toLowerCase();
          const bKey = String(bucket?.key || "").trim().toLowerCase();
          if (bNameKey === canonicalKey || bKey === canonicalKey || (cleanKey && bKey === cleanKey)) {
            existing = bucket;
            break;
          }
        }
      }

      if (!existing) {
        existing = {
          key: canonicalKey,
          name: cleanLabel || cleanKey,
          role: roleLabel,
          total: 0,
          queue: 0,
          inProgress: 0,
          review: 0,
          revision: 0,
          readyToPost: 0,
          posted: 0,
          completed: 0,
        };
        map.set(canonicalKey, existing);
      } else if (
        cleanLabel &&
        !cleanLabel.includes("@") &&
        (String(existing.name || "").includes("@") ||
          String(existing.name || "").trim().toLowerCase() === String(existing.key || "").trim().toLowerCase())
      ) {
        existing.name = cleanLabel;
      }

      return existing;
    };

    const resolveMemberRoleLabel = (rawRole) => {
      const norm =
        typeof normalizeWorkflowRole === "function"
          ? normalizeWorkflowRole(rawRole, "")
          : String(rawRole || "").trim().toLowerCase();
      if (norm === WORKFLOW_ROLES.PRODUCTION) return "Team Produksi";
      if (norm === WORKFLOW_ROLES.EDITOR) return "Video Editor";
      if (norm === WORKFLOW_ROLES.PUBLISHER) return "Publisher";
      if (norm === WORKFLOW_ROLES.BRAND_MANAGER) return "Brand Management";
      return String(rawRole || "").trim();
    };

    const getBucketMapByRoleLabel = (roleLabel) => {
      if (roleLabel === "Team Produksi") return productionMap;
      if (roleLabel === "Video Editor") return editorMap;
      if (roleLabel === "Publisher") return publisherMap;
      return bmMap;
    };

    if (canViewAllTeamProductivity && Array.isArray(teamUsers)) {
      teamUsers.forEach((member) => {
        if (!member) return;
        const roleLabel = resolveMemberRoleLabel(member?.role);
        if (!["Team Produksi", "Video Editor", "Brand Management", "Publisher"].includes(roleLabel)) {
          return;
        }
        const mLabel = String(member?.name || member?.fullName || member?.email || "").trim();
        const mKey = String(member?.uid || member?.id || member?.email || mLabel).trim();
        if (mKey) {
          ensureBucket(getBucketMapByRoleLabel(roleLabel), mKey, mLabel || mKey, roleLabel);
        }
      });
    }

    const applyStatusCount = (bucket, order) => {
      if (!bucket) return;
      const st = String(order?.status || "").trim();
      const posted =
        Boolean(order?.isPosted) ||
        Boolean(order?.postedAt) ||
        st.toLowerCase() === "sudah diposting" ||
        st.toLowerCase() === "sudah diupload";

      bucket.total += 1;
      if (posted) {
        bucket.posted += 1;
        bucket.completed += 1;
      } else if (st === "Siap Posting" || st === "Selesai") {
        bucket.readyToPost += 1;
        bucket.completed += 1;
      } else if (st === "Review" || st === "Kurasi BM") {
        bucket.review += 1;
      } else if (st === "Revisi") {
        bucket.revision += 1;
      } else if (st === "Sedang Dikerjakan") {
        bucket.inProgress += 1;
      } else {
        bucket.queue += 1;
      }
    };

    filteredByPeriod.forEach((order) => {
      const reqRoleLabel = resolveMemberRoleLabel(order?.requestedByRole || order?.creatorRole || "");
      const reqLabel = String(order?.requestedBy || order?.requestedByEmail || "").trim();
      const reqKey = String(order?.requestedByUid || order?.requestedByEmail || reqLabel).trim();
      let reqBucket = null;
      if (reqKey && (!isEditorUser || canViewAllTeamProductivity)) {
        const targetRole = reqRoleLabel === "Team Produksi" ? "Team Produksi" : "Brand Management";
        const targetMap = getBucketMapByRoleLabel(targetRole);
        reqBucket = ensureBucket(targetMap, reqKey, reqLabel || reqKey, targetRole);
        applyStatusCount(reqBucket, order);
      }

      const prodLabel = String(order?.productionName || order?.assignedProduction || "").trim();
      const prodKey = String(order?.productionUid || order?.productionEmail || prodLabel).trim();
      if (prodKey && canViewAllTeamProductivity) {
        const prodBucket = ensureBucket(productionMap, prodKey, prodLabel || prodKey, "Team Produksi");
        applyStatusCount(prodBucket, order);
      }

      const edLabel = String(
        order?.assignedEditor || order?.submittedBy || order?.claimedBy || ""
      ).trim();
      const edKey = String(
        order?.assignedEditorUid || order?.assignedEditorEmail || edLabel
      ).trim();
      const canCountEditorCard =
        canViewAllTeamProductivity || (isEditorUser && matchesCurrentEditor(order));
      if (canCountEditorCard) {
        const selfLabel = String(
          currentUser?.name || currentUser?.fullName || currentUser?.email || ""
        ).trim();
        const selfKey = String(
          currentUser?.uid || currentUser?.id || currentUser?.email || selfLabel
        ).trim();
        const resolvedEdLabel = edLabel || (!canViewAllTeamProductivity ? selfLabel : "");
        const resolvedEdKey = edKey || (!canViewAllTeamProductivity ? selfKey : "");
        if (resolvedEdKey || resolvedEdLabel) {
          const edBucket = ensureBucket(
            editorMap,
            resolvedEdKey || resolvedEdLabel,
            resolvedEdLabel || resolvedEdKey,
            "Video Editor"
          );
          applyStatusCount(edBucket, order);
        }
      }

      const stNow = String(order?.status || "").trim();
      const isBmReviewStage = stNow === "Review" || stNow === "Kurasi BM";
      if (isBmReviewStage && canViewAllTeamProductivity) {
        const bmReviewerLabel = String(
          order?.reviewedBy || order?.bmName || order?.curatedBy || ""
        ).trim();
        const bmReviewerKey = String(
          order?.reviewedByUid || order?.bmUid || order?.bmEmail || bmReviewerLabel
        ).trim();

        if (bmReviewerKey || bmReviewerLabel) {
          const specificBmBucket = ensureBucket(
            bmMap,
            bmReviewerKey || bmReviewerLabel,
            bmReviewerLabel || bmReviewerKey,
            "Brand Management"
          );
          if (specificBmBucket && specificBmBucket !== reqBucket) {
            specificBmBucket.review += 1;
          }
        } else if (bmMap.size > 0) {
          for (const bmBucket of bmMap.values()) {
            if (bmBucket && bmBucket !== reqBucket) {
              bmBucket.review += 1;
            }
          }
        }
      }

      const pubLabel = String(order?.postedBy || order?.publisherName || "").trim();
      const pubKey = String(order?.postedByUid || order?.publisherEmail || pubLabel).trim();
      const isOrderPostedOrReady =
        Boolean(order?.isPosted) ||
        Boolean(order?.postedAt) ||
        String(order?.status || "").trim() === "Siap Posting" ||
        String(order?.status || "").trim() === "Selesai";
      if (canViewAllTeamProductivity && isOrderPostedOrReady) {
        if (pubKey) {
          const pubBucket = ensureBucket(publisherMap, pubKey, pubLabel || pubKey, "Publisher");
          applyStatusCount(pubBucket, order);
        } else if (publisherMap.size > 0) {
          const firstPubBucket = Array.from(publisherMap.values())[0] || null;
          if (firstPubBucket) {
            applyStatusCount(firstPubBucket, order);
          }
        }
      }
    });

    const q = String(productivitySearch || "").trim().toLowerCase();
    const rawRoleBuckets = [
      ...Array.from(productionMap.values()),
      ...Array.from(editorMap.values()),
      ...Array.from(bmMap.values()),
      ...Array.from(publisherMap.values()),
    ];

    const mergedByNameAndRole = new Map();
    rawRoleBuckets.forEach((item) => {
      if (!item) return;
      const nameNorm = String(item.name || item.key || "").trim().toLowerCase();
      const roleNorm = String(item.role || "").trim().toLowerCase();
      const mergeKey = `${roleNorm}::${nameNorm}`;
      if (!mergedByNameAndRole.has(mergeKey)) {
        mergedByNameAndRole.set(mergeKey, {
          ...item,
          key: mergeKey,
          name: String(item.name || item.key || "").trim(),
        });
      } else {
        const prev = mergedByNameAndRole.get(mergeKey);
        prev.total += Number(item.total) || 0;
        prev.queue += Number(item.queue) || 0;
        prev.inProgress += Number(item.inProgress) || 0;
        prev.review += Number(item.review) || 0;
        prev.revision += Number(item.revision) || 0;
        prev.readyToPost += Number(item.readyToPost) || 0;
        prev.posted += Number(item.posted) || 0;
        prev.completed += Number(item.completed) || 0;
      }
    });

    const allRoleBuckets = Array.from(mergedByNameAndRole.values());
    const combined = allRoleBuckets
      .filter((item) =>
        productivityRoleFilter === "Semua" ? true : item.role === productivityRoleFilter
      )
      .filter((item) => (!q ? true : item.name.toLowerCase().includes(q)))
      .map((item) => {
        const rate = item.total > 0 ? Math.round((item.completed / item.total) * 100) : 0;
        return { ...item, completionRate: rate };
      })
      .sort((a, b) => {
        const getRoleRank = (roleStr) => {
          const r = String(roleStr || "").trim().toLowerCase();
          if (r.includes("produks")) return 0;
          if (r.includes("editor")) return 1;
          if (r === "bm" || r.includes("brand")) return 2;
          if (r.includes("publish")) return 3;
          return 4;
        };
        return (
          getRoleRank(a.role) - getRoleRank(b.role) ||
          b.completed - a.completed ||
          b.total - a.total ||
          String(a.name || "").localeCompare(String(b.name || ""))
        );
      });

    const summary = filteredByPeriod.reduce(
      (acc, order) => {
        const st = String(order?.status || "").trim();
        const posted =
          Boolean(order?.isPosted) ||
          Boolean(order?.postedAt) ||
          st.toLowerCase() === "sudah diposting" ||
          st.toLowerCase() === "sudah diupload";
        acc.total += 1;
        if (posted) {
          acc.posted += 1;
          acc.completed += 1;
        } else if (st === "Siap Posting" || st === "Selesai") {
          acc.readyToPost += 1;
          acc.completed += 1;
        } else if (st === "Review" || st === "Kurasi BM") {
          acc.review += 1;
        } else if (st === "Revisi") {
          acc.revision += 1;
        } else {
          acc.active += 1;
        }
        return acc;
      },
      { total: 0, completed: 0, readyToPost: 0, posted: 0, review: 0, revision: 0, active: 0 }
    );

    return {
      isAdminOrOwner,
      canViewAllTeam: canViewAllTeamProductivity,
      rows: combined,
      summary,
      completionRate: summary.total > 0 ? Math.round((summary.completed / summary.total) * 100) : 0,
    };
  }, [orders, currentUser, teamUsers, productivityRange, productivityRoleFilter, productivitySearch]);

  useEffect(() => {
    let active = true;
    const fallbackTimer = setTimeout(() => {
      if (active) {
        setAuthLoading(false);
      }
    }, 2000);

    let unsubscribe = () => {};
    try {
      unsubscribe = onAuthStateChanged(
        auth,
        async (user) => {
          if (!active) return;
          if (import.meta.env.DEV && devPreviewRoleRef.current) return;
          try {
            if (!user) {
              setCurrentUser(null);
              try {
                localStorage.removeItem("cf_cache_user_v1");
              } catch {}
              return;
            }
            let cachedProfile = {};
            try {
              const rawUser = localStorage.getItem("cf_cache_user_v1");
              const parsedUser = rawUser ? JSON.parse(rawUser) : null;
              if (parsedUser && (parsedUser.uid === user.uid || parsedUser.id === user.uid)) {
                cachedProfile = parsedUser;
              }
            } catch {}

            if (!active) return;
            const authEmail = String(user.email || cachedProfile.email || "").trim();
            const isEmailAuditor = isDesignatedAuditorEmail(authEmail);
            setCurrentUser((prev) => {
              const sameUser = prev && (prev.uid === user.uid || prev.id === user.uid);
              return {
                ...(sameUser ? prev : {}),
                ...cachedProfile,
                id: user.uid,
                uid: user.uid,
                email: authEmail || (sameUser ? prev.email : "") || "",
                name: isEmailAuditor
                  ? "Auditor"
                  : cachedProfile.name || (sameUser ? prev.name : "") || user.displayName || (user.email ? user.email.split("@")[0] : "Pengguna"),
                role: isEmailAuditor
                  ? WORKFLOW_ROLES.AUDITOR
                  : normalizeTeamRole(cachedProfile.role || (sameUser ? prev.role : ""), "Brand Manager"),
                whatsapp: isEmailAuditor ? "" : cachedProfile.whatsapp || (sameUser ? prev.whatsapp : "") || "",
              };
            });
            setAuthLoading(false);

            if (!isEmailAuditor) {
              getDoc(doc(db, "teamUsers", user.uid))
              .then((snap) => {
                if (!active || !snap.exists()) return;
                const profileData = snap.data() || {};
                try {
                  localStorage.setItem(
                    "cf_cache_user_v1",
                    JSON.stringify({ uid: user.uid, ...profileData })
                  );
                } catch {}
                setCurrentUser((prev) => {
                  const sameUser = prev && (prev.uid === user.uid || prev.id === user.uid);
                  return {
                    ...(sameUser ? prev : {}),
                    id: user.uid,
                    uid: user.uid,
                    ...profileData,
                    email: user.email || profileData.email || (sameUser ? prev.email : "") || "",
                    name: profileData.name || (sameUser ? prev.name : "") || user.displayName || (user.email ? user.email.split("@")[0] : "Pengguna"),
                    role: normalizeTeamRole(profileData.role || (sameUser ? prev.role : ""), "Brand Manager"),
                    whatsapp: profileData.whatsapp || (sameUser ? prev.whatsapp : "") || "",
                  };
                });
              })
              .catch((profileErr) => {
                console.warn("Gagal memuat profil teamUsers, lanjut dengan data Auth:", profileErr);
              });
            }
          } catch (authErr) {
            console.error("Error saat memproses status autentikasi:", authErr);
            if (active) {
              setCurrentUser(null);
            }
          } finally {
            if (active) {
              setAuthLoading(false);
            }
          }
        },
        (listenerErr) => {
          console.error("Listener onAuthStateChanged gagal:", listenerErr);
          if (active) {
            setCurrentUser(null);
            setAuthLoading(false);
          }
        }
      );
    } catch (initErr) {
      console.error("Gagal menginisialisasi onAuthStateChanged:", initErr);
      setAuthLoading(false);
    }

    return () => {
      active = false;
      clearTimeout(fallbackTimer);
      try {
        unsubscribe();
      } catch {}
    };
  }, []);

  useEffect(() => {
    setEditWaNumber(resolveCurrentUserWhatsApp(currentUser, teamUsers));
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser || (import.meta.env.DEV && currentUser?.isDevPreview && !devPreviewUseRealtime)) return;
    let unsubOrders = null;
    let unsubTiktok = null;

    try {
      unsubOrders = onSnapshot(
        collection(db, "orders"),
        (snap) => {
          const rows = snap.docs.map((d) => {
            const data = d.data() || {};
            return {
              docId: d.id,
              id: data.id || d.id,
              ...data,
            };
          });
          const seenOrderKeys = new Set();
          const uniqueRows = rows.filter((item) => {
            const keys = [item?.docId, item?.id].map((k) => (k ? String(k) : "")).filter(Boolean);
            if (keys.some((k) => seenOrderKeys.has(k))) return false;
            keys.forEach((k) => seenOrderKeys.add(k));
            return true;
          });
          setOrders(uniqueRows);
          try {
            localStorage.setItem("cf_cache_orders_v1", JSON.stringify(uniqueRows));
          } catch {}
        },
        (err) => {
          console.error("Error memuat orders:", err);
        }
      );
    } catch (err) {
      console.error("Gagal pasang listener orders:", err);
    }

    try {
      if (typeof setTiktokAccounts === "function") {
        unsubTiktok = onSnapshot(
          collection(db, "tiktokAccounts"),
          (snap) => {
            const firestoreRows = snap.docs.map((d) => {
              const data = d.data() || {};
              const rawTypes = Array.isArray(data.contentTypes)
                ? data.contentTypes
                : Array.isArray(data.selectedTypes)
                ? data.selectedTypes
                : [];
              return {
                ...data,
                docId: d.id,
                id: data.id || d.id,
                brandName: data.brandName || data.brand || data.accountName || "",
                accountName: data.accountName || data.brandName || d.id,
                logoUrl: data.logoUrl || data.brandLogo || "",
                brandLogo: data.brandLogo || data.logoUrl || "",
                contentTypes: sanitizeContentTypes(rawTypes),
              };
            });

            const byKey = new Map();
            for (const fItem of firestoreRows) {
              if (!fItem) continue;
              const key = String(fItem.docId || fItem.id || fItem.accountName || "").trim().toLowerCase();
              if (!key) continue;
              const byHandle = String(fItem.accountName || "").trim().toLowerCase();
              if (byHandle) {
                for (const [existingKey, existingVal] of byKey.entries()) {
                  if (String(existingVal?.accountName || "").trim().toLowerCase() === byHandle) {
                    byKey.delete(existingKey);
                  }
                }
              }
              byKey.set(key, fItem);
            }

            const synced = Array.from(byKey.values());
            try {
              localStorage.setItem("cf_tiktok_accounts", JSON.stringify(synced));
            } catch {}
            setTiktokAccounts(synced);
          },
          (err) => {
            console.error("Gagal memuat tiktokAccounts:", err);
          }
        );
      }

    } catch (err) {
      console.error("Gagal pasang listener tiktokAccounts:", err);
    }

    try {
      const usersUnsub = onSnapshot(
        collection(db, "teamUsers"),
        (snap) => {
          const isBmViewer = normalizeWorkflowRole(currentUser?.role) === WORKFLOW_ROLES.BRAND_MANAGER;
          const myUid = String(currentUser?.uid || currentUser?.id || "").trim();
          waRoutingMembersRef.current = snap.docs
            .map((d) => ({
              id: d.id,
              docId: d.id,
              ...(d.data() || {}),
            }))
            .filter((u) => !isAuditorRole(u?.role));
          const rows = snap.docs.map((d) => {
            const raw = d.data() || {};
            const isSelf = myUid && (d.id === myUid || raw.uid === myUid);
            if (isBmViewer || isSelf) {
              return {
                id: d.id,
                docId: d.id,
                ...raw,
              };
            }
            const { whatsapp: _wa, phone: _ph, email: _em, ...safeFields } = raw;
            return {
              id: d.id,
              docId: d.id,
              ...safeFields,
            };
          });
          if (typeof setTeamUsers === "function") {
            const teamRows = rows.filter((u) => !isAuditorRole(u?.role));
            setTeamUsers(teamRows);
            try {
              localStorage.setItem("cf_cache_team_users_v1", JSON.stringify(teamRows));
            } catch {}
          }
        },
        (err) => {
          console.error("Listener teamUsers error:", err);
        }
      );

    } catch (err) {
      console.error("Gagal pasang listener teamUsers:", err);
    }

    let unsubScripts = null;
    try {
      unsubScripts = onSnapshot(
        collection(db, "preProductionScripts"),
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ docId: d.id, id: d.id, ...d.data() }))
            .sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0));
          setPreProductionScripts(rows);
          try {
            localStorage.setItem("cf_cache_scripts_v1", JSON.stringify(rows));
          } catch {}
        },
        (err) => {
          console.error("Listener preProductionScripts error:", err);
        }
      );
    } catch (err) {
      console.error("Gagal pasang listener preProductionScripts:", err);
    }

    let unsubTalent = null;
    try {
      unsubTalent = onSnapshot(
        collection(db, "talentSubmissions"),
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ docId: d.id, id: d.id, ...d.data() }))
            .sort((a, b) => Number(b.updatedAtMs || b.createdAtMs || 0) - Number(a.updatedAtMs || a.createdAtMs || 0));
          setTalentSubmissions(rows);
          try {
            localStorage.setItem("cf_cache_talent_submissions_v1", JSON.stringify(rows));
          } catch {}
        },
        (err) => {
          console.error("Listener talentSubmissions error:", err);
        }
      );
    } catch (err) {
      console.error("Gagal pasang listener talentSubmissions:", err);
    }

    let unsubProfileCache = null;
    try {
      unsubProfileCache = onSnapshot(
        collection(db, "tiktokProfileCache"),
        (snap) => {
          const nextCache = {};
          snap.docs.forEach((d) => {
            nextCache[d.id.toLowerCase()] = { docId: d.id, ...d.data() };
          });
          setTiktokProfileCache(nextCache);
          setTiktokProfileCacheLoaded(true);
          try {
            localStorage.setItem("cf_cache_tiktok_profile_v1", JSON.stringify(nextCache));
          } catch {}
        },
        (err) => {
          console.error("Listener tiktokProfileCache error:", err);
          setTiktokProfileCacheLoaded(true);
        }
      );
    } catch (err) {
      console.error("Gagal pasang listener tiktokProfileCache:", err);
      setTiktokProfileCacheLoaded(true);
    }

    return () => {
      if (typeof unsubOrders === "function") unsubOrders();
      if (typeof unsubTiktok === "function") unsubTiktok();
      if (typeof usersUnsub === "function") usersUnsub();
      if (typeof unsubScripts === "function") unsubScripts();
      if (typeof unsubTalent === "function") unsubTalent();
      if (typeof unsubProfileCache === "function") unsubProfileCache();
    };
  }, [currentUser, devPreviewUseRealtime]);

  const handleSyncTiktokProfile = async (accountObj, { isAuto = false } = {}) => {
    // Manual sync & Auditor accounts never call RapidAPI
    if (!isAuto || isAuditor) return null;

    const rawHandle = String(
      accountObj?.accountName || accountObj?.tiktokAccountName || accountObj || ""
    )
      .trim()
      .replace(/^@+/, "");
    if (!rawHandle) return null;
    const cacheKey = rawHandle.toLowerCase();
    const nowInitMs = Date.now();
    const activeSlot = getWibDailySyncSlot(nowInitMs);
    if (!activeSlot) return null;

    const shiftedNow = new Date(nowInitMs + 7 * 3600000);
    const todayWibKey = `${shiftedNow.getUTCFullYear()}-${String(
      shiftedNow.getUTCMonth() + 1
    ).padStart(2, "0")}-${String(shiftedNow.getUTCDate()).padStart(2, "0")}`;

    // LocalStorage fast lock so page refreshes never repeat auto-sync on the same day
    try {
      if (localStorage.getItem(`cf_auto_sync_${cacheKey}`) === todayWibKey) {
        return null;
      }
    } catch {
      // ignore storage errors
    }

    let existing = tiktokProfileCacheRef.current?.[cacheKey] || tiktokProfileCache[cacheKey] || {};
    if (!currentUser?.isDevPreview && typeof db !== "undefined" && db && typeof getDoc === "function") {
      try {
        const latestSnap = await getDoc(doc(db, "tiktokProfileCache", cacheKey));
        if (latestSnap.exists()) {
          existing = { ...existing, ...latestSnap.data() };
        }
      } catch (err) {
        console.warn("[CF_TIKTOK_CACHE_READ]", cacheKey, err?.message || err);
        return null;
      }
    }

    // Strict Firestore once-per-day lock: skip if already synced OR already attempted today
    const alreadySyncedToday =
      existing?.lastSyncedSlot === activeSlot ||
      existing?.lastSyncedDate === todayWibKey ||
      existing?.autoSyncAttemptDate === todayWibKey;
    if (alreadySyncedToday) {
      try {
        localStorage.setItem(`cf_auto_sync_${cacheKey}`, todayWibKey);
      } catch {
        // ignore storage errors
      }
      return null;
    }

    // Write attempt lock BEFORE calling RapidAPI so concurrent tabs/users never double-call
    try {
      localStorage.setItem(`cf_auto_sync_${cacheKey}`, todayWibKey);
    } catch {
      // ignore storage errors
    }
    if (!currentUser?.isDevPreview && typeof db !== "undefined" && db) {
      try {
        await setDoc(
          doc(db, "tiktokProfileCache", cacheKey),
          {
            autoSyncAttemptDate: todayWibKey,
            autoSyncAttemptAtMs: nowInitMs,
          },
          { merge: true }
        );
      } catch (err) {
        console.warn("[CF_TIKTOK_LOCK_ERR]", cacheKey, err?.message || err);
        return null;
      }
    }

    const targetHandle = String(existing?.customHandle || rawHandle)
      .trim()
      .replace(/^@+/, "");
    const shouldFetchFull = true;
    const mode = "full";

    setSyncingTiktokAccount(cacheKey);
    try {
      const res = await fetch(
        `/api/tiktok-profile?username=${encodeURIComponent(targetHandle)}&mode=${mode}`
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || payload?.ok === false) {
        throw new Error(payload?.error || `HTTP ${res.status}`);
      }

      const nowMs = Date.now();
      const slot = getWibDailySyncSlot(nowMs);
      const mergedProfile = {
        ...(existing?.profile || {}),
        ...(payload?.profile || {}),
      };
      const prevVideos = Array.isArray(existing?.videos) ? existing.videos : [];
      const incomingVideos = Array.isArray(payload?.videos) ? payload.videos : [];
      const videoMap = new Map();
      prevVideos.forEach((v) => {
        if (v && v.id) videoMap.set(String(v.id), v);
      });
      incomingVideos.forEach((v) => {
        if (v && v.id) {
          const prevItem = videoMap.get(String(v.id)) || {};
          videoMap.set(String(v.id), { ...prevItem, ...v });
        }
      });
      const mergedVideos = Array.from(videoMap.values())
        .sort((a, b) => Number(b?.createdAtSec || 0) - Number(a?.createdAtSec || 0))
        .slice(0, 500);

      const prevHistory = Array.isArray(existing?.growthHistory) ? existing.growthHistory : [];
      const historyMap = new Map();
      prevHistory.forEach((h) => {
        if (h && h.date) historyMap.set(String(h.date), h);
      });
      const monthPrefix = todayWibKey.slice(0, 7);
      const monthViews = mergedVideos.reduce((sum, v) => {
        const tsMs = Number(v?.createdAtSec || 0) * 1000;
        if (!tsMs) return sum;
        const shifted = new Date(tsMs + 7 * 3600000);
        const ym = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
          2,
          "0"
        )}`;
        return ym === monthPrefix ? sum + Number(v?.views || 0) : sum;
      }, 0);
      const views7d = mergedVideos.reduce((sum, v) => {
        const tsMs = Number(v?.createdAtSec || 0) * 1000;
        return tsMs && nowMs - tsMs <= 7 * 86400000 ? sum + Number(v?.views || 0) : sum;
      }, 0);
      const views30d = mergedVideos.reduce((sum, v) => {
        const tsMs = Number(v?.createdAtSec || 0) * 1000;
        return tsMs && nowMs - tsMs <= 30 * 86400000 ? sum + Number(v?.views || 0) : sum;
      }, 0);

      historyMap.set(todayWibKey, {
        date: todayWibKey,
        followers: Number(mergedProfile?.followers || 0),
        likes: Number(mergedProfile?.likes || 0),
        videoCount: mergedVideos.length,
        totalViews: mergedVideos.reduce((sum, v) => sum + Number(v?.views || 0), 0),
        monthViews,
        views7d,
        views30d,
      });
      const mergedHistory = Array.from(historyMap.values())
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(-90);

      const nextDoc = {
        ...existing,
        username: targetHandle,
        profile: mergedProfile,
        videos: mergedVideos,
        growthHistory: mergedHistory,
        lastSyncedAtMs: nowMs,
        lastProfileSyncedAtMs: shouldFetchFull
          ? nowMs
          : Number(existing?.lastProfileSyncedAtMs || nowMs),
        lastSyncedSlot: slot || existing?.lastSyncedSlot || "",
        lastSyncedDate: todayWibKey,
        autoSyncAttemptDate: todayWibKey,
      };

      setTiktokProfileCache((prev) => ({
        ...prev,
        [cacheKey]: nextDoc,
      }));

      if (!currentUser?.isDevPreview && typeof db !== "undefined" && db) {
        await setDoc(doc(db, "tiktokProfileCache", cacheKey), nextDoc, { merge: true });
      }
      return nextDoc;
    } catch (err) {
      const msg = err?.message || "Gagal sinkronisasi profil TikTok.";
      console.warn("[CF_TIKTOK_SYNC_ERR]", cacheKey, msg);
      if (!isAuto) setTiktokSyncError(msg);
      return null;
    } finally {
      setSyncingTiktokAccount("");
    }
  };

  const handleSaveCustomTiktokHandle = async (accountObj, customHandle) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    const rawHandle = String(
      accountObj?.accountName || accountObj?.tiktokAccountName || accountObj || ""
    )
      .trim()
      .replace(/^@+/, "")
      .toLowerCase();
    const cleanedCustom = String(customHandle || "").trim().replace(/^@+/, "").toLowerCase();
    if (!rawHandle || !cleanedCustom) return;

    const existing = tiktokProfileCache[rawHandle] || {};
    const nextDoc = {
      ...existing,
      customHandle: cleanedCustom,
    };
    setTiktokProfileCache((prev) => ({
      ...prev,
      [rawHandle]: nextDoc,
    }));
    setTiktokSyncError("");
    if (!currentUser?.isDevPreview && typeof db !== "undefined" && db) {
      await setDoc(
        doc(db, "tiktokProfileCache", rawHandle),
        { customHandle: cleanedCustom },
        { merge: true }
      );
    }
    await handleSyncTiktokProfile(
      { ...(accountObj || {}), accountName: rawHandle },
      { forceFull: true }
    );
  };

  const handleSaveGrowthTargets = async (handleKey, monthKey, targetsObj) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    const cleanKey = String(handleKey || "").trim().replace(/^@+/, "").toLowerCase();
    const cleanMonth = String(monthKey || "").trim();
    if (!cleanKey || !cleanMonth) return;

    const cleanTargets = {
      views: Math.max(0, Number(targetsObj?.views || 0) || 0),
      followers: Math.max(0, Number(targetsObj?.followers || 0) || 0),
      videos: Math.max(0, Number(targetsObj?.videos || 0) || 0),
      updatedAtMs: Date.now(),
      updatedBy: currentUser?.name || currentUser?.displayName || "BM",
    };

    const existing = tiktokProfileCacheRef.current?.[cleanKey] || tiktokProfileCache[cleanKey] || {};
    const nextMonthlyTargets = {
      ...(existing.monthlyTargets || {}),
      [cleanMonth]: cleanTargets,
    };
    const nextDoc = {
      ...existing,
      monthlyTargets: nextMonthlyTargets,
    };

    setTiktokProfileCache((prev) => ({
      ...prev,
      [cleanKey]: nextDoc,
    }));

    if (!currentUser?.isDevPreview && typeof db !== "undefined" && db) {
      await setDoc(
        doc(db, "tiktokProfileCache", cleanKey),
        { monthlyTargets: nextMonthlyTargets },
        { merge: true }
      );
    }
  };

  useEffect(() => {
    if (!currentUser || currentUser?.isDevPreview || isAuditor || !tiktokProfileCacheLoaded) return;
    const nowMs = Date.now();
    const activeSlot = getWibDailySyncSlot(nowMs);
    if (!activeSlot || autoTiktokSyncRanSlotRef.current === activeSlot) return;
    const accountsList = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
    if (accountsList.length === 0) return;

    const shiftedNow = new Date(nowMs + 7 * 3600000);
    const todayWibKey = `${shiftedNow.getUTCFullYear()}-${String(
      shiftedNow.getUTCMonth() + 1
    ).padStart(2, "0")}-${String(shiftedNow.getUTCDate()).padStart(2, "0")}`;

    const pendingAccounts = accountsList.filter((acc) => {
      const handle = String(acc?.accountName || acc?.tiktokAccountName || "")
        .trim()
        .replace(/^@+/, "")
        .toLowerCase();
      if (!handle) return false;
      try {
        if (localStorage.getItem(`cf_auto_sync_${handle}`) === todayWibKey) return false;
      } catch {
        // ignore storage errors
      }
      const cached = tiktokProfileCache[handle];
      if (!cached) return true;
      return (
        cached.lastSyncedSlot !== activeSlot &&
        cached.lastSyncedDate !== todayWibKey &&
        cached.autoSyncAttemptDate !== todayWibKey
      );
    });

    // Mark slot as executed permanently for this session — NEVER retry-loop on failure
    autoTiktokSyncRanSlotRef.current = activeSlot;
    if (pendingAccounts.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const acc of pendingAccounts) {
        if (cancelled) break;
        await handleSyncTiktokProfile(acc, { isAuto: true });
        await new Promise((resolve) => window.setTimeout(resolve, 600));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser, tiktokProfileCacheLoaded, tiktokAccounts]);


  const matchedOrderTiktokAccount = useMemo(() => {
    const q = String(typeof newBrand !== "undefined" ? newBrand : "").trim().toLowerCase();
    if (!q || !Array.isArray(tiktokAccounts)) return null;
    return (
      tiktokAccounts.find((acc) => {
        const aName = String(acc?.accountName || "").trim().toLowerCase();
        const bName = String(acc?.brandName || "").trim().toLowerCase();
        return aName === q || bName === q;
      }) || null
    );
  }, [newBrand, tiktokAccounts]);

  const orderModalContentTypes = useMemo(() => {
    if (!matchedOrderTiktokAccount) return [];
    const rawList = Array.isArray(matchedOrderTiktokAccount.contentTypes)
      ? matchedOrderTiktokAccount.contentTypes
      : [];
    const cleaned = typeof sanitizeContentTypes === "function" ? sanitizeContentTypes(rawList) : rawList;
    return Array.from(
      new Set((Array.isArray(cleaned) ? cleaned : []).map((x) => String(x || "").trim()).filter(Boolean))
    );
  }, [matchedOrderTiktokAccount]);

  const pilarKontenLowerSet = useMemo(
    () => new Set(PILAR_KONTEN_TYPES.map((p) => String(p || "").trim().toLowerCase())),
    []
  );

  const orderModalPillarOptions = useMemo(() => {
    if (!matchedOrderTiktokAccount) return [];
    const matched = orderModalContentTypes.filter((item) =>
      pilarKontenLowerSet.has(String(item || "").trim().toLowerCase())
    );
    return matched;
  }, [matchedOrderTiktokAccount, orderModalContentTypes, pilarKontenLowerSet]);

  const orderModalFormatOptions = useMemo(() => {
    if (!matchedOrderTiktokAccount) return [];
    return orderModalContentTypes.filter(
      (item) => !pilarKontenLowerSet.has(String(item || "").trim().toLowerCase())
    );
  }, [matchedOrderTiktokAccount, orderModalContentTypes, pilarKontenLowerSet]);

  const matchedFashtrackTiktokAccount = useMemo(() => {
    const q = String(typeof ftBrand !== "undefined" ? ftBrand : "").trim().toLowerCase();
    if (!q || !Array.isArray(tiktokAccounts)) return null;
    return (
      tiktokAccounts.find((acc) => {
        const aName = String(acc?.accountName || "").trim().toLowerCase();
        const bName = String(acc?.brandName || "").trim().toLowerCase();
        return aName === q || bName === q;
      }) || null
    );
  }, [ftBrand, tiktokAccounts]);

  const fashtrackOrderModalContentTypes = useMemo(() => {
    if (!matchedFashtrackTiktokAccount) return [];
    const rawList = Array.isArray(matchedFashtrackTiktokAccount.contentTypes)
      ? matchedFashtrackTiktokAccount.contentTypes
      : [];
    const cleaned = typeof sanitizeContentTypes === "function" ? sanitizeContentTypes(rawList) : rawList;
    return Array.from(
      new Set((Array.isArray(cleaned) ? cleaned : []).map((x) => String(x || "").trim()).filter(Boolean))
    );
  }, [matchedFashtrackTiktokAccount]);

  const fashtrackPillarOptions = useMemo(() => {
    if (!matchedFashtrackTiktokAccount) return [];
    return fashtrackOrderModalContentTypes.filter((item) =>
      pilarKontenLowerSet.has(String(item || "").trim().toLowerCase())
    );
  }, [matchedFashtrackTiktokAccount, fashtrackOrderModalContentTypes, pilarKontenLowerSet]);

  const fashtrackFormatOptions = useMemo(() => {
    if (!matchedFashtrackTiktokAccount) return [];
    return fashtrackOrderModalContentTypes.filter(
      (item) => !pilarKontenLowerSet.has(String(item || "").trim().toLowerCase())
    );
  }, [matchedFashtrackTiktokAccount, fashtrackOrderModalContentTypes, pilarKontenLowerSet]);

  const parseNumberedTitles = (rawText) => {
    const text = String(rawText || "").trim();
    if (!text) return [];
    const normalized = text.replace(/\r\n/g, "\n");
    const matches = [...normalized.matchAll(/(?:^|[\n,\s]+)(\d+)[.)]\s+([\s\S]*?)(?=(?:[\n,\s]+\d+[.)]\s+)|$)/g)];
    if (matches.length >= 2) {
      return matches
        .map((m) => String(m[2] || "").replace(/[\s,;]+$/g, "").trim())
        .filter(Boolean);
    }
    const lineItems = normalized
      .split("\n")
      .map((line) => line.replace(/^\s*\d+[.)]\s*/, "").trim())
      .filter(Boolean);
    if (lineItems.length >= 2) {
      return lineItems;
    }
    return [text.replace(/^\d+[.)]\s*/, "").trim()].filter(Boolean);
  };

  const handleCreateOrder = async (e) => {
    if (isAuditor) {
      if (e && typeof e.preventDefault === "function") e.preventDefault();
      triggerAuditorLockToast();
      return;
    }
    if (import.meta.env.DEV) console.info("[CF_SUBMIT] handleCreateOrder terpanggil", { newBrand, newTitle, windowLock: typeof window !== "undefined" ? window.__cfCreatingOrder : null });
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
    if (typeof window !== "undefined") {
      if (window.__cfCreatingOrder) return;
      window.__cfCreatingOrder = true;
    }
    const releaseOrderLock = () => {
      if (typeof window !== "undefined") window.__cfCreatingOrder = false;
    };
    const rawSelected = Array.isArray(selectedOrderAccounts)
      ? selectedOrderAccounts.map((a) => String(a || "").trim()).filter(Boolean)
      : [];
    const fallbackSingle = String(typeof newBrand !== "undefined" ? newBrand : "").trim();
    const targetAccounts = Array.from(
      new Set(rawSelected.length > 0 ? rawSelected : fallbackSingle ? [fallbackSingle] : [])
    );

    const accountsList = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
    const findAccountObj = (accName) =>
      accountsList.find(
        (acc) =>
          String(acc?.accountName || "").trim().toLowerCase() === String(accName || "").trim().toLowerCase() ||
          String(acc?.brandName || "").trim().toLowerCase() === String(accName || "").trim().toLowerCase()
      );

    const getAccountTypes = (accName) => {
      const found = findAccountObj(accName);
      const rawTypes =
        typeof sanitizeContentTypes === "function"
          ? sanitizeContentTypes(found?.contentTypes)
          : Array.isArray(found?.contentTypes)
          ? found.contentTypes
          : [];
      return (Array.isArray(rawTypes) ? rawTypes : [])
        .map((t) => String(t || "").trim())
        .filter(Boolean);
    };

    const rawTitle = String(typeof newTitle !== "undefined" ? newTitle : "").trim();
    const parsedTitles = parseNumberedTitles(rawTitle);
    const cleanType = String(
      typeof newContentType !== "undefined" && newContentType
        ? newContentType
        : ((Array.isArray(orderModalContentTypes) && orderModalContentTypes[0]) || ""),
      "",
    ).trim();

    if (targetAccounts.length === 0 || !rawTitle) {
      alert("Pilih minimal 1 akun TikTok terdaftar dan isi judul order terlebih dahulu.");
      releaseOrderLock();
      return;
    }

    if (cleanType && targetAccounts.length > 1) {
      const hasTypeMismatch = targetAccounts.some((accName) => {
        const types = getAccountTypes(accName);
        if (types.length === 0) return false;
        return !types.some((t) => t.toLowerCase() === cleanType.toLowerCase());
      });
      if (hasTypeMismatch) {
        alert("Semua akun yang dipilih harus mendukung jenis konten yang sama.");
        releaseOrderLock();
        return;
      }
    }

    const rawCount = Number(typeof batchCount !== "undefined" ? batchCount : 1);
    const totalBatch = Number.isFinite(rawCount)
      ? Math.min(20, Math.max(1, Math.floor(rawCount)))
      : 1;
    const batchGroupId = totalBatch > 1 || targetAccounts.length > 1 ? "BATCH-" + Date.now() : "";
    const createdOrders = [];

    try {
      for (let accIdx = 0; accIdx < targetAccounts.length; accIdx += 1) {
        const accName = targetAccounts[accIdx];
        const foundAcc = findAccountObj(accName);
        const accBrand = String(foundAcc?.brandName || fallbackSingle || accName).trim();
        const cleanTitle = rawTitle || (accBrand ? accBrand + " - " + cleanType : "");
        const perAccountBatchId = totalBatch > 1 ? `BATCH-${Date.now()}-${accIdx + 1}` : "";
        const baseOrderId = `ORD-${Date.now()}-${accIdx + 1}`;

        for (let idx = 0; idx < totalBatch; idx += 1) {
          const itemNumber = idx + 1;
          const hasNumberedList = parsedTitles.length > 1;
          const numberedTitleForItem = hasNumberedList
            ? parsedTitles[idx] || parsedTitles[parsedTitles.length - 1] || cleanTitle
            : "";
          const itemTitle = hasNumberedList
            ? numberedTitleForItem
            : totalBatch > 1
            ? `[${itemNumber}/${totalBatch}] ${cleanTitle}`
            : cleanTitle;

          const itemOrder = {
            id: totalBatch > 1 ? `${baseOrderId}-${itemNumber}` : baseOrderId,
            batchId: perAccountBatchId,
            batchGroupId,
            batchIndex: totalBatch > 1 ? itemNumber : 1,
            batchTotal: totalBatch,
            title: itemTitle,
            baseTitle: cleanTitle,
            brand: accName,
            brandCategory: accBrand,
            contentCategory: cleanType,
            accountName: accName,
            platform: "TikTok",
            contentType: cleanType,
            type: cleanType,
            pillar: String(newPillar || "").trim(),
            yellowBasketType: newYellowBasket === "tanpa_keranjang" ? "tanpa_keranjang" : "dengan_keranjang",
            hasYellowBasket: newYellowBasket !== "tanpa_keranjang",
            brief: String(typeof newBrief !== "undefined" ? newBrief : "").trim(),
            rawFootageUrl: String(
              (newRawFootageByAccount && newRawFootageByAccount[accName]) ||
              (typeof newRawFootageUrl !== "undefined" ? newRawFootageUrl : "")
            ).trim(),
            storyboardUrl: String(newStoryboardUrl || "").trim(),
            referenceUrl: String(typeof newReferenceUrl !== "undefined" ? newReferenceUrl : "").trim(),
            deadline: String(typeof newDeadline !== "undefined" ? newDeadline : "").trim(),
            priority: String(typeof newPriority !== "undefined" && newPriority ? newPriority : "Normal").trim(),
            assignedEditor: String(typeof newAssignedEditor !== "undefined" ? newAssignedEditor : "").trim(),
            status: "Antrean",
            isPosted: false,
            requestedByUid: currentUser?.uid || currentUser?.id || "",
            requestedByEmail: String(currentUser?.email || "").trim().toLowerCase(),
            requestedBy: currentUser?.name || currentUser?.email || "Brand Manager",
            requestedByRole: currentUser?.role || "Brand Manager",
            createdAt: new Date().toISOString(),
          };

          if (import.meta.env.DEV && currentUser?.isDevPreview) {
            itemOrder.docId = itemOrder.id;
          } else if (typeof db !== "undefined" && typeof addDoc === "function" && typeof collection === "function") {
            const docRef = await addDoc(collection(db, "orders"), itemOrder);
            itemOrder.docId = docRef.id;
            if (import.meta.env.DEV) console.info("[CF_ORDER_SAVED] tersimpan ke Firestore orders:", docRef.id, itemOrder.id);
          }
          createdOrders.push(itemOrder);
        }
      }

      const newOrderItem = createdOrders[0] || null;
      if (!newOrderItem) return;

      if (import.meta.env.DEV && currentUser?.isDevPreview) {
        setOrders((prev) => [...createdOrders, ...(Array.isArray(prev) ? prev : [])]);
      } else {
        for (const createdItem of createdOrders) {
          await dispatchWorkflowWaNotifications({
            eventType: "order_created",
            order: createdItem,
            teamMembers: waRoutingMembersRef.current.length ? waRoutingMembersRef.current : (typeof teamUsers !== "undefined" ? teamUsers : []),
            actor: typeof currentUser !== "undefined" ? currentUser : {},
            note: createdItem.brief || "",
            sendFn: sendWorkflowWaViaApi,
          });
        }
      }

      if (typeof setNewTitle === "function") setNewTitle("");
      setSelectedOrderAccounts([]);
      if (typeof setBatchCount === "function") setBatchCount(1);
      if (typeof setNewContentType === "function") setNewContentType("");
      setNewPillar("");
      setNewYellowBasket("dengan_keranjang");
      if (typeof setNewBrief === "function") setNewBrief("");
      if (typeof setNewRawFootageUrl === "function") setNewRawFootageUrl("");
      setNewRawFootageByAccount({});
      setNewStoryboardUrl("");
      if (typeof setNewReferenceUrl === "function") setNewReferenceUrl("");
      // Tandai script Pra-Produksi sebagai sudah di-order SETELAH order berhasil dibuat
      const orderedScriptId = pendingOrderedScriptIdRef.current;
      if (orderedScriptId) {
        pendingOrderedScriptIdRef.current = null;
        const nowMs = Date.now();
        if (import.meta.env.DEV && currentUser?.isDevPreview) {
          setPreProductionScripts((prev) =>
            (Array.isArray(prev) ? prev : []).map((s) =>
              String(s.docId || s.id) === orderedScriptId
                ? { ...s, isOrdered: true, orderedAtMs: nowMs, updatedAtMs: nowMs }
                : s
            )
          );
        } else if (typeof db !== "undefined" && typeof doc === "function" && typeof updateDoc === "function") {
          updateDoc(doc(db, "preProductionScripts", orderedScriptId), {
            isOrdered: true,
            orderedAtMs: nowMs,
            updatedAtMs: nowMs,
          }).catch(() => {});
        }
      }
      if (typeof setIsNewOrderOpen === "function") setIsNewOrderOpen(false);
    } catch (err) {
      console.error("[CF_ORDER_ERR] Gagal mengirim order video:", { code: err?.code, message: err?.message, err });
      alert(err?.message || "Gagal mengirim order video.");
    } finally {
      releaseOrderLock();
    }
  };

  const handleCreateFashtrackOrder = async (e) => {
    if (isAuditor) {
      if (e && typeof e.preventDefault === "function") e.preventDefault();
      triggerAuditorLockToast();
      return;
    }
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
    if (typeof window !== "undefined") {
      if (window.__cfCreatingOrder) return;
      window.__cfCreatingOrder = true;
    }
    const releaseOrderLock = () => {
      if (typeof window !== "undefined") window.__cfCreatingOrder = false;
    };

    const cleanBrand = String(typeof ftBrand !== "undefined" ? ftBrand : "").trim();
    const cleanTitle = String(typeof ftTitle !== "undefined" ? ftTitle : "").trim();
    const cleanReferenceUrl = String(typeof ftReferenceUrl !== "undefined" ? ftReferenceUrl : "").trim();
    const cleanBrief = String(typeof ftBrief !== "undefined" ? ftBrief : "").trim();
    const cleanVideoUrl = String(typeof ftVideoUrl !== "undefined" ? ftVideoUrl : "").trim();
    const cleanPostingDate = String(typeof ftPostingDate !== "undefined" ? ftPostingDate : "").trim();
    const cleanPostingTime = String(typeof ftPostingTime !== "undefined" ? ftPostingTime : "").trim();
    const cleanCaption = String(typeof ftCaption !== "undefined" ? ftCaption : "").trim();
    const cleanContentType = String(typeof ftContentType !== "undefined" ? ftContentType : "").trim();
    const cleanYellowBasket = String(typeof ftYellowBasket !== "undefined" ? ftYellowBasket : "dengan_keranjang").trim();
    const cleanPillar = String(typeof ftPillar !== "undefined" ? ftPillar : "").trim();
    const targetFtAccounts =
      Array.isArray(ftSelectedAccounts) && ftSelectedAccounts.length > 0
        ? ftSelectedAccounts.map((a) => String(a || "").trim()).filter(Boolean)
        : cleanBrand
        ? [cleanBrand]
        : [];

    if (targetFtAccounts.length === 0 || !cleanTitle) {
      alert("Isi akun TikTok/brand dan judul konten terlebih dahulu.");
      releaseOrderLock();
      return;
    }

    // Jika "acc BM" dicentang, lewati kurasi BM dan langsung Siap Posting.
    // Jika tidak, harus melewati kurasi BM dulu (status Kurasi BM).
    const initialStatus = ftAccBm ? ORDER_STATUSES.READY_TO_POST : ORDER_STATUSES.BM_CURATION;
    const batchGroupId = targetFtAccounts.length > 1 ? `FT-BATCH-${Date.now()}` : "";

    try {
      for (let i = 0; i < targetFtAccounts.length; i += 1) {
        const accName = targetFtAccounts[i];
        const accVideoUrl = String(ftVideoByAccount?.[accName] || cleanVideoUrl).trim();
        const baseOrderId = `FT-${Date.now()}-${i + 1}`;
        const itemOrder = {
          id: baseOrderId,
          batchId: "",
          batchGroupId,
          batchIndex: i + 1,
          batchTotal: targetFtAccounts.length,
          title: cleanTitle,
          baseTitle: cleanTitle,
          brand: accName,
          brandCategory: accName,
          contentCategory: cleanContentType,
          accountName: accName,
          platform: "TikTok",
          pillar: cleanPillar,
          type: cleanContentType,
          yellowBasketType: cleanYellowBasket,
          hasYellowBasket: cleanYellowBasket === "dengan_keranjang",
          brief: cleanBrief,
          videoUrl: accVideoUrl,
          referenceUrl: cleanReferenceUrl,
          postingDate: cleanPostingDate,
          scheduleDate: cleanPostingDate,
          scheduledDate: cleanPostingDate,
          scheduleTime: cleanPostingTime,
          scheduledTime: cleanPostingTime,
          caption: cleanCaption,
          scheduledCaption: cleanCaption,
          postCaption: cleanCaption,
          contentType: cleanContentType,
          assignedEditor: "",
          status: initialStatus,
          isPosted: false,
          requestedByUid: currentUser?.uid || currentUser?.id || "",
          requestedByEmail: String(currentUser?.email || "").trim().toLowerCase(),
          requestedBy: currentUser?.name || currentUser?.email || "Team Produksi",
          requestedByRole: currentUser?.role || WORKFLOW_ROLES.PRODUCTION,
          isFashtrack: true,
          fashtrackAccBm: Boolean(ftAccBm),
          createdAt: new Date().toISOString(),
        };

        if (import.meta.env.DEV && currentUser?.isDevPreview) {
          itemOrder.docId = `dev-${baseOrderId}`;
          setOrders((prev) => [itemOrder, ...(Array.isArray(prev) ? prev : [])]);
        } else if (typeof db !== "undefined" && typeof addDoc === "function" && typeof collection === "function") {
          const docRef = await addDoc(collection(db, "orders"), itemOrder);
          itemOrder.docId = docRef.id;
          if (import.meta.env.DEV) console.info("[CF_FASTTRACK_SAVED] tersimpan ke Firestore orders:", docRef.id, itemOrder.id);
        }

        if (!(import.meta.env.DEV && currentUser?.isDevPreview)) {
          await dispatchWorkflowWaNotifications({
            eventType: "order_created",
            order: itemOrder,
            teamMembers: waRoutingMembersRef.current.length ? waRoutingMembersRef.current : (typeof teamUsers !== "undefined" ? teamUsers : []),
            actor: typeof currentUser !== "undefined" ? currentUser : {},
            note: cleanBrief || "",
            sendFn: sendWorkflowWaViaApi,
          });
        }
      }

      setFtBrand("");
      setFtTitle("");
      setFtReferenceUrl("");
      setFtBrief("");
      setFtVideoUrl("");
      setFtPostingDate("");
      setFtPostingTime("");
      setFtCaption("");
      setFtPillar("");
      setFtContentType("");
      setFtSelectedAccounts([]);
      setFtVideoByAccount({});
      setFtYellowBasket("dengan_keranjang");
      setFtAccBm(false);
      setIsFashtrackOpen(false);
    } catch (err) {
      console.error("[CF_FASTTRACK_ERR] Gagal simpan Fashtrack Konten:", { code: err?.code, message: err?.message, err });
      alert(err?.message || "Gagal menyimpan Fashtrack Konten.");
    } finally {
      releaseOrderLock();
    }
  };

  const handleOrderStatusTransition = async (orderObj, nextStatus, extraFields = {}) => {
    if (!orderObj || !nextStatus) return;
    const normalizedNext =
      nextStatus === "Review"
        ? ORDER_STATUSES.BM_CURATION
        : nextStatus === "Selesai"
        ? ORDER_STATUSES.POSTED
        : nextStatus;
    const actorRole = typeof currentUser !== "undefined" ? currentUser?.role : "";
    const check = validateOrderTransition({
      actorRole,
      currentStatus: orderObj.status,
      nextStatus: normalizedNext,
      payload: { ...orderObj, ...extraFields },
    });
    if (!check.ok && actorRole) {
      alert(check.reason);
      return;
    }
    const targetId = orderObj.docId || orderObj.id;
    const isBmReviewAction =
      normalizedNext === ORDER_STATUSES.REVISION ||
      normalizedNext === ORDER_STATUSES.READY_TO_POST;
    const reviewerFields = isBmReviewAction
      ? {
          reviewedBy: currentUser?.name || currentUser?.email || "",
          reviewedByUid: currentUser?.uid || currentUser?.id || "",
          reviewedByEmail: String(currentUser?.email || "").trim().toLowerCase(),
          curatedAt: new Date().toISOString(),
        }
      : {};
    const finalPayload = {
      ...extraFields,
      ...reviewerFields,
      status: normalizedNext,
      updatedAt: new Date().toISOString(),
    };
    try {
      if (
        typeof db !== "undefined" &&
        typeof doc === "function" &&
        typeof updateDoc === "function" &&
        targetId
      ) {
        await updateDoc(doc(db, "orders", String(targetId)), finalPayload);
      }
      if (typeof setOrders === "function") {
        setOrders((prev) =>
          (Array.isArray(prev) ? prev : []).map((item) => {
            const match =
              (orderObj.docId && item.docId === orderObj.docId) ||
              (orderObj.id && item.id === orderObj.id);
            return match ? { ...item, ...finalPayload } : item;
          })
        );
      }

      const prevStatus = String(orderObj?.status || "").trim();
      let waEventType = "";
      if (normalizedNext === ORDER_STATUSES.IN_PROGRESS) {
        waEventType = "work_started";
      } else if (normalizedNext === ORDER_STATUSES.BM_CURATION) {
        waEventType =
          prevStatus === ORDER_STATUSES.REVISION
            ? "revision_completed"
            : "ready_for_review";
      } else if (normalizedNext === ORDER_STATUSES.REVISION) {
        waEventType = "revision_requested";
      } else if (normalizedNext === ORDER_STATUSES.READY_TO_POST) {
        waEventType = "ready_to_post";
      } else if (normalizedNext === ORDER_STATUSES.POSTED) {
        waEventType = "posted_completed";
      }

      if (waEventType) {
        const mergedOrder = { ...orderObj, ...finalPayload };
        const membersList = waRoutingMembersRef.current.length
          ? waRoutingMembersRef.current
          : typeof teamUsers !== "undefined"
          ? teamUsers
          : [];
        const actorObj = typeof currentUser !== "undefined" ? currentUser : {};
        await dispatchWorkflowWaNotifications({
          eventType: waEventType,
          order: mergedOrder,
          teamMembers: membersList,
          actor: actorObj,
          videoUrl:
            finalPayload.videoUrl ||
            finalPayload.previewUrl ||
            mergedOrder.videoUrl ||
            "",
          note:
            finalPayload.revisionNote ||
            finalPayload.note ||
            mergedOrder.revisionNote ||
            mergedOrder.brief ||
            "",
          postUrl:
            finalPayload.postUrl ||
            finalPayload.publishedUrl ||
            mergedOrder.postUrl ||
            "",
          sendFn: sendWorkflowWaViaApi,
        });
    }
    } catch (err) {
      console.error("Gagal memperbarui status order:", err);
      alert(err?.message || "Gagal memperbarui status order.");
    }
  };


  const handleEditorStartWork = async () => {
    const target = typeof selectedOrder !== "undefined" ? selectedOrder : null;
    if (!target) return;
    const editorLabel = String(currentUser?.name || currentUser?.email || "Video Editor").trim();
    const editorEmailVal = String(currentUser?.email || "").trim().toLowerCase();
    const editorUidVal = String(currentUser?.uid || currentUser?.id || "").trim();
    const isReworkSubmission = String(target?.status || "").trim() === "Revisi";
    const nextStatus = "Sedang Dikerjakan";
    const claimPayload = {
      editorName: editorLabel,
      assignedEditor: editorLabel,
      assignedEditorEmail: editorEmailVal,
      assignedEditorUid: editorUidVal,
      claimedBy: editorLabel,
      claimedByEmail: editorEmailVal,
      claimedByUid: editorUidVal,
    };
    if (typeof handleOrderStatusTransition === "function") {
      await handleOrderStatusTransition(target, nextStatus, claimPayload);
    }
  };

  const handleEditorSubmitVideo = async (e) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    const target = typeof selectedOrder !== "undefined" ? selectedOrder : null;
    if (!target) return;
    const cleanUrl = String(typeof editorVideoUrl !== "undefined" ? editorVideoUrl : "").trim();
    if (!cleanUrl) {
      alert("Masukkan link video hasil edit (MP4) terlebih dahulu.");
      return;
    }
    const editorLabel = String(currentUser?.name || currentUser?.email || "Video Editor").trim();
    const editorEmailVal = String(currentUser?.email || "").trim().toLowerCase();
    const editorUidVal = String(currentUser?.uid || currentUser?.id || "").trim();
    if (typeof handleOrderStatusTransition === "function") {
      await handleOrderStatusTransition(target, ORDER_STATUSES.BM_CURATION, {
        previewUrl: cleanUrl,
        videoUrl: cleanUrl,
        submittedBy: editorLabel,
        submittedAt: new Date().toISOString(),
        ...(!target?.editorName ? { editorName: editorLabel } : {}),
        ...(!target?.assignedEditor ? { assignedEditor: editorLabel } : {}),
        ...(!target?.assignedEditorEmail && editorEmailVal ? { assignedEditorEmail: editorEmailVal } : {}),
        ...(!target?.assignedEditorUid && editorUidVal ? { assignedEditorUid: editorUidVal } : {}),
      });
    }

    if (typeof setEditorVideoUrl === "function") setEditorVideoUrl("");
    if (typeof setShowEditorSubmitTab === "function") setShowEditorSubmitTab(false);
  };

  const handleReplaceEditorVideoLink = async (e) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    const target = typeof selectedOrder !== "undefined" ? selectedOrder : null;
    if (!target) return;
    if (isAuditor) {
      if (typeof showAuditorToast === "function") showAuditorToast("Mode Auditor tidak dapat mengubah link video.");
      return;
    }
    const cleanUrl = extractFirstValidUrl(replacementEditorUrl);
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      alert("Masukkan link Google Drive / video yang valid (diawali https://).");
      return;
    }
    const docId = String(target.docId || target.id || "").trim();
    if (!docId) return;
    setIsSavingReplacementLink(true);
    try {
      const editorLabel = String(currentUser?.name || currentUser?.email || "Video Editor").trim();
      const patch = {
        previewUrl: cleanUrl,
        videoUrl: cleanUrl,
        submittedBy: editorLabel,
        submittedAt: new Date().toISOString(),
        updatedAtMs: Date.now(),
      };
      if (import.meta.env.DEV && currentUser?.isDevPreview) {
        setOrders((prev) =>
          (Array.isArray(prev) ? prev : []).map((o) =>
            String(o.docId || o.id || "").trim() === docId ? { ...o, ...patch } : o
          )
        );
      } else if (typeof db !== "undefined" && typeof doc === "function" && typeof updateDoc === "function") {
        await updateDoc(doc(db, "orders", docId), patch);
      }
      setIsReplacingEditorLink(false);
      setReplacementEditorUrl("");
      if (typeof showSuccessToast === "function") {
        showSuccessToast("Link Google Drive / video hasil edit berhasil diperbarui.");
      }
    } catch (err) {
      console.error("Gagal mengganti link video:", err);
      alert("Gagal memperbarui link video. Coba lagi.");
    } finally {
      setIsSavingReplacementLink(false);
    }
  };

    if (authLoading) {
    return (
      <div
        className="min-h-screen text-slate-800 flex items-center justify-center p-4 sm:p-6"
        style={{
          backgroundImage:
            "linear-gradient(135deg, rgba(186, 230, 253, 0.48) 0%, rgba(248, 250, 252, 0.9) 50%, rgba(253, 230, 138, 0.45) 100%)",
        }}
      >
        <div className="w-full max-w-4xl rounded-3xl bg-white/90 backdrop-blur-md border border-sky-100/90 shadow-xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-3.5">
              <BrandLogo sizeClass="w-12 h-12" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                    CreativeFlow Studio
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/80">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-ping" />
                    Cloud Sync
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Menghubungkan sesi & antrean produksi video tim...
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs font-medium text-slate-600">
              <span className="w-4 h-4 rounded-full border-2 border-sky-600 border-t-transparent animate-spin" />
              <span>Memuat workspace</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 animate-pulse">
            <div className="h-24 rounded-2xl bg-slate-100/90 border border-slate-200/60 p-4 flex flex-col justify-between">
              <div className="h-3 w-20 rounded bg-slate-200" />
              <div className="h-6 w-12 rounded bg-slate-200" />
            </div>
            <div className="h-24 rounded-2xl bg-slate-100/90 border border-slate-200/60 p-4 flex flex-col justify-between">
              <div className="h-3 w-24 rounded bg-slate-200" />
              <div className="h-6 w-12 rounded bg-slate-200" />
            </div>
            <div className="h-24 rounded-2xl bg-slate-100/90 border border-slate-200/60 p-4 flex flex-col justify-between">
              <div className="h-3 w-20 rounded bg-slate-200" />
              <div className="h-6 w-12 rounded bg-slate-200" />
            </div>
          </div>

          <div className="space-y-2.5 animate-pulse">
            <div className="h-12 rounded-2xl bg-slate-100/80 border border-slate-200/50" />
            <div className="h-12 rounded-2xl bg-slate-100/70 border border-slate-200/50" />
            <div className="h-12 rounded-2xl bg-slate-100/60 border border-slate-200/50" />
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-dvh bg-gradient-to-br from-sky-50 via-white to-amber-50 text-slate-800 flex flex-col items-center justify-center px-4 py-10 overflow-y-auto" style={{ backgroundImage: "linear-gradient(135deg, rgba(186, 230, 253, 0.45) 0%, rgba(240, 249, 255, 0.75) 50%, rgba(253, 230, 138, 0.42) 100%)" }}>
        <div className="w-full max-w-5xl my-auto grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl border border-sky-100 shadow-xl overflow-hidden">
          <div className="lg:col-span-6 p-6 sm:p-8 md:p-10 bg-gradient-to-b from-sky-600 to-sky-700 text-white flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3">
                <BrandLogo sizeClass="w-14 h-14 sm:w-16 sm:h-16 shrink-0" />
                <div className="text-left min-w-0">
                  <h1 className="text-[22px] sm:text-[28px] font-bold tracking-tight leading-tight whitespace-nowrap">CreativeFlow Studio</h1>
                  <p className="text-amber-200 text-[11px] sm:text-sm font-medium leading-snug mt-0.5">Portal Order & Antrean Edit Video Sosial Media Tim</p>
                </div>
              </div>

              <div className="hidden lg:block mt-8 space-y-2.5 text-xs text-sky-100/90">
                <div className="flex items-center gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                  <span>Pantau order konten dari brief hingga siap tayang</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                  <span>Kalender jadwal posting & notifikasi tim via WhatsApp</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                  <span>Kolaborasi real-time antar produksi, editor, dan publisher</span>
                </div>
              </div>
            </div>
            <div className="mt-6 sm:mt-8 pt-3.5 sm:pt-4 border-t border-white/15 text-[9px] sm:text-xs text-sky-100 flex flex-nowrap items-center gap-1 sm:gap-1.5 whitespace-nowrap">
              <span className="opacity-90 shrink-0">Role:</span>
              {["Brand Manager", "Team Produksi", "Editor", "Publisher"].map((role) => (
                <span key={role} className="px-1.5 sm:px-2 py-0.5 rounded-md bg-white/10 text-amber-300 font-semibold shrink-0">
                  {role}
                </span>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 p-8 md:p-10 flex flex-col justify-center">
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl w-full mb-6">
              <button type="button" onClick={() => { setAuthMode("login"); setAuthError(""); }} className={"w-full px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-150 cursor-pointer " + (authMode === "login" ? "bg-white text-sky-700 shadow-xs" : "text-slate-600 hover:text-slate-800")}>Masuk</button>
              <button type="button" onClick={() => { setAuthMode("register"); setAuthError(""); }} className={"w-full px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-150 cursor-pointer " + (authMode === "register" ? "bg-white text-sky-700 shadow-xs" : "text-slate-600 hover:text-slate-800")}>Daftar Akun Tim</button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />{authError}
              </div>
            )}

            {authMode === "login" ? (
              <>
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Tim</label>
                  <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} placeholder="nama@creativeflow.id" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kata Sandi</label>
                  <div className="relative">
                    <input type={showPassword ? "text" : "password"} required value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="••••••••" className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm" />
                    <button type="button" onClick={() => setShowPassword((prev) => !prev)} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer" title={showPassword ? "Sembunyikan kata sandi" : "Intip kata sandi"}>
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setShowResetForm((prev) => !prev);
                      setResetEmail(loginEmail);
                      setResetError("");
                      setResetMessage("");
                    }}
                    className="text-xs font-semibold text-sky-700 hover:text-sky-900 underline cursor-pointer"
                  >
                    Lupa kata sandi?
                  </button>
                </div>

                <button type="submit" disabled={submittingAuth} className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-semibold text-sm transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm">
                  {submittingAuth ? "Memproses..." : "Masuk ke CreativeFlow Studio"}
                </button>
              </form>

              {showResetForm && (
                <form onSubmit={handleSendPasswordReset} className="mt-4 p-4 rounded-2xl bg-sky-50/80 border border-sky-200 space-y-3">
                  <div className="text-xs font-bold text-slate-800">Reset Kata Sandi via Email</div>
                  <p className="text-[11px] text-slate-600">Masukkan email akun tim kamu. Kami akan mengirimkan tautan untuk mengatur ulang kata sandi.</p>
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="nama@creativeflow.id"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                  {resetError && (
                    <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                      {resetError}
                    </div>
                  )}
                  {resetMessage && (
                    <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
                      {resetMessage}
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowResetForm(false)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Tutup
                    </button>
                    <button
                      type="submit"
                      disabled={sendingReset}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                    >
                      {sendingReset ? "Mengirim..." : "Kirim Link Reset"}
                    </button>
                  </div>
                </form>
              )}
              </>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                  <input type="text" required value={regName} onChange={(e) => setRegName(e.target.value)} placeholder="Contoh: Sinta Maharani" className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                    <input type="email" required value={regEmail} onChange={(e) => setRegEmail(e.target.value)} placeholder="sinta@creativeflow.id" className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif</label>
                    <input type="tel" required value={regWhatsapp} onChange={(e) => setRegWhatsapp(e.target.value)} placeholder="081234567890" className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Role Tim</label>
                    <select value={regRole} onChange={(e) => setRegRole(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                      {ROLES.filter((r) => r !== WORKFLOW_ROLES.SOCIAL_MEDIA_MANAGER).map((r) => <option key={r} value={r}>{getRoleLabel(r)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Kata Sandi</label>
                    <div className="relative">
                      <input type={showPassword ? "text" : "password"} required value={regPassword} onChange={(e) => setRegPassword(e.target.value)} placeholder="Minimal 6 karakter" className="w-full pl-3.5 pr-10 py-2 rounded-xl border border-slate-200 text-sm" />
                      <button type="button" onClick={() => setShowPassword((prev) => !prev)} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer" title={showPassword ? "Sembunyikan kata sandi" : "Intip kata sandi"}>
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
                <button type="submit" disabled={submittingAuth} className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm">
                  {submittingAuth ? "Memproses..." : "Daftar"}
                </button>
              </form>
            )}

            {import.meta.env.DEV && (
              <div className="mt-5 pt-4 border-t border-slate-200/80">
                <div className="text-[11px] font-semibold text-slate-500 mb-2">
                  Mode Preview Dev (Tanpa Login)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {DEV_PREVIEW_ROLES.map((item) => (
                    <button
                      key={item.role}
                      type="button"
                      onClick={() => enterDevPreview(item.role)}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-[11px] font-semibold text-slate-700 hover:text-sky-700 transition cursor-pointer truncate"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const handleDeleteVideoOrder = (order) => {
    if (isAuditor) {
      triggerAuditorLockToast();
      return;
    }
    if (!order) return;
    if (typeof setPendingDeleteOrder === "function") {
      setPendingDeleteOrder(order);
    }
  };

  const confirmDeleteVideoOrder = async () => {
    const target = pendingDeleteOrder;
    if (!target) return;
    const targetDocId = String(target.docId || target.id || "").trim();
    const orderCode = String(target.id || "").trim().toLowerCase();
    const orderTitle = String(target.title || "").trim().toLowerCase();
    const candidateIds = new Set(
      [targetDocId, target.docId, target.id]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter(Boolean)
    );

    const isOrderRelatedWaLog = (data = {}) => {
      const refIds = [
        data?.orderId,
        data?.orderDocId,
        data?.orderCode,
        data?.orderNumber,
      ]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter(Boolean);
      if (refIds.some((rid) => candidateIds.has(rid))) return true;

      const msgLower = String(data?.message || "").toLowerCase();
      if (!msgLower) return false;
      if (orderCode && msgLower.includes(orderCode)) return true;
      if (orderTitle && orderTitle.length >= 4 && msgLower.includes(orderTitle)) return true;
      return false;
    };

    if (typeof setIsDeletingOrder === "function") setIsDeletingOrder(true);
    try {
      if (targetDocId && typeof db !== "undefined" && db) {
        await deleteDoc(doc(db, "orders", targetDocId));

        try {
          if (typeof getDocs === "function" && typeof collection === "function") {
            const waSnap = await getDocs(collection(db, "waLogs"));
            const deletePromises = [];
            waSnap.forEach((logSnap) => {
              const logData = logSnap.data() || {};
              if (isOrderRelatedWaLog(logData)) {
                deletePromises.push(deleteDoc(doc(db, "waLogs", logSnap.id)));
              }
            });
            if (deletePromises.length > 0) {
              await Promise.allSettled(deletePromises);
            }
          }
        } catch (logErr) {
          console.warn("Pembersihan waLogs terkait orderan melewati kendala:", logErr?.message || logErr);
        }
      }

      if (typeof setWaLogs === "function") {
        setWaLogs((prev) => {
          const next = (Array.isArray(prev) ? prev : []).filter((item) => !isOrderRelatedWaLog(item));
          if (typeof currentUser !== "undefined" && currentUser && typeof saveAccountWaStorage === "function") {
            try {
              saveAccountWaStorage("cf_wa_logs", currentUser, next);
            } catch {}
          }
          return next;
        });
      }

      if (typeof setOrders === "function") {
        setOrders((prev) =>
          (Array.isArray(prev) ? prev : []).filter(
            (item) => String(item?.docId || item?.id || "").trim() !== targetDocId
          )
        );
      }
      if (typeof setPendingDeleteOrder === "function") setPendingDeleteOrder(null);
      if (typeof setSelectedOrderId === "function") {
        setSelectedOrderId((curr) => (String(curr || "").trim() === targetDocId ? null : curr));
      }
    } catch (err) {
      console.error("Gagal menghapus orderan video:", err);
      alert(err?.message || "Gagal menghapus orderan video.");
    } finally {
      if (typeof setIsDeletingOrder === "function") setIsDeletingOrder(false);
    }
  };

  return (
    <div
      className="min-h-screen text-slate-800 overflow-x-clip"
      style={{
        backgroundImage:
          "linear-gradient(135deg, rgba(186, 230, 253, 0.48) 0%, rgba(248, 250, 252, 0.9) 50%, rgba(253, 230, 138, 0.45) 100%)",
        backgroundAttachment: "scroll",
        backgroundSize: "100% 100%",
        backgroundRepeat: "no-repeat"
      }}
    >
      {successToastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[125] px-4 py-2.5 rounded-2xl bg-emerald-600/95 text-white text-xs font-bold shadow-xl border border-emerald-300/50 flex items-center gap-2 backdrop-blur-md">
          <CheckCircle2 className="w-4 h-4 text-emerald-100 shrink-0" />
          <span>{successToastMsg}</span>
        </div>
      )}
      {auditorToastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-2xl bg-slate-900/95 text-white text-xs font-bold shadow-xl border border-white/15 flex items-center gap-2 backdrop-blur-md">
          <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{auditorToastMsg}</span>
        </div>
      )}
      <AppDownloadPromoModal />
      {orderStoryboardZoomUrl &&
        typeof document !== "undefined" &&
        createPortal(
          <StoryboardLightbox
            src={orderStoryboardZoomUrl}
            title={selectedOrder?.title}
            onClose={() => setOrderStoryboardZoomUrl("")}
          />,
          document.body
        )}

      {import.meta.env.DEV && devPreviewRole && (
        <div className="bg-slate-900 text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-bold text-[10px] tracking-wide uppercase">
              Dev Preview
            </span>
            {DEV_PREVIEW_ROLES.map((item) => {
              const active = devPreviewRole === item.role;
              return (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => enterDevPreview(item.role)}
                  className={
                    "px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer " +
                    (active
                      ? "bg-sky-500 text-white shadow-xs"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white")
                  }
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={exitDevPreview}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold transition cursor-pointer"
          >
            Keluar Preview
          </button>
        </div>
      )}
      <div className="w-full max-w-none py-3 pb-24 lg:pb-3 px-3 lg:pl-0 lg:pr-3 flex flex-col lg:flex-row lg:items-start gap-3 lg:gap-0 overflow-x-clip">
        {/* Compact Mobile/Tablet Top Bar (desktop uses sticky left sidebar) */}
        <header className="lg:hidden sticky top-2.5 z-30 flex items-center justify-between gap-3 rounded-2xl bg-white/85 backdrop-blur-md border border-white/90 shadow-sm px-3 py-2 w-full">
          <div className="flex items-center gap-2 min-w-0">
            <BrandLogo sizeClass="w-8 h-8 aspect-square shrink-0" />
            <div className="min-w-0">
              <span className="block text-sm font-extrabold text-slate-900 leading-tight truncate">
                CreativeFlow Studio
              </span>
              <span className="block text-[10px] font-medium text-slate-500 leading-tight truncate">
                {getRoleLabel(currentUser?.role)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleOpenProfileModal}
            className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs overflow-hidden border border-white/80 shadow-xs shrink-0 cursor-pointer"
            title="Profil Setting"
          >
            {displayUserPhoto ? (
              <img src={displayUserPhoto} alt={resolvedUserName} className="w-full h-full object-cover" />
            ) : (
              String(resolvedUserName || "U").charAt(0).toUpperCase()
            )}
          </button>
        </header>

        <aside className={`hidden lg:flex w-full lg:w-[16.666667%] lg:shrink-0 min-w-0 rounded-2xl lg:rounded-l-none bg-white border border-sky-100/90 shadow-sm p-3 flex-col justify-between gap-2 lg:sticky lg:top-3 lg:self-start ${import.meta.env.DEV && devPreviewRole ? "lg:h-[calc(100vh_-_4.25rem)]" : "lg:h-[calc(100vh_-_1.5rem)]"} lg:overflow-y-auto`}>
            <div className="flex flex-col gap-2">
              <div className="@container flex items-center justify-center gap-2.5 py-1 pb-2.5 border-b border-amber-300/80 w-full min-w-0">
                <div className="w-[clamp(2.75rem,24cqw,3.65rem)] shrink-0 flex items-center justify-center">
                  <BrandLogo sizeClass="w-full h-full aspect-square" />
                </div>
                <div className="min-w-0 flex flex-col justify-center text-left">
                  <span
                    style={{ fontSize: "clamp(0.85rem, 6.9cqw, 1.2rem)" }}
                    className="block w-full font-bold leading-tight tracking-tight text-slate-900 break-words"
                  >
                    CreativeFlow Studio
                  </span>
                  <p
                    style={{ fontSize: "clamp(0.40rem, 3.22cqw, 0.56rem)" }}
                    className="block w-full font-medium leading-tight text-slate-500 mt-0.5 break-words"
                  >
                    Portal Order & Antrean Edit
                  </p>
                </div>
              </div>

              {!isTalent && (() => {
                const ordersList = Array.isArray(orders) ? orders : [];
                const roleKey = normalizeWorkflowRole(currentUser?.role);
                const isEditorRole = roleKey === WORKFLOW_ROLES.EDITOR;
                const isPublisherRole = roleKey === WORKFLOW_ROLES.PUBLISHER;
                const isCuratorRole =
                  isBrandManager || roleKey === WORKFLOW_ROLES.SOCIAL_MEDIA_MANAGER;

                let editorTodoCount = 0;
                let editorRevisionCount = 0;
                let curateCount = 0;
                let readyPostCount = 0;

                if (isEditorRole) {
                  ordersList.forEach((o) => {
                    if (!isOrderVisibleToCurrentEditor(o, currentUser)) return;
                    const st = String(o?.status || "").trim();
                    if (st === ORDER_STATUSES.REVISION) {
                      editorRevisionCount += 1;
                    } else if (st === ORDER_STATUSES.QUEUE || st === ORDER_STATUSES.IN_PROGRESS) {
                      editorTodoCount += 1;
                    }
                  });
                } else if (isCuratorRole) {
                  curateCount = ordersList.filter((o) => {
                    const st = String(o?.status || "").trim();
                    return st === ORDER_STATUSES.BM_CURATION || st === "Review";
                  }).length;
                } else if (isPublisherRole) {
                  readyPostCount = ordersList.filter((o) => isOrderReadyToPostStatus(o)).length;
                }

                return (
                  <button
                    type="button"
                    onClick={() => setActiveLeftNav("dashboard")}
                    className={`relative w-full px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 ${ activeLeftNav === "dashboard" ? "bg-slate-900 hover:bg-slate-800 text-white shadow-2xs hover:shadow-sm" : "bg-slate-100/90 hover:bg-slate-200/90 text-slate-800 border border-slate-200/80 hover:shadow-2xs" } inline-flex items-center justify-center text-center`}
                  >
                    <span>Dashboard</span>
                    {isEditorRole && (editorRevisionCount > 0 || editorTodoCount > 0) && (
                      <span className="absolute -top-2 -right-1 flex items-center gap-1">
                        {editorRevisionCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-extrabold shadow-xs border border-white whitespace-nowrap leading-none">
                            {editorRevisionCount} Revisi
                          </span>
                        )}
                        {editorTodoCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-extrabold shadow-xs border border-white whitespace-nowrap leading-none">
                            {editorTodoCount} Perlu Edit
                          </span>
                        )}
                      </span>
                    )}
                    {isCuratorRole && curateCount > 0 && (
                      <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-extrabold shadow-xs border border-white whitespace-nowrap leading-none">
                        {curateCount} Perlu Kurasi
                      </span>
                    )}
                    {isPublisherRole && readyPostCount > 0 && (
                      <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-extrabold shadow-xs border border-white whitespace-nowrap leading-none">
                        {readyPostCount} Siap Posting
                      </span>
                    )}
                  </button>
                );
              })()}

              {!isTalent && (() => {
                const scriptsList = Array.isArray(preProductionScripts) ? preProductionScripts : [];
                const readyTakeCount = scriptsList.filter((s) => s.status === SCRIPT_STATUSES.APPROVED_SHOOT).length;
                const revisionCount = scriptsList.filter((s) => s.status === SCRIPT_STATUSES.REVISION).length;
                const isProdRole = normalizeWorkflowRole(currentUser?.role) === WORKFLOW_ROLES.PRODUCTION;

                return (
                  <button
                    type="button"
                    onClick={() => setActiveLeftNav("preproduction")}
                    className={`relative w-full px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 ${ activeLeftNav === "preproduction" ? "bg-slate-900 hover:bg-slate-800 text-white shadow-2xs hover:shadow-sm" : "bg-slate-100/90 hover:bg-slate-200/90 text-slate-800 border border-slate-200/80 hover:shadow-2xs" } inline-flex items-center justify-center text-center`}
                  >
                    <span>Pra-Produksi</span>
                    {isBrandManager && readyTakeCount > 0 && (
                      <span className="absolute -top-2 -right-1 px-1.5 py-0.5 rounded-full bg-sky-500 text-white text-[9px] font-extrabold shadow-xs border border-white whitespace-nowrap leading-none">
                        {readyTakeCount} Siap Produksi
                      </span>
                    )}
                    {!isBrandManager && isProdRole && (revisionCount > 0 || readyTakeCount > 0) && (
                      <span className="absolute -top-2 -right-1 flex items-center gap-1">
                        {revisionCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-extrabold shadow-xs border border-white whitespace-nowrap leading-none">
                            {revisionCount} Revisi
                          </span>
                        )}
                        {readyTakeCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-extrabold shadow-xs border border-white whitespace-nowrap leading-none">
                            {readyTakeCount} Siap Take
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                );
              })()}

              {(isTalent || canReviewTalent) && (() => {
                const pendingTalentCount = (Array.isArray(talentSubmissions) ? talentSubmissions : []).filter((t) =>
                  isTalent
                    ? t.status === TALENT_SUBMISSION_STATUSES.ASSIGNED || t.status === TALENT_SUBMISSION_STATUSES.REVISION
                    : t.status === TALENT_SUBMISSION_STATUSES.REVIEW
                ).length;
                return (
                  <button
                    type="button"
                    onClick={() => setActiveLeftNav("talent")}
                    className={`relative w-full px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 ${ activeLeftNav === "talent" ? "bg-slate-900 hover:bg-slate-800 text-white shadow-2xs hover:shadow-sm" : "bg-slate-100/90 hover:bg-slate-200/90 text-slate-800 border border-slate-200/80 hover:shadow-2xs" } inline-flex items-center justify-center text-center`}
                  >
                    <span>{isTalent ? "Tugas Talent" : "Talent (Review)"}</span>
                    {pendingTalentCount > 0 && (
                      <span className={`absolute -top-2 right-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-black shadow-sm border ${isTalent ? "bg-sky-500 text-white border-sky-300" : "bg-amber-400 text-slate-950 border-amber-200"}`}>
                        {pendingTalentCount} {isTalent ? "Tugas" : "Review"}
                      </span>
                    )}
                  </button>
                );
              })()}

              {!isTalent && (
              <button
                type="button"
                onClick={() => setActiveLeftNav("analytics")}
                className={`w-full px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 ${ activeLeftNav === "analytics" ? "bg-slate-900 hover:bg-slate-800 text-white shadow-2xs hover:shadow-sm" : "bg-slate-100/90 hover:bg-slate-200/90 text-slate-800 border border-slate-200/80 hover:shadow-2xs" } inline-flex items-center justify-center text-center`}
              >
                Analytic Performa
              </button>
              )}

              {!isTalent && (
              <>
              <div className="border-t border-amber-300/80 my-0.5" />

              <button
                type="button"
                onClick={() => setActiveLeftNav("tiktok_profile")}
                className={`w-full px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 ${ activeLeftNav === "tiktok_profile" ? "bg-slate-900 hover:bg-slate-800 text-white shadow-2xs hover:shadow-sm" : "bg-slate-100/90 hover:bg-slate-200/90 text-slate-800 border border-slate-200/80 hover:shadow-2xs" } inline-flex items-center justify-center text-center`}
              >
                Profil TikTok
              </button>

              <button
                type="button"
                onClick={() => setActiveLeftNav("tiktok_growth")}
                className={`w-full px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 ${ activeLeftNav === "tiktok_growth" ? "bg-slate-900 hover:bg-slate-800 text-white shadow-2xs hover:shadow-sm" : "bg-slate-100/90 hover:bg-slate-200/90 text-slate-800 border border-slate-200/80 hover:shadow-2xs" } inline-flex items-center justify-center text-center`}
              >
                Account Growth
              </button>

              <div className="border-t border-amber-300/80 my-0.5" />

              <button
                type="button"
                onClick={() => setActiveLeftNav("team")}
                className={`w-full px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer hover:-translate-y-0.5 active:translate-y-0 ${ activeLeftNav === "team" ? "bg-slate-900 hover:bg-slate-800 text-white shadow-2xs hover:shadow-sm" : "bg-slate-100/90 hover:bg-slate-200/90 text-slate-800 border border-slate-200/80 hover:shadow-2xs" } inline-flex items-center justify-center text-center`}
              >
                Anggota Tim
              </button>
              </>
              )}
            </div>

            <div
              className="mt-auto pt-2 space-y-2 transition-all duration-200 pb-1"
            >
              <div className="w-full pt-1 pb-0.5 hidden md:flex items-center justify-center overflow-visible">
                <ScheduledCatWidget />
              </div>
              <div className="rounded-xl bg-white/85 border border-slate-200/70 p-2.5 space-y-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  {displayUserPhoto ? (
                    <img
                      src={displayUserPhoto}
                      alt={displayUserName}
                      className="w-9 h-9 rounded-full object-cover border border-sky-200 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-sky-100 border border-sky-200 text-sky-800 font-bold text-xs flex items-center justify-center shrink-0">
                      {String(displayUserName).trim().charAt(0).toUpperCase() || "U"}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                      <p
                        title={displayUserName}
                        className="font-bold text-slate-900 text-xs break-words leading-snug"
                      >
                        {displayUserName}
                      </p>
                      <span className="px-1.5 py-0.5 rounded-md border border-emerald-500 bg-emerald-50 text-[10px] font-bold text-emerald-700 shrink-0 leading-none">
                        {resolvedUserRole}
                      </span>
                    </div>
                    {displayUserEmail && (
                      <p
                        title={displayUserEmail}
                        className="text-slate-500 text-[10.5px] truncate leading-tight mt-0.5"
                      >
                        {displayUserEmail}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              <button
                ref={profileBtnRef}
                type="button"
                onClick={handleOpenProfileModal}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold leading-normal transition-all cursor-pointer bg-slate-900 hover:bg-slate-800 text-white shadow-2xs duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
              >
                <span>Profil Setting</span>
              </button>
              {!isProfileModalOpen && (
                <button
                  type="button"
                  onClick={() => setIsLogoutConfirmOpen(true)}
                  className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold leading-normal bg-red-600 hover:bg-red-700 text-white transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm cursor-pointer shadow-2xs"
                  title="Keluar"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Logout</span>
                </button>
              )}
            </div>
          </aside>

        {/* Floating iOS-Style Liquid Glass Bottom Navigation (Mobile Only) */}
        {(() => {
          const ordersList = Array.isArray(orders) ? orders : [];
          const scriptsList = Array.isArray(preProductionScripts) ? preProductionScripts : [];
          const roleKey = normalizeWorkflowRole(currentUser?.role);
          const isEditorRole = roleKey === WORKFLOW_ROLES.EDITOR;
          const isPublisherRole = roleKey === WORKFLOW_ROLES.PUBLISHER;
          const isProdRole = roleKey === WORKFLOW_ROLES.PRODUCTION;
          const isCuratorRole = isBrandManager || roleKey === WORKFLOW_ROLES.SOCIAL_MEDIA_MANAGER;

          let dashBadge = 0;
          let dashBadgeBg = "bg-rose-500 text-white";
          if (isEditorRole) {
            let rev = 0;
            let todo = 0;
            ordersList.forEach((o) => {
              if (!isOrderVisibleToCurrentEditor(o, currentUser)) return;
              const st = String(o?.status || "").trim();
              if (st === ORDER_STATUSES.REVISION) rev += 1;
              else if (st === ORDER_STATUSES.QUEUE || st === ORDER_STATUSES.IN_PROGRESS) todo += 1;
            });
            dashBadge = rev + todo;
            dashBadgeBg = rev > 0 ? "bg-rose-600 text-white" : "bg-amber-400 text-slate-950";
          } else if (isCuratorRole) {
            dashBadge = ordersList.filter((o) => {
              const st = String(o?.status || "").trim();
              return st === ORDER_STATUSES.BM_CURATION || st === "Review";
            }).length;
            dashBadgeBg = "bg-amber-400 text-slate-950";
          } else if (isPublisherRole) {
            dashBadge = ordersList.filter((o) => isOrderReadyToPostStatus(o)).length;
            dashBadgeBg = "bg-emerald-500 text-white";
          }

          let scriptBadge = 0;
          let scriptBadgeBg = "bg-amber-400 text-slate-950";
          if (isBrandManager) {
            scriptBadge = scriptsList.filter((s) => s.status === SCRIPT_STATUSES.APPROVED_SHOOT).length;
            scriptBadgeBg = "bg-sky-500 text-white";
          } else if (isProdRole) {
            const rev = scriptsList.filter((s) => s.status === SCRIPT_STATUSES.REVISION).length;
            const take = scriptsList.filter((s) => s.status === SCRIPT_STATUSES.APPROVED_SHOOT).length;
            scriptBadge = rev + take;
            scriptBadgeBg = rev > 0 ? "bg-rose-600 text-white" : "bg-emerald-500 text-white";
          }

          const moreActive = activeLeftNav === "tiktok_growth" || activeLeftNav === "team" || isMobileMenuOpen;

          const navItems = [
            { id: "dashboard", label: "Home", icon: Home, badge: dashBadge, badgeBg: dashBadgeBg },
            { id: "preproduction", label: "Script", icon: FileText, badge: scriptBadge, badgeBg: scriptBadgeBg },
            { id: "analytics", label: "Analytic", icon: BarChart3, badge: 0, badgeBg: "" },
            { id: "tiktok_profile", label: "TikTok", icon: Smartphone, badge: 0, badgeBg: "" },
          ];

          return (
            <div className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.5rem)] max-w-[380px]">
              {isMobileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 -z-10"
                    onClick={() => setIsMobileMenuOpen(false)}
                  />
                  <div className="cf-mobile-nav mb-2.5 rounded-3xl p-2 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveLeftNav("tiktok_growth");
                        setIsMobileMenuOpen(false);
                      }}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-2xl text-xs font-bold transition cursor-pointer ${
                        activeLeftNav === "tiktok_growth"
                          ? "bg-sky-500/15 text-sky-700"
                          : "hover:bg-white/60 text-slate-800"
                      }`}
                    >
                      <TrendingUp className="w-4 h-4 shrink-0" />
                      <span className="truncate">Growth</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveLeftNav("team");
                        setIsMobileMenuOpen(false);
                      }}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-2xl text-xs font-bold transition cursor-pointer ${
                        activeLeftNav === "team"
                          ? "bg-sky-500/15 text-sky-700"
                          : "hover:bg-white/60 text-slate-800"
                      }`}
                    >
                      <Users className="w-4 h-4 shrink-0" />
                      <span className="truncate">Tim</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        handleOpenProfileModal();
                      }}
                      className="flex items-center gap-2 px-3 py-2.5 rounded-2xl text-xs font-bold hover:bg-white/60 text-slate-800 transition cursor-pointer"
                    >
                      <Settings className="w-4 h-4 shrink-0" />
                      <span className="truncate">Profil</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setIsLogoutConfirmOpen(true);
                      }}
                      className="flex items-center gap-2 px-3 py-2.5 rounded-2xl text-xs font-bold text-rose-600 hover:bg-rose-50/80 transition cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span className="truncate">Logout</span>
                    </button>
                    {androidUpdateInfo && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          window.AndroidBridge?.installUpdate?.(
                            androidUpdateInfo.apkUrl,
                            `CreativeFlowStudio-v${androidUpdateInfo.versionName}.apk`
                          );
                        }}
                        className="col-span-2 flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <Download className="w-4 h-4 shrink-0" />
                          <span className="truncate">Update Aplikasi Tersedia</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold shrink-0">
                          v{androidUpdateInfo.versionName}
                        </span>
                      </button>
                    )}
                  </div>
                </>
              )}

              <nav className="cf-mobile-nav rounded-full px-1.5 py-1.5 flex items-center justify-between gap-0.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeLeftNav === item.id && !isMobileMenuOpen;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveLeftNav(item.id);
                        setIsMobileMenuOpen(false);
                      }}
                      className={`relative flex-1 flex flex-col items-center justify-center py-1.5 px-1 rounded-full transition cursor-pointer ${
                        active ? "bg-sky-500/15 text-sky-600" : "text-slate-800 hover:bg-white/50"
                      }`}
                    >
                      <span className="relative">
                        <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.4 : 2} />
                        {item.badge > 0 && (
                          <span
                            className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center border border-white shadow-xs leading-none ${item.badgeBg}`}
                          >
                            {item.badge > 99 ? "99+" : item.badge}
                          </span>
                        )}
                      </span>
                      <span className={`text-[9.5px] leading-none mt-1 ${active ? "font-extrabold" : "font-semibold"}`}>
                        {item.label}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                  className={`relative flex-1 flex flex-col items-center justify-center py-1.5 px-1 rounded-full transition cursor-pointer ${
                    moreActive ? "bg-sky-500/15 text-sky-600" : "text-slate-800 hover:bg-white/50"
                  }`}
                >
                  <span className="relative">
                    <LayoutGrid className="w-[19px] h-[19px]" strokeWidth={moreActive ? 2.4 : 2} />
                    {androidUpdateInfo && (
                      <span
                        title={`Update v${androidUpdateInfo.versionName} tersedia`}
                        className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-white shadow-xs"
                      />
                    )}
                  </span>
                  <span className={`text-[9.5px] leading-none mt-1 ${moreActive ? "font-extrabold" : "font-semibold"}`}>
                    Menu
                  </span>
                </button>
              </nav>
            </div>
          );
        })()}
      {isLogoutConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-2xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Yakin mau logout?</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Pastikan tidak salah klik. Kamu akan keluar dari sesi akun saat ini.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsLogoutConfirmOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsLogoutConfirmOpen(false);
                  if (import.meta.env.DEV && devPreviewRole) {
                    exitDevPreview();
                  } else {
                    signOut(auth);
                  }
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white transition cursor-pointer"
              >
                Ya, Logout
              </button>
            </div>
          </div>
        </div>
      )}

          <div className="w-full lg:flex-1 lg:min-w-0 lg:ml-3 self-stretch flex flex-col md:flex-row md:items-start gap-3 lg:gap-0 transition-all duration-300 ease-in-out">
          <div className="w-full md:flex-1 md:min-w-0 self-stretch space-y-3 transition-all duration-300 ease-in-out">
          <>
              <div className="min-h-full bg-transparent shadow-none text-slate-800">

                <main className="bg-transparent w-full max-w-none p-0 space-y-3 shadow-none overflow-x-clip">
            {activeLeftNav === "talent" && (isTalent || canReviewTalent) && (
              <TalentPanel
                submissions={talentSubmissions}
                tiktokAccounts={tiktokAccounts}
                teamUsers={teamUsers}
                pilarTypes={PILAR_KONTEN_TYPES}
                formatTypes={FORMAT_KONTEN_TYPES}
                currentUser={currentUser}
                isTalent={isTalent}
                canReview={canReviewTalent}
                isAuditor={isAuditor}
                onAuditorLocked={triggerAuditorLockToast}
                onCreateSubmission={handleCreateTalentSubmission}
                onSubmitRaw={handleSubmitTalentRaw}
                onReviewSubmission={handleReviewTalentSubmission}
                onSendToEditor={handleSendTalentToEditor}
                onDeleteSubmission={handleDeleteTalentSubmission}
                externalOpenId={talentCalendarOpenId}
                onClearExternalOpenId={() => setTalentCalendarOpenId(null)}
              />
            )}
            {activeLeftNav === "preproduction" && (
              <PreProductionPanel
                scripts={preProductionScripts}
                tiktokAccounts={tiktokAccounts}
                currentUser={currentUser}
                isBrandManager={isBrandManager}
                isAuditor={isAuditor}
                onAuditorLocked={triggerAuditorLockToast}
                canManageScripts={
                  isBrandManager ||
                  normalizeWorkflowRole(currentUser?.role) === WORKFLOW_ROLES.PRODUCTION
                }
                onSaveScript={handleSavePreProdScript}
                onToggleTakeBrand={handleTogglePreProdTakeBrand}
                onUpdateRawFootage={handleUpdatePreProdRawFootage}
                onDeleteScript={handleDeletePreProdScript}
                onSendToOrder={handleSendScriptToOrder}
              />
            )}
            {activeLeftNav === "analytics" && (
              <Suspense fallback={<div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs font-semibold text-slate-500">Memuat Analytic Performa...</div>}>
                <AnalyticsPanel
                  orders={orders}
                  tiktokAccounts={tiktokAccounts}
                  teamUsers={teamUsers}
                  scripts={preProductionScripts}
                  pilarTypes={PILAR_KONTEN_TYPES}
                  formatTypes={FORMAT_KONTEN_TYPES}
                  tiktokProfileCache={tiktokProfileCache}
                />
              </Suspense>
            )}

            {activeLeftNav === "tiktok_growth" && (
              <Suspense fallback={<div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs font-semibold text-slate-500">Memuat Account Growth...</div>}>
                <TiktokGrowthPanel
                  tiktokAccounts={tiktokAccounts}
                  tiktokProfileCache={tiktokProfileCache}
                  onSaveTargets={handleSaveGrowthTargets}
                  canManageTargets={isBrandManager}
                  isAuditor={isAuditor}
                  onAuditorLocked={triggerAuditorLockToast}
                />
              </Suspense>
            )}

            {activeLeftNav === "tiktok_profile" && (
              <Suspense fallback={<div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs font-semibold text-slate-500">Memuat Profil TikTok...</div>}>
                <TiktokProfilePanel
                  tiktokAccounts={tiktokAccounts}
                  tiktokProfileCache={tiktokProfileCache}
                  syncingTiktokAccount={syncingTiktokAccount}
                  tiktokSyncError={tiktokSyncError}
                  onSyncTiktokProfile={handleSyncTiktokProfile}
                  onSaveCustomHandle={handleSaveCustomTiktokHandle}
                  canManageSync={isBrandManager}
                  isAuditor={isAuditor}
                  onAuditorLocked={triggerAuditorLockToast}
                />
              </Suspense>
            )}

            {activeLeftNav === "team" && (
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5">
                  <h2 className="text-lg font-bold text-slate-900">Anggota Tim</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Daftar anggota tim dan peran yang terdaftar.</p>
                </div>

                {(() => {
                  const rawMembers = Array.isArray(typeof teamUsers !== "undefined" ? teamUsers : null) ? teamUsers : [];
                  if (rawMembers.length === 0) {
                    return (
                      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 text-center text-xs text-slate-500">
                        Belum ada anggota tim yang terdaftar.
                      </div>
                    );
                  }

                  const grouped = rawMembers.reduce((acc, member) => {
                    const roleKey = typeof getRoleLabel === "function"
                      ? getRoleLabel(member?.role || "Editor")
                      : (member?.role || "Editor");
                    if (!acc[roleKey]) acc[roleKey] = [];
                    acc[roleKey].push(member);
                    return acc;
                  }, {});

                  return (
                    <div className="space-y-4">
                      {Object.entries(grouped).map(([roleName, members]) => (
                        <div
                          key={roleName}
                          className="bg-white/45 backdrop-blur-md rounded-2xl border border-sky-200 ring-1 ring-inset ring-white/50 shadow-sm p-4 sm:p-5 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-slate-800">{roleName}</h3>
                            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {members.length} anggota
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {members.map((member, idx) => {
                              const displayName = member?.name || member?.displayName || member?.email || "Anggota Tim";
                              const isMemberOnline = (() => {
                                void presenceTick;
                                const pEmail = String(member?.email || member?.userEmail || "").trim().toLowerCase();
                                const pId = String(member?.docId || member?.id || member?.uid || "").trim().toLowerCase();
                                const cEmail = String(currentUser?.email || "").trim().toLowerCase();
                                const cId = String(currentUser?.docId || currentUser?.id || currentUser?.uid || "").trim().toLowerCase();
                                const isMe = (pEmail && cEmail && pEmail === cEmail) || (pId && cId && pId === cId);
                                const rec = (pEmail && onlinePresenceMap[pEmail]) || (pId && onlinePresenceMap[pId]) || null;
                                return Boolean(isMe || (rec && rec.online && Date.now() - (rec.lastSeenMs || 0) < 75000));
                              })();
                              const photoSrc = member?.photoURL || member?.photo || member?.avatar || member?.image || "";
                              return (
                                <div
                                  key={member?.id || member?.uid || member?.email || idx}
                                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 flex items-center gap-3 min-w-0"
                                >
                                  {photoSrc ? (
                                    <img
                                      src={photoSrc}
                                      alt={displayName}
                                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-full bg-sky-100 border border-sky-200 text-sky-800 font-bold text-xs flex items-center justify-center shrink-0">
                                      {String(displayName).trim().charAt(0).toUpperCase() || "A"}
                                    </div>
                                  )}

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <p className="text-xs font-bold text-slate-800 truncate">{displayName}</p>
                                      {isMemberOnline && (
                                        <span
                                          data-online-badge="true"
                                          style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: "4px",
                                            padding: "1px 7px",
                                            borderRadius: "9999px",
                                            fontSize: "10px",
                                            fontWeight: 700,
                                            backgroundColor: "#ecfdf5",
                                            color: "#059669",
                                            border: "1px solid #a7f3d0",
                                            flexShrink: 0,
                                          }}
                                        >
                                          <span
                                            style={{
                                              width: "6px",
                                              height: "6px",
                                              borderRadius: "9999px",
                                              backgroundColor: "#10b981",
                                              boxShadow: "0 0 0 2px rgba(16, 185, 129, 0.25)",
                                              display: "inline-block",
                                            }}
                                          />
                                          Online
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 truncate">{member?.email || "-"}</p>
                                  </div>

                                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 shrink-0">
                                    {roleName}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            {activeLeftNav === "dashboard" && (<>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-sky-100" style={{ boxShadow: "0 6px 20px -4px rgba(15, 23, 42, 0.08), 0 2px 6px -1px rgba(15, 23, 42, 0.05)" }}>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Antrean Produksi Video Vertikal (9:16)</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Tersinkronisasi langsung dengan Firestore • Anggota tim terdaftar: {(Array.isArray(teamUsers) ? teamUsers.length : 0)} orang.</p>
                    </div>
                    {(canCreateTiktokAccount(currentUser?.role) || canCreateOrder(currentUser?.role) || isAuditor) && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(canCreateTiktokAccount(currentUser?.role) || isAuditor) && (
                          <motion.button
                            whileHover={isAuditor ? {} : { scale: 1.02 }}
                            whileTap={isAuditor ? {} : { scale: 0.96 }}
                            transition={{ type: "spring", stiffness: 400, damping: 17 }}
                            type="button"
                            disabled={isAuditor}
                            onClick={() => {
                              if (isAuditor) {
                                triggerAuditorLockToast();
                                return;
                              }
                              setIsAddTiktokModalOpen(true);
                            }}
                            title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
                            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-sm font-semibold transition shrink-0 ${
                              isAuditor ? "cursor-not-allowed opacity-55" : "hover:bg-amber-500 cursor-pointer"
                            }`}
                          >
                            {isAuditor ? <Lock className="w-3.5 h-3.5 shrink-0" /> : <Plus className="w-4 h-4 shrink-0" />}
                            Tambah Akun TikTok
                          </motion.button>
                        )}
                        {(canCreateOrder(currentUser?.role) || isAuditor) && (
                          <motion.button whileHover={isAuditor ? {} : { scale: 1.02 }} whileTap={isAuditor ? {} : { scale: 0.96 }} transition={{ type: "spring", stiffness: 400, damping: 17 }} type="button" disabled={isAuditor} onClick={() => {
                            if (isAuditor) {
                              triggerAuditorLockToast();
                              return;
                            }
                            if (typeof setNewTitle === "function") setNewTitle("");
                            if (typeof setNewBrand === "function") setNewBrand("");
                            if (typeof setNewPlatform === "function") setNewPlatform("TikTok");
                            if (typeof setNewContentType === "function") setNewContentType("");
      setNewPillar("");
                            if (typeof setNewBrief === "function") setNewBrief("");
                            if (typeof setNewRawFootageUrl === "function") setNewRawFootageUrl("");
      setNewRawFootageByAccount({});
      setNewStoryboardUrl("");
                            if (typeof setNewReferenceUrl === "function") setNewReferenceUrl("");
                            if (typeof setNewDeadline === "function") setNewDeadline("");
                            if (typeof setNewPriority === "function") setNewPriority("Normal");
                            if (typeof setIsNewOrderOpen === "function") setIsNewOrderOpen(true);
                          }} title={isAuditor ? "Dikunci (Mode Auditor)" : undefined} className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold transition shrink-0 ${isAuditor ? "cursor-not-allowed opacity-55" : "hover:bg-sky-700 cursor-pointer"}`}>
                            {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}Buat Order Video
                          </motion.button>
                        )}
                        {(normalizeWorkflowRole(currentUser?.role) === WORKFLOW_ROLES.PRODUCTION || isAuditor) && (
                          <motion.button whileHover={isAuditor ? {} : { scale: 1.02 }} whileTap={isAuditor ? {} : { scale: 0.96 }} transition={{ type: "spring", stiffness: 400, damping: 17 }} type="button" disabled={isAuditor} onClick={() => {
                            if (isAuditor) {
                              triggerAuditorLockToast();
                              return;
                            }
                            setFtBrand("");
                            setFtTitle("");
                            setFtReferenceUrl("");
                            setFtBrief("");
                            setFtVideoUrl("");
                            setFtPostingDate("");
                            setFtPostingTime("");
                            setFtCaption("");
                            setFtYellowBasket("dengan_keranjang");
                            setFtPillar("");
                            setFtContentType("");
                            setFtSelectedAccounts([]);
                            setFtVideoByAccount({});
                            setIsFashtrackOpen(true);
                          }}
                          title={isAuditor ? "Dikunci (Mode Auditor)" : undefined} className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold transition shrink-0 ${isAuditor ? "cursor-not-allowed opacity-55" : "hover:bg-red-700 cursor-pointer"}`}>
                            {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <Zap className="w-4 h-4 fill-white" />}Fast Track Video
                          </motion.button>
                        )}
                      </div>
                    )}
                  </div>
          
                  {(() => {
                    const allOrders = (Array.isArray(orders) ? orders : []).filter((ord) => {
                      if (!ord) return false;
                      const rText = String(
                        (typeof currentUser !== "undefined" && currentUser?.role) ||
                          (typeof activeRole !== "undefined" ? activeRole : "") ||
                          ""
                      )
                        .trim()
                        .toLowerCase();
                      const isBmAccount =
                        rText.includes("brand manager") ||
                        rText.includes("brand management") ||
                        rText === "manager" ||
                        rText === "admin" ||
                        rText === "owner";
                      if (!isBmAccount) {
                        if (rText.includes("editor") && typeof currentUser !== "undefined" && currentUser) {
                          return isOrderVisibleToCurrentEditor(ord, currentUser);
                        }
                        return true;
                      }
          
                      const myUid = String(currentUser?.uid || currentUser?.id || "").trim();
                      const myEmail = String(currentUser?.email || "").trim().toLowerCase();
                      const myName = String(currentUser?.name || "").trim().toLowerCase();
                      const orderUid = String(ord?.requestedByUid || "").trim();
                      const orderEmail = String(ord?.requestedByEmail || "").trim().toLowerCase();
                      const orderReqBy = String(ord?.requestedBy || "").trim().toLowerCase();
          
                      if (orderUid) return Boolean(myUid && orderUid === myUid);
                      if (orderEmail) return Boolean(myEmail && orderEmail === myEmail);
                      if (orderReqBy) return Boolean((myName && orderReqBy === myName) || (myEmail && orderReqBy === myEmail));
                      return false;
                    });
                    const isPostedItem = (ord) => {
                      const stLow = String(ord?.status || "").trim().toLowerCase();
                      return (
                        Boolean(ord?.isPosted) ||
                        Boolean(ord?.postedAt) ||
                        stLow === "sudah diposting" ||
                        stLow === "sudah diupload" ||
                        stLow === "sudah di-upload" ||
                        stLow === "terposting"
                      );
                    };
          
                    const totalOrderCount = allOrders.length;
                    const queueCount = allOrders.filter(
                      (ord) => !isPostedItem(ord) && String(ord?.status || "").trim() === "Antrean"
                    ).length;
                    const workOrRevisionCount = allOrders.filter((ord) => {
                      if (isPostedItem(ord)) return false;
                      const st = String(ord?.status || "").trim();
                      return st === "Sedang Dikerjakan" || st === "Revisi";
                    }).length;
                    const summaryRoleText = String(
                      (typeof currentUser !== "undefined" && currentUser?.role) ||
                        (typeof activeRole !== "undefined" ? activeRole : "") ||
                        ""
                    )
                      .trim()
                      .toLowerCase();
                    const isPublisherSummaryViewer =
                      summaryRoleText.includes("publisher") ||
                      summaryRoleText === "pub" ||
                      summaryRoleText === "penerbit";
                    const isSmmSummaryViewer =
                      summaryRoleText.includes("sosial media") ||
                      summaryRoleText.includes("social media") ||
                      summaryRoleText === "smm" ||
                      summaryRoleText === "sosmed";
                    const isBmSummaryViewer =
                      Boolean(typeof isBrandManager !== "undefined" && isBrandManager) ||
                      summaryRoleText.includes("brand_manager") ||
                      summaryRoleText.includes("brand manager") ||
                      summaryRoleText === "bm";

                    const hasPostingSchedule = (ord) =>
                      Boolean(
                        String(ord?.scheduledDate || "").trim() ||
                          String(ord?.scheduledAt || "").trim()
                      );

                    const isReadyToScheduleItem = (ord) => {
                      if (isPostedItem(ord)) return false;
                      const st = String(ord?.status || "").trim();
                      return st === "Siap Posting" || st === "Selesai";
                    };
          
                    const reviewOnlyCount = allOrders.filter((ord) => {
                      if (isPostedItem(ord)) return false;
                      const st = String(ord?.status || "").trim();
                      return st === "Kurasi BM" || st === "Review";
                    }).length;
                    const readyOnlyCount = allOrders.filter(isReadyToScheduleItem).length;
                    const unscheduledReadyCount = allOrders.filter(
                      (ord) => isReadyToScheduleItem(ord) && !hasPostingSchedule(ord)
                    ).length;
                    const scheduledReadyCount = allOrders.filter(
                      (ord) => isReadyToScheduleItem(ord) && hasPostingSchedule(ord)
                    ).length;
                    const reviewOrReadyCount = reviewOnlyCount + readyOnlyCount;
                    const alreadyPostedCount = allOrders.filter((ord) => isPostedItem(ord)).length;
          
                    const summaryCardsConfig = isBmSummaryViewer
                      ? [
                          {
                            key: "total",
                            title: "Total Order",
                            count: totalOrderCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-slate-200/80 hover:border-slate-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-slate-500",
                            valueClass: "text-2xl font-bold text-slate-900 mt-1",
                          },
                          {
                            key: "queue",
                            title: "Dalam Antrean",
                            count: queueCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-sky-200 hover:border-sky-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-sky-700",
                            valueClass: "text-2xl font-bold text-sky-800 mt-1",
                          },
                          {
                            key: "work_revision",
                            title: "Dikerjakan / Revisi",
                            count: workOrRevisionCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-amber-200 hover:border-amber-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-amber-700",
                            valueClass: "text-2xl font-bold text-amber-800 mt-1",
                          },
                          {
                            key: "review_only",
                            title: "Review",
                            count: reviewOnlyCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-teal-200 hover:border-teal-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-teal-700",
                            valueClass: "text-2xl font-bold text-teal-800 mt-1",
                          },
                          {
                            key: "unscheduled_ready",
                            title: "Postingan Belum Dijadwalkan",
                            count: unscheduledReadyCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-rose-200 hover:border-rose-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-rose-700",
                            valueClass: "text-2xl font-bold text-rose-800 mt-1",
                          },
                          {
                            key: "scheduled_ready",
                            title: "Postingan Sudah Dijadwalkan",
                            count: scheduledReadyCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-emerald-200 hover:border-emerald-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-emerald-700",
                            valueClass: "text-2xl font-bold text-emerald-800 mt-1",
                          },
                          {
                            key: "posted",
                            title: "Sudah Posting",
                            count: alreadyPostedCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-violet-200 hover:border-violet-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-violet-700",
                            valueClass: "text-2xl font-bold text-violet-800 mt-1",
                          },
                        ]
                      : isSmmSummaryViewer
                      ? [
                          {
                            key: "total",
                            title: "Total Order",
                            count: totalOrderCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-slate-200/80 hover:border-slate-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-slate-500",
                            valueClass: "text-2xl font-bold text-slate-900 mt-1",
                          },
                          {
                            key: "queue",
                            title: "Dalam Antrean",
                            count: queueCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-sky-200 hover:border-sky-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-sky-700",
                            valueClass: "text-2xl font-bold text-sky-800 mt-1",
                          },
                          {
                            key: "work_revision",
                            title: "Dikerjakan / Revisi",
                            count: workOrRevisionCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-amber-200 hover:border-amber-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-amber-700",
                            valueClass: "text-2xl font-bold text-amber-800 mt-1",
                          },
                          {
                            key: "review_only",
                            title: "Review",
                            count: reviewOnlyCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-teal-200 hover:border-teal-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-teal-700",
                            valueClass: "text-2xl font-bold text-teal-800 mt-1",
                          },
                          {
                            key: "ready_only",
                            title: "Siap Posting",
                            count: readyOnlyCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-emerald-200 hover:border-emerald-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-emerald-700",
                            valueClass: "text-2xl font-bold text-emerald-800 mt-1",
                          },
                          {
                            key: "posted",
                            title: "Sudah Posting",
                            count: alreadyPostedCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-violet-200 hover:border-violet-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-violet-700",
                            valueClass: "text-2xl font-bold text-violet-800 mt-1",
                          },
                        ]
                      : [
                          {
                            key: "total",
                            title: "Total Order",
                            count: totalOrderCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-slate-200/80 hover:border-slate-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-slate-500",
                            valueClass: "text-2xl font-bold text-slate-900 mt-1",
                          },
                          {
                            key: "queue",
                            title: "Dalam Antrean",
                            count: queueCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-sky-200 hover:border-sky-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-sky-700",
                            valueClass: "text-2xl font-bold text-sky-800 mt-1",
                          },
                          {
                            key: "work_revision",
                            title: "Dikerjakan / Revisi",
                            count: workOrRevisionCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-amber-200 hover:border-amber-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-amber-700",
                            valueClass: "text-2xl font-bold text-amber-800 mt-1",
                          },
                          {
                            key: "review_only",
                            title: "Review",
                            count: reviewOnlyCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-teal-200 hover:border-teal-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-teal-700",
                            valueClass: "text-2xl font-bold text-teal-800 mt-1",
                          },
                          {
                            key: "ready_only",
                            title: "Siap Posting",
                            count: readyOnlyCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-emerald-200 hover:border-emerald-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-emerald-700",
                            valueClass: "text-2xl font-bold text-emerald-800 mt-1",
                          },
                          {
                            key: "posted",
                            title: "Sudah Posting",
                            count: alreadyPostedCount,
                            cardClass: "bg-white p-4 rounded-2xl border border-violet-200 hover:border-violet-400 transition text-left cursor-pointer",
                            labelClass: "text-xs font-medium text-violet-700",
                            valueClass: "text-2xl font-bold text-violet-800 mt-1",
                          },
                        ];
          
                    const parseCardOrderMs = (item) => {
                      const raw = item?.createdAt ?? item?.timestamp ?? item?.updatedAt ?? item?.postedAt ?? null;
                      if (!raw) return null;
                      if (typeof raw === "number") return raw;
                      if (typeof raw?.toMillis === "function") return raw.toMillis();
                      if (typeof raw?.seconds === "number") return raw.seconds * 1000;
                      const dt = Date.parse(raw);
                      return Number.isNaN(dt) ? null : dt;
                    };
          
                    const activeCardCfg = summaryCardsConfig.find((c) => c.key === summaryPopupKey) || null;
                    const popupOrders = (() => {
                      if (!activeCardCfg) return [];
                      const filtered = allOrders
                        .map((order, index) => ({ order, index }))
                        .filter(({ order }) => {
                          if (typeof isOrderOwnedByCurrentAccount === "function" && !isOrderOwnedByCurrentAccount(order)) {
                            return false;
                          }
                          if (!order) return false;
                          const posted = isPostedItem(order);
                          const st = String(order?.status || "").trim();
                          if (activeCardCfg.key === "total") return true;
                          if (activeCardCfg.key === "queue") return !posted && st === "Antrean";
                          if (activeCardCfg.key === "work_revision")
                            return !posted && (st === "Sedang Dikerjakan" || st === "Revisi");
                          if (activeCardCfg.key === "review_only")
                            return !posted && (st === "Kurasi BM" || st === "Review");
                          if (activeCardCfg.key === "ready_only")
                            return !posted && (st === "Siap Posting" || st === "Selesai");
                          if (activeCardCfg.key === "unscheduled_ready")
                            return !posted && (st === "Siap Posting" || st === "Selesai") && !hasPostingSchedule(order);
                          if (activeCardCfg.key === "scheduled_ready")
                            return !posted && (st === "Siap Posting" || st === "Selesai") && hasPostingSchedule(order);
                          if (activeCardCfg.key === "review_ready")
                            return !posted && (st === "Kurasi BM" || st === "Review" || st === "Siap Posting" || st === "Selesai");
                          if (activeCardCfg.key === "posted") return posted;
                          return false;
                        })
                        .sort((a, b) => {
                          const msA = parseCardOrderMs(a.order);
                          const msB = parseCardOrderMs(b.order);
                          if (msA !== null && msB !== null && msA !== msB) return msB - msA;
                          if (msA !== null && msB === null) return -1;
                          if (msA === null && msB !== null) return 1;
                          return b.index - a.index;
                        })
                        .map(({ order }) => order);
          
                      if (activeCardCfg.key === "review_ready") {
                        const rev = filtered.filter((o) => {
                          const s = String(o?.status || "").trim();
                          return s === "Kurasi BM" || s === "Review";
                        });
                        const ready = filtered.filter((o) => {
                          const s = String(o?.status || "").trim();
                          return s === "Siap Posting" || s === "Selesai";
                        });
                        return [...rev, ...ready];
                      }
                      return filtered;
                    })();

                    const popupOrderGroups = (() => {
                      const accounts = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
                      const labelOf = (acc) =>
                        String(
                          acc?.accountName ||
                            acc?.brandName ||
                            acc?.display ||
                            ""
                        ).trim() ||
                        "Akun lain";
                      const keyOf = (acc) =>
                        String(acc?.docId || acc?.id || "").trim() ||
                        labelOf(acc).toLowerCase();
                      const buckets = {};
                      const groups = [];
                      const rest = [];
                      accounts.forEach((acc) => {
                        const k = keyOf(acc);
                        if (k && !buckets[k]) buckets[k] = [];
                      });
                      popupOrders.forEach((ord) => {
                        let key = null;
                        if (typeof isOrderMatchedToTiktokAccount === "function") {
                          for (const acc of accounts) {
                            if (isOrderMatchedToTiktokAccount(ord, acc)) {
                              key = keyOf(acc);
                              break;
                            }
                          }
                        }
                        if (key === null) {
                          const oa = String(ord?.accountName || "").trim().toLowerCase();
                          const ob = String(ord?.brand || "").trim().toLowerCase();
                          key = oa || ob || "other";
                        }
                        if (key === "other") {
                          rest.push(ord);
                          return;
                        }
                        if (!buckets[key]) buckets[key] = [];
                        buckets[key].push(ord);
                      });
                      accounts.forEach((acc) => {
                        const k = keyOf(acc);
                        if (!k || !buckets[k] || buckets[k].length === 0) return;
                        groups.push({ key: k, label: labelOf(acc), orders: buckets[k] });
                      });
                      if (rest.length > 0) groups.push({ key: "other", label: "Akun lain", orders: rest });
                      return groups;
                    })();

                    const renderPopupOrderCard = (ord) => {
                      const isPostedItemDone = isPostedItem(ord);
                      const isReadyItem = !isPostedItemDone && String(ord?.status || "").trim() === "Selesai";
                      const badgeText = isPostedItemDone
                        ? "Terposting"
                        : isReadyItem
                        ? "Siap Posting"
                        : ord?.status || "Antrean";
                      const rawYb = String(ord?.yellowBasketType || "").trim().toLowerCase();
                      const hasYb = rawYb === "dengan_keranjang" || ord?.hasYellowBasket === true;

                      return (
                        <div
                          key={ord.docId || ord.id}
                          onClick={() => {
                            if (typeof setShowEditorSubmitTab === "function") setShowEditorSubmitTab(false);
                            if (typeof setShowRevisionInput === "function") setShowRevisionInput(false);
                            setOrderNavList(Array.isArray(popupOrders) ? popupOrders : []);
                            if (typeof setSelectedOrderId === "function") setSelectedOrderId(ord.docId || ord.id);
                            setSummaryPopupKey(null);
                          }}
                          className={`p-3.5 rounded-xl border transition flex items-center justify-between gap-3 cursor-pointer ${
                            hasYb
                              ? "bg-amber-50/75 border-amber-300/90 hover:border-amber-400 hover:bg-amber-50"
                              : "border-slate-200 hover:border-sky-300 hover:bg-sky-50/40"
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md">
                                {ord.id || "ORDER"}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full">
                                {badgeText}
                              </span>
                              {hasYb && (
                                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300/80 px-1.5 py-0.5 rounded-full">
                                  Keranjang Kuning
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-bold text-slate-900 truncate">
                              {ord.title || "Untitled Order"}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {ord.accountName || ord.brand || "-"} • {ord.platform || "TikTok"}
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-sky-700 shrink-0">Detail →</span>
                        </div>
                      );
                    };

          
                    const summaryGridClass = isBmSummaryViewer
                      ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3"
                      : "grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5";
          
                    if (isPublisherSummaryViewer) {
                      const basePublisherOrders = (Array.isArray(orders) ? orders : []).filter((ord) => {
                        if (!ord) return false;
                        const st = String(ord.status || "").trim();
                        const postedFlag =
                          Boolean(ord.isPosted) ||
                          Boolean(ord.postedAt) ||
                          st.toLowerCase() === "sudah diposting" ||
                          st.toLowerCase() === "sudah diupload" ||
                          st.toLowerCase() === "sudah di-upload";
                        const readyFlag = st === "Siap Posting" || st === "Selesai";
                        return postedFlag || readyFlag;
                      });
          
                      const isOrderPostedItem = (ord) => {
                        const st = String(ord?.status || "").trim().toLowerCase();
                        return (
                          Boolean(ord?.isPosted) ||
                          Boolean(ord?.postedAt) ||
                          st === "sudah diposting" ||
                          st === "sudah diupload" ||
                          st === "sudah di-upload"
                        );
                      };
          
                      const isOrderReadyToPostItem = (ord) => {
                        if (!ord || isOrderPostedItem(ord)) return false;
                        const st = String(ord?.status || "").trim();
                        return st === "Siap Posting" || st === "Selesai";
                      };
          
                      const readyOrdersAll = basePublisherOrders.filter(isOrderReadyToPostItem);
                      const postedOrdersAll = basePublisherOrders.filter(isOrderPostedItem);
                      const visiblePublisherOrders =
                        publisherOrderTab === "history" ? postedOrdersAll : readyOrdersAll;
          
                      const publisherAccounts = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
                      const getAccountReadyOrders = (acc) =>
                        readyOrdersAll
                          .filter((ord) =>
                            typeof isOrderMatchedToTiktokAccount === "function"
                              ? isOrderMatchedToTiktokAccount(ord, acc)
                              : String(ord?.accountName || "").trim().toLowerCase() ===
                                  String(acc?.accountName || "").trim().toLowerCase() ||
                                String(ord?.brand || "").trim().toLowerCase() ===
                                  String(acc?.brandName || "").trim().toLowerCase()
                          )
                          .sort((a, b) => {
                            const msA = parseCardOrderMs(a);
                            const msB = parseCardOrderMs(b);
                            if (msA !== null && msB !== null && msA !== msB) return msB - msA;
                            if (msA !== null && msB === null) return -1;
                            if (msA === null && msB !== null) return 1;
                            return 0;
                          });
          
                      const popupAccountReadyList = publisherAccountPopup
                        ? getAccountReadyOrders(publisherAccountPopup)
                        : [];
          
                      return (
                        <div className="space-y-6">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => setPublisherSummaryPopup("ready")}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setPublisherSummaryPopup("ready");
                                }
                              }}
                              className="bg-white rounded-2xl border border-rose-200 hover:border-rose-400 p-4 shadow-xs transition cursor-pointer text-left"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-xs font-semibold text-rose-700 uppercase tracking-wide">
                                  Total Order Siap Posting
                                </div>
                                <span className="text-[11px] font-semibold text-rose-700">Lihat List</span>
                              </div>
                              <div className="text-3xl font-bold text-slate-900 mt-1">
                                {readyOrdersAll.length}
                              </div>
                              <div className="text-xs text-slate-500 mt-1">
                                Konten lolos kurasi dan siap diposting
                              </div>
                            </div>
          
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => setPublisherSummaryPopup("history")}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setPublisherSummaryPopup("history");
                                }
                              }}
                              className="bg-white rounded-2xl border border-emerald-200 hover:border-emerald-400 p-4 shadow-xs transition cursor-pointer text-left"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">
                                  Sudah Diposting (Riwayat)
                                </div>
                                <span className="text-[11px] font-semibold text-emerald-700">Lihat List</span>
                              </div>
                              <div className="text-3xl font-bold text-slate-900 mt-1">
                                {postedOrdersAll.length}
                              </div>
                              <div className="text-xs text-slate-500 mt-1">
                                Total konten yang sudah dipublikasikan
                              </div>
                            </div>
                          </div>

                          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
                            <div>
                              <h2 className="text-sm font-bold text-slate-900">Akun TikTok</h2>
                              <p className="text-xs text-slate-500">
                                Klik Buka Akun untuk melihat daftar konten siap posting per akun.
                              </p>
                            </div>
          
                            {publisherAccounts.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                                Belum ada akun TikTok terdaftar.
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
                                {publisherAccounts.map((acc) => {
                                  const accReadyList = getAccountReadyOrders(acc);
                                  const accKey = acc.docId || acc.id || acc.accountName;
                                  const brandKey = String(acc?.brandName || "").trim().toLowerCase();
                                  const matchedBrandAcc =
                                    brandKey &&
                                    publisherAccounts.find(
                                      (other) =>
                                        String(other?.brandName || "").trim().toLowerCase() === brandKey &&
                                        (other?.logoUrl || other?.brandLogo)
                                    );
                                  const matchedBrandOrder =
                                    brandKey &&
                                    typeof allOrders !== "undefined" &&
                                    Array.isArray(allOrders) &&
                                    allOrders.find(
                                      (ord) =>
                                        String(ord?.brandName || ord?.brand || "").trim().toLowerCase() === brandKey &&
                                        (ord?.brandLogo || ord?.logoUrl)
                                    );
                                  const resolvedBrandLogo = String(
                                    acc?.logoUrl ||
                                      acc?.brandLogo ||
                                      matchedBrandAcc?.logoUrl ||
                                      matchedBrandAcc?.brandLogo ||
                                      matchedBrandOrder?.brandLogo ||
                                      matchedBrandOrder?.logoUrl ||
                                      ""
                                  ).trim();
                                  const brandInitials = String(acc?.brandName || acc?.accountName || "BR")
                                    .replace(/^@/, "")
                                    .split(/[\s._-]+/)
                                    .filter(Boolean)
                                    .slice(0, 2)
                                    .map((part) => part[0]?.toUpperCase() || "")
                                    .join("") || "BR";
          
                                  return (
                                    <div
                                      key={accKey}
                                      className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 flex flex-col justify-between gap-3"
                                    >
                                      <div className="flex items-start gap-3 min-w-0">
                                        <div className="w-11 h-11 rounded-xl border border-slate-200 bg-white flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
                                          {resolvedBrandLogo ? (
                                            <img
                                              src={resolvedBrandLogo}
                                              alt={acc.brandName || acc.accountName || "Logo Brand"}
                                              className="w-full h-full object-cover"
                                              onError={(e) => {
                                                e.currentTarget.style.display = "none";
                                              }}
                                            />
                                          ) : (
                                            <span className="text-xs font-extrabold text-slate-700 tracking-tight">
                                              {brandInitials}
                                            </span>
                                          )}
                                        </div>
                                        <div className="space-y-1 min-w-0 flex-1">
                                          <div className="text-sm font-bold text-slate-900 truncate">
                                            {acc.accountName || acc.brandName || "Akun TikTok"}
                                          </div>
                                          <div className="text-xs text-slate-500 truncate">
                                            Brand: {acc.brandName || "-"}
                                          </div>
                                        <div
                                          className={
                                            "inline-flex items-center gap-1.5 mt-1 px-2.5 py-1 rounded-full border text-xs font-semibold " +
                                            (accReadyList.length > 0
                                              ? "bg-rose-50 text-rose-700 border-rose-200"
                                              : "bg-emerald-50 text-emerald-700 border-emerald-200")
                                          }
                                        >
                                          {accReadyList.length} video siap posting
                                          </div>
                                        </div>
                                      </div>
          
                                      <div className="pt-2 border-t border-slate-200/80 flex justify-end">
                                        <button
                                          type="button"
                                          onClick={() => setPublisherAccountPopup(acc)}
                                          className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition cursor-pointer"
                                        >
                                          Buka Akun
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
          
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <h2 className="text-sm font-bold text-slate-900">
                                  {publisherOrderTab === "history"
                                    ? "Riwayat Order Sudah Diposting"
                                    : "Daftar Orderan Siap Posting"}
                                </h2>
                                <p className="text-xs text-slate-500">
                                  {publisherOrderTab === "history"
                                    ? "Daftar konten yang telah selesai diposting."
                                    : "Daftar konten siap untuk diposting ke platform."}
                                </p>
                              </div>
          
                              <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
                                <button
                                  type="button"
                                  onClick={() => setPublisherOrderTab("ready")}
                                  className={
                                    "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer " +
                                    (publisherOrderTab === "ready"
                                      ? "bg-white text-rose-700 shadow-xs"
                                      : "text-slate-600 hover:text-slate-900")
                                  }
                                >
                                  Siap Posting ({readyOrdersAll.length})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPublisherOrderTab("history")}
                                  className={
                                    "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer " +
                                    (publisherOrderTab === "history"
                                      ? "bg-white text-sky-700 shadow-xs"
                                      : "text-slate-600 hover:text-slate-900")
                                  }
                                >
                                  Riwayat ({postedOrdersAll.length})
                                </button>
                              </div>
                            </div>
          
                            {visiblePublisherOrders.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                                {publisherOrderTab === "history"
                                  ? "Belum ada riwayat order yang sudah diposting."
                                  : "Belum ada order yang siap posting saat ini."}
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
                                {visiblePublisherOrders.map((ord) => {
                                  const posted = isOrderPostedItem(ord);
                                  const rawYb = String(ord?.yellowBasketType || "").trim().toLowerCase();
                                  const basketState =
                                    rawYb === "tanpa_keranjang" || ord?.hasYellowBasket === false
                                      ? "without"
                                      : rawYb === "dengan_keranjang" || ord?.hasYellowBasket === true
                                      ? "with"
                                      : "unknown";
                                  return (
                                    <div
                                      key={ord.docId || ord.id}
                                      onClick={() => {
                                        if (typeof setSelectedOrderId === "function") {
                                          setOrderNavList(Array.isArray(visiblePublisherOrders) ? visiblePublisherOrders : []);
                                          setSelectedOrderId(ord.docId || ord.id);
                                        }
                                      }}
                                      className={`rounded-2xl border p-4 shadow-xs transition flex flex-col justify-between gap-3 cursor-pointer ${
                                        basketState === "with"
                                          ? "border-amber-300 bg-amber-50/75 hover:border-amber-400"
                                          : "border-slate-200 bg-white hover:border-sky-400"
                                      }`}
                                    >
                                      <div className="space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="px-2.5 py-0.5 rounded-lg bg-white/80 border border-slate-200/70 text-slate-700 text-[11px] font-bold truncate">
                                            {ord.id || "-"} • {ord.brand || "-"}
                                          </span>
                                          <span
                                            className={
                                              "px-2.5 py-0.5 rounded-full border text-[11px] font-semibold shrink-0 " +
                                              (posted
                                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                : "bg-rose-50 text-rose-700 border-rose-200")
                                            }
                                          >
                                            {posted ? "Sudah Diposting" : "Siap Posting"}
                                          </span>
                                        </div>
                                        <h3 className="text-sm font-bold text-slate-900 line-clamp-1">
                                          {ord.title || "Tanpa Judul"}
                                        </h3>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {basketState !== "unknown" && (
                                            <span
                                              className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                                                basketState === "with"
                                                  ? "bg-amber-200/80 text-amber-950 border-amber-300"
                                                  : "bg-slate-100 text-slate-600 border-slate-200"
                                              }`}
                                            >
                                              {basketState === "with" ? "Dengan Keranjang Kuning" : "Tanpa Keranjang Kuning"}
                                            </span>
                                          )}
                                          <span className="text-[11px] text-slate-500 truncate">
                                            {ord.accountName || ord.platform || "TikTok"}
                                          </span>
                                        </div>
                                      </div>
          
                                      <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                                        <span className="text-[11px] text-slate-500 truncate">
                                          {ord.contentType || ord.aspectRatio || "-"}
                                        </span>
          
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (typeof setSelectedOrderId === "function") {
                                              setOrderNavList(Array.isArray(visiblePublisherOrders) ? visiblePublisherOrders : []);
                                              setSelectedOrderId(ord.docId || ord.id);
                                            }
                                          }}
                                          className="px-3 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition cursor-pointer"
                                        >
                                          Detail
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
          
                          {publisherSummaryPopup && (() => {
                            const isHistoryPopup = publisherSummaryPopup === "history";
                            const popupList = (isHistoryPopup ? postedOrdersAll : readyOrdersAll).slice().sort((a, b) => {
                            const msA = parseCardOrderMs(a);
                            const msB = parseCardOrderMs(b);
                            if (msA !== null && msB !== null && msA !== msB) return msB - msA;
                            if (msA !== null && msB === null) return -1;
                            if (msA === null && msB !== null) return 1;
                            return 0;
                          });
                            return (
                                <div
                                  onClick={() => setPublisherSummaryPopup(null)}
                                  className="fixed inset-0 z-50 bg-slate-900/50 flex items-start lg:items-center justify-center p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar"
                                >
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full shrink-0 lg:max-h-[85vh] lg:flex lg:flex-col lg:overflow-hidden shadow-xl"
                                  >
                                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                                    <div>
                                      <h3 className="text-base font-bold text-slate-900">
                                        {isHistoryPopup
                                          ? "Sudah Diposting (Riwayat)"
                                          : "Total Order Siap Posting"}
                                      </h3>
                                      <p className="text-xs text-slate-500">
                                        {isHistoryPopup
                                          ? `Total konten yang sudah dipublikasikan (${popupList.length} konten)`
                                          : `Konten lolos kurasi dan siap diposting (${popupList.length} konten)`}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setPublisherSummaryPopup(null)}
                                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                                    >
                                      <X className="w-4 h-4" />
                                    </button>
                                  </div>
          
                                  <div className="p-5 lg:overflow-y-auto space-y-3 lg:flex-1">
                                    {popupList.length === 0 ? (
                                      <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                                        {isHistoryPopup
                                          ? "Belum ada konten yang sudah dipublikasikan."
                                          : "Belum ada konten yang siap diposting."}
                                      </div>
                                    ) : (
                                      popupList.map((ord) => {
                                        const rawYb = String(ord?.yellowBasketType || "").trim().toLowerCase();
                                        const hasYb = rawYb === "dengan_keranjang" || ord?.hasYellowBasket === true;
                                        return (
                                        <div
                                          key={ord.docId || ord.id}
                                          className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                            hasYb
                                              ? "bg-amber-50/75 border-amber-300/90"
                                              : "border-slate-200"
                                          }`}
                                        >
                                          <div className="space-y-0.5 min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                            <div className={
                                              "text-[11px] font-bold " +
                                              (isHistoryPopup ? "text-sky-700" : "text-emerald-700")
                                            }>
                                              {ord.id || "-"} • {ord.brand || "-"}
                                            </div>
                                            {hasYb && (
                                              <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300/80 px-1.5 py-0.5 rounded-full">
                                                Keranjang Kuning
                                              </span>
                                            )}
                                            </div>
                                            <div className="text-sm font-bold text-slate-900 truncate">
                                              {ord.title || "Tanpa Judul"}
                                            </div>
                                            <div className="text-xs text-slate-500 truncate">
                                              {ord.accountName || ord.platform || "TikTok"} • {ord.contentType || "-"}
                                            </div>
                                          </div>
          
                                          <div className="flex items-center gap-2 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setPublisherSummaryPopup(null);
                                                if (typeof setSelectedOrderId === "function") {
                                                  setOrderNavList(Array.isArray(popupList) ? popupList : []);
                                                  setSelectedOrderId(ord.docId || ord.id);
                                                }
                                              }}
                                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                                            >
                                              Detail
                                            </button>
          
                                          </div>
                                        </div>
                                        );
                                      })
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
          
                          <AnimatePresence mode="wait">
                            {publisherAccountPopup && (
                              <motion.div
                                key="publisher-account-popup-overlay"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.2, ease: "easeOut" }}
                                onClick={() => setPublisherAccountPopup(null)}
                                className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-start lg:items-center justify-center p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar"
                              >
                                <motion.div
                                  key="publisher-account-popup-content"
                                  initial={{ scale: 0.96, opacity: 0, y: 15 }}
                                  animate={{ scale: 1, opacity: 1, y: 0 }}
                                  exit={{ scale: 0.96, opacity: 0, y: 15 }}
                                  transition={{ type: "spring", damping: 20, stiffness: 300, duration: 0.25 }}
                                  style={{ originY: 0 }}
                                  onClick={(e) => e.stopPropagation()}
                                  className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full shrink-0 lg:max-h-[85vh] lg:flex lg:flex-col lg:overflow-hidden shadow-xl"
                                >
                                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                                    <div>
                                      <h3 className="text-base font-bold text-slate-900">
                                        {publisherAccountPopup.accountName || publisherAccountPopup.brandName || "Akun TikTok"}
                                      </h3>
                                      <p className="text-xs text-slate-500">
                                        Daftar konten siap posting ({popupAccountReadyList.length} video siap posting)
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setPublisherAccountPopup(null)}
                                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                                    >
                                      <X className="w-4 h-4" />
                                    </button>
                                  </div>
            
                                  <div className="p-5 lg:overflow-y-auto space-y-3 lg:flex-1">
                                    {popupAccountReadyList.length === 0 ? (
                                      <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                                        0 video siap posting pada akun ini.
                                      </div>
                                    ) : (
                                      popupAccountReadyList.map((ord, idx) => {
                                        const rawYb = String(ord?.yellowBasketType || "").trim().toLowerCase();
                                        const hasYb = rawYb === "dengan_keranjang" || ord?.hasYellowBasket === true;
                                        return (
                                        <motion.div
                                          key={ord.docId || ord.id}
                                          initial={{ opacity: 0, y: 8 }}
                                          animate={{ opacity: 1, y: 0 }}
                                          transition={{ delay: idx * 0.05, duration: 0.2, ease: "easeOut" }}
                                          className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                            hasYb
                                              ? "bg-amber-50/75 border-amber-300/90"
                                              : "border-slate-200"
                                          }`}
                                        >
                                          <div className="space-y-0.5 min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <div className="text-[11px] font-bold text-emerald-700">
                                                {ord.id || "-"} • {ord.brand || "-"}
                                              </div>
                                              {hasYb && (
                                                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300/80 px-1.5 py-0.5 rounded-full">
                                                  Keranjang Kuning
                                                </span>
                                              )}
                                            </div>
                                            <div className="text-sm font-bold text-slate-900 truncate">
                                              {ord.title || "Tanpa Judul"}
                                            </div>
                                            <div className="text-xs text-slate-500 truncate">
                                              {ord.platform || "TikTok"} • {ord.contentType || "-"}
                                            </div>
                                          </div>
            
                                          <div className="flex items-center gap-2 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setPublisherAccountPopup(null);
                                                if (typeof setSelectedOrderId === "function") {
                                                  setOrderNavList(Array.isArray(popupAccountReadyList) ? popupAccountReadyList : []);
                                                  setSelectedOrderId(ord.docId || ord.id);
                                                }
                                              }}
                                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                                            >
                                              Detail
                                            </button>
            
                                          </div>
                                        </motion.div>
                                        );
                                      })
                                    )}
                                  </div>
                                </motion.div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    }
          
          
          
                    return (
                      <>
                        <div className={summaryGridClass}>
                          {summaryCardsConfig.map((card) => (
                            <motion.button
                              key={card.key}
                              whileHover={{ scale: 1.015, y: -1 }}
                              whileTap={{ scale: 0.96 }}
                              transition={{ type: "spring", stiffness: 400, damping: 17 }}
                              type="button"
                              onClick={() => setSummaryPopupKey(card.key)}
                              className={card.cardClass}
                            >
                              <div className={card.labelClass}>{card.title}</div>
                              <div className={card.valueClass}>
                                <AnimatedNumber value={card.count} />
                              </div>
                            </motion.button>
                          ))}
                        </div>

                        <AnimatePresence mode="wait">
                          {activeCardCfg && (
                            <motion.div
                              key="summary-popup-overlay"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.2, ease: "easeOut" }}
                              onClick={() => setSummaryPopupKey(null)}
                              className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-start lg:items-center justify-center p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar"
                            >
                              <motion.div
                                key="summary-popup-content"
                                initial={{ scale: 0.96, opacity: 0, y: 15 }}
                                animate={{ scale: 1, opacity: 1, y: 0 }}
                                exit={{ scale: 0.96, opacity: 0, y: 15 }}
                                transition={{ type: "spring", damping: 20, stiffness: 300, duration: 0.25 }}
                                style={{ originY: 0 }}
                                onClick={(e) => e.stopPropagation()}
                                className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl shrink-0 lg:max-h-[82vh] lg:flex lg:flex-col lg:overflow-hidden"
                              >
                                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                                  <div className="flex items-baseline gap-2.5">
                                    <h3 className="text-base font-bold text-slate-900">{activeCardCfg.title}</h3>
                                    <span className="text-xs font-medium text-slate-500">
                                      {popupOrders.length} konten
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setSummaryPopupKey(null)}
                                    className="px-3 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                                  >
                                    Tutup
                                  </button>
                                </div>

                                <div className="p-5 lg:overflow-y-auto space-y-4 lg:flex-1">
                                  {popupOrders.length === 0 ? (
                                    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                                      Belum ada konten untuk kategori {activeCardCfg.title}.
                                    </div>
                                   ) : (
                                    popupOrderGroups.map((group, gIdx) => (
                                      <motion.div
                                        key={group.key}
                                        initial={{ opacity: 0, x: -8 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: gIdx * 0.05, duration: 0.2, ease: "easeOut" }}
                                        className="space-y-2 pb-3 border-b border-slate-100 last:border-b-0 last:pb-0"
                                      >
                                        <div className="flex items-center justify-between gap-2 pt-0.5">
                                          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                                            {group.label}
                                          </div>
                                          <span className="text-[11px] font-semibold text-slate-400">
                                            {group.orders.length} konten
                                          </span>
                                        </div>
                                        <div className="space-y-2">
                                          {group.orders.map((ord, oIdx) => (
                                            <motion.div
                                              key={ord.docId || ord.id}
                                              initial={{ opacity: 0, y: 4 }}
                                              animate={{ opacity: 1, y: 0 }}
                                              transition={{ delay: (gIdx * 0.05) + (oIdx * 0.05), duration: 0.2, ease: "easeOut" }}
                                            >
                                              {renderPopupOrderCard(ord)}
                                            </motion.div>
                                          ))}
                                        </div>
                                      </motion.div>
                                    ))
                                  )}
                                </div>
                              </motion.div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </>
                    );
                  })()}
          
          
                    {/* Grid Card Akun TikTok (Real-Time dari Firestore) */}
                    {canViewAllTiktokAccounts(currentUser?.role) && !(String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase().includes("publisher") || String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase() === "pub" || String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase() === "penerbit") && (
                    <section className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-baseline gap-2.5">
                          {(String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase().includes("publisher") || String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase() === "pub" || String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase() === "penerbit") ? (
          
                            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-1">
          
                              <p className="text-sm font-semibold text-slate-700">Area Akun TikTok Publisher</p>
          
                              <p className="text-xs text-slate-400">Dikosongkan sementara menunggu penyesuaian tampilan Publisher.</p>
          
                            </div>
          
                          ) : (
          
                            <>
          
                            <h2 className="text-base font-bold text-slate-900">Akun TikTok</h2>
                          <span className="text-xs font-medium text-slate-500">
                            {(tiktokAccounts?.length ?? 0)} akun
                          </span>
                        </>
                        )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="hidden sm:inline text-[11px] text-slate-400">
                            Sinkron real-time • Klik "Buka akun" untuk kelola jenis konten & monitoring order
                          </span>
                        </div>
                      </div>
          
                      {(tiktokAccounts?.length ?? 0) === 0 ? (
                        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center space-y-2">
                          <p className="text-sm font-semibold text-slate-700">Belum ada akun TikTok terdaftar</p>
                          <p className="text-xs text-slate-500">
                            {canCreateTiktokAccount(currentUser?.role)
                              ? 'Klik tombol "+ Tambah Akun TikTok" di atas untuk menambahkan akun pertama Anda.'
                              : "Penambahan akun TikTok baru hanya dapat dilakukan oleh Brand Manager."}
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
                          {(Array.isArray(tiktokAccounts) ? tiktokAccounts : []).map((account, idx) => {
                            const accountOrders = (Array.isArray(orders) ? orders : []).filter((ord) =>
                              isOrderMatchedToTiktokAccount(ord, account)
                            );
                            const isProductionViewer = String(
                              (typeof currentUser !== "undefined" && currentUser?.role) ||
                                (typeof activeRole !== "undefined" ? activeRole : "") ||
                                ""
                            )
                              .trim()
                              .toLowerCase()
                              .includes("production");
          
                            const isReadyOrPostedOrder = (ord) => {
                              if (!ord) return false;
                              const stLow = String(ord?.status || "").trim().toLowerCase();
                              const posted =
                                Boolean(ord?.isPosted) ||
                                Boolean(ord?.postedAt) ||
                                stLow === "sudah diposting" ||
                                stLow === "sudah diupload" ||
                                stLow === "sudah di-upload" ||
                                stLow === "terposting";
                              const ready = stLow === "selesai" || stLow === "siap posting";
                              return posted || ready;
                            };
          
                            const viewerRoleText = String(
                              (typeof currentUser !== "undefined" && currentUser?.role) ||
                                (typeof activeRole !== "undefined" ? activeRole : "") ||
                                ""
                            )
                              .trim()
                              .toLowerCase();
                            const isSmmCardViewer =
                              viewerRoleText.includes("sosial media") ||
                              viewerRoleText.includes("social media") ||
                              viewerRoleText === "smm" ||
                              viewerRoleText === "sosmed";
          
                            const isPostedCardOrder = (ord) => {
                              if (!ord) return false;
                              const stLow = String(ord?.status || "").trim().toLowerCase();
                              return (
                                Boolean(ord?.isPosted) ||
                                Boolean(ord?.postedAt) ||
                                stLow === "sudah diposting" ||
                                stLow === "sudah diupload" ||
                                stLow === "sudah di-upload" ||
                                stLow === "terposting"
                              );
                            };
          
                            const readyToPostCount = accountOrders.filter((ord) => {
                              if (!ord || isPostedCardOrder(ord)) return false;
                              const stLow = String(ord?.status || "").trim().toLowerCase();
                              return stLow === "siap posting" || stLow === "selesai";
                            }).length;
          
                            const inProductionCount = accountOrders.filter(
                              (ord) => !isReadyOrPostedOrder(ord)
                            ).length;
          
                            const needsReviewCount = accountOrders.filter((ord) => {
                              if (!ord || isPostedCardOrder(ord)) return false;
                              const st = String(ord?.status || "").trim();
                              return st === "Review" || st === "Kurasi BM";
                            }).length;
          
                            const cardMetricCount = isProductionViewer
                              ? inProductionCount
                              : isSmmCardViewer
                              ? readyToPostCount
                              : needsReviewCount;
                            const cardMetricLabel = isProductionViewer
                              ? "video dalam produksi"
                              : isSmmCardViewer
                              ? "video siap posting"
                              : "video yang harus di review";
                            const tags = sanitizeContentTypes(
                              Array.isArray(account.contentTypes) ? account.contentTypes : []
                            );
          
                            return (
                              <div
                                key={String(account.docId || account.id || account.accountName || idx) + "_" + idx}
                                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition flex flex-col justify-between gap-4"
                              >
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                      <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
                                        {(account?.logoUrl || account?.brandLogo) ? (
                                          <img
                                            src={account.logoUrl || account.brandLogo}
                                            alt={account?.accountName || account?.brandName || "Logo Akun"}
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          "♪"
                                        )}
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        <div className="font-bold text-sm text-slate-900 truncate">
                                          {account.accountName || account.brandName}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
          
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-medium text-slate-600 truncate">
                                      {account.brandName || "-"}
                                    </span>
                                    <span className="text-[11px] text-slate-400 shrink-0">
                                      {cardMetricCount} {cardMetricLabel}
                                    </span>
                                  </div>
          
                                  {(() => {
                                    if (tags.length === 0) {
                                      return (
                                        <div className="text-[11px] text-slate-400">Belum ada jenis konten</div>
                                      );
                                    }
                                    const pilarTags = tags.filter((t) => PILAR_KONTEN_SET.has(t.toLowerCase()));
                                    const formatTags = tags.filter((t) => FORMAT_KONTEN_SET.has(t.toLowerCase()));
                                    const otherTags = tags.filter(
                                      (t) =>
                                        !PILAR_KONTEN_SET.has(t.toLowerCase()) &&
                                        !FORMAT_KONTEN_SET.has(t.toLowerCase())
                                    );
                                    return (
                                      <div className="space-y-1.5">
                                        {pilarTags.length > 0 && (
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="text-[10px] font-bold text-emerald-700 mr-0.5">Pilar:</span>
                                            {pilarTags.map((tag) => (
                                              <span
                                                key={tag}
                                                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${getContentTypeChipClass(tag, false)}`}
                                              >
                                                {tag}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                        {formatTags.length > 0 && (
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="text-[10px] font-bold text-amber-700 mr-0.5">Format:</span>
                                            {formatTags.map((tag) => (
                                              <span
                                                key={tag}
                                                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${getContentTypeChipClass(tag, false)}`}
                                              >
                                                {tag}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                        {otherTags.length > 0 && (
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="text-[10px] font-bold text-slate-500 mr-0.5">Lainnya:</span>
                                            {otherTags.map((tag) => (
                                              <span
                                                key={tag}
                                                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${getContentTypeChipClass(tag, false)}`}
                                              >
                                                {tag}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>
          
                                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                  <span
                                    className={
                                      "px-2.5 py-1 rounded-md text-xs font-semibold " +
                                      (cardMetricCount > 0
                                        ? (isProductionViewer
                                            ? "bg-amber-50 text-amber-700 border border-amber-200"
                                            : "bg-emerald-50 text-emerald-700 border border-emerald-200")
                                        : "bg-slate-100 text-slate-600")
                                    }
                                  >
                                    {cardMetricCount} {cardMetricLabel}
                                  </span>
          
                                  <button
                                    type="button"
                                    onClick={() => openTiktokAccountManager(account, "monitoring")}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-sky-700 transition cursor-pointer"
                                  >
                                    <span className="whitespace-nowrap shrink-0">Buka akun</span>
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                    )}
          
                    {/* Grid Card Jenis Konten khusus Role Editor */}
                    {(() => {
                      const roleNow = String(
                        (typeof currentUser !== "undefined" && currentUser?.role) ||
                          (typeof activeRole !== "undefined" ? activeRole : "") ||
                          ""
                      )
                        .trim()
                        .toLowerCase();
                      if (!roleNow.includes("editor")) return null;
          
                      const normType = (val) =>
                        String(val || "")
                          .trim()
                          .toLowerCase();
          
                      const extractOrderTypes = (ord) => {
                        const rawList = [];
                        if (Array.isArray(ord?.contentTypes)) rawList.push(...ord.contentTypes);
                        for (const key of [
                          "pillar",
                          "pilarKonten",
                          "contentType",
                          "jenisKonten",
                          "tipeKonten",
                          "category",
                          "contentCategory",
                        ]) {
                          if (ord && ord[key]) rawList.push(ord[key]);
                        }
                        const briefMatch = /(?:^|\n|\|)\s*Pilar:\s*([^|\n]+)/i.exec(String(ord?.brief || ""));
                        if (briefMatch && briefMatch[1]) rawList.push(briefMatch[1].trim());
                        const cleaned =
                          typeof sanitizeContentTypes === "function"
                            ? sanitizeContentTypes(rawList)
                            : rawList.map((x) => String(x || "").trim()).filter(Boolean);
                        return Array.from(new Set(cleaned));
                      };
          
                      const accountTypesRaw = (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).flatMap(
                        (acc) => (Array.isArray(acc?.contentTypes) ? acc.contentTypes : [])
                      );
                      const cleanedAccountTypes =
                        typeof sanitizeContentTypes === "function"
                          ? sanitizeContentTypes(accountTypesRaw)
                          : accountTypesRaw.map((x) => String(x || "").trim()).filter(Boolean);
          
                      const visibleEditorOrders = (Array.isArray(orders) ? orders : []).filter((ord) => {
                        if (!ord) return false;
                        if (typeof currentUser !== "undefined" && currentUser) {
                          return isOrderVisibleToCurrentEditor(ord, currentUser);
                        }
                        return true;
                      });
          
                      const typeMap = new Map();
                      for (const t of cleanedAccountTypes) {
                        const key = normType(t);
                        if (key && !typeMap.has(key)) {
                          typeMap.set(key, { label: t, orders: [] });
                        }
                      }
          
                      for (const ord of visibleEditorOrders) {
                        const oTypes = extractOrderTypes(ord);
                        for (const t of oTypes) {
                          const key = normType(t);
                          if (!key) continue;
                          if (!typeMap.has(key)) {
                            typeMap.set(key, { label: t, orders: [] });
                          }
                          typeMap.get(key).orders.push(ord);
                        }
                      }
          
                      const contentTypeCards = Array.from(typeMap.values()).map((entry) => {
                        const queueAndRevisionOrders = (entry.orders || []).filter((ord) => {
                          const st = String(ord?.status || "").trim();
                          return st === "Antrean" || st === "Revisi";
                        });
                        return {
                          ...entry,
                          orders: queueAndRevisionOrders,
                          queueOrRevisionCount: queueAndRevisionOrders.length,
                        };
                      });
          
                      const activePopupGroup = editorContentPopupType
                        ? contentTypeCards.find(
                            (item) => normType(item.label) === normType(editorContentPopupType)
                          ) || {
                            label: editorContentPopupType,
                            orders: (Array.isArray(orders) ? orders : []).filter((ord) => {
                              if (!ord) return false;
                              const st = String(ord?.status || "").trim();
                              if (st !== "Antrean" && st !== "Revisi") return false;
                              if (typeof currentUser !== "undefined" && currentUser && !isOrderVisibleToCurrentEditor(ord, currentUser)) {
                                return false;
                              }
                              return extractOrderTypes(ord).some(
                                (t) => normType(t) === normType(editorContentPopupType)
                              );
                            }),
                            queueOrRevisionCount: 0,
                          }
                        : null;
          
                      return (
                        <>
                          <section className="space-y-3">
                            {selectedEditorContentType !== "Semua" && (
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => setSelectedEditorContentType("Semua")}
                                  className="text-xs font-semibold text-sky-700 hover:text-sky-800 cursor-pointer"
                                >
                                  Tampilkan semua jenis konten
                                </button>
                              </div>
                            )}
          
                            {contentTypeCards.length === 0 ? (
                              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center">
                                <p className="text-sm font-semibold text-slate-700">
                                  Belum ada jenis konten terdaftar pada akun TikTok
                                </p>
                              </div>
                            ) : (() => {
                              const pillarCards = contentTypeCards.filter((item) =>
                                pilarKontenLowerSet.has(String(item.label || "").trim().toLowerCase())
                              );
                              const formatCards = contentTypeCards.filter(
                                (item) => !pilarKontenLowerSet.has(String(item.label || "").trim().toLowerCase())
                              );
                              const renderTypeCard = (item) => {
                                const isSelected =
                                  normType(selectedEditorContentType) === normType(item.label);
                                const orderCount = item.orders.length;

                                const handleSelectContentType = () => {
                                  setSelectedEditorContentType(item.label);
                                  setEditorContentPopupType(item.label);
                                };

                                return (
                                  <div
                                    key={item.label}
                                    role="button"
                                    tabIndex={0}
                                    title="Klik untuk melihat daftar order Antrean & Revisi"
                                    onClick={handleSelectContentType}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        handleSelectContentType();
                                      }
                                    }}
                                    className={
                                      "text-left rounded-xl border p-3 shadow-2xs transition flex flex-col justify-between gap-2 cursor-pointer " +
                                      (isSelected
                                        ? "bg-sky-50/70 border-sky-500 ring-2 ring-sky-500/20"
                                        : "bg-white border-slate-200 hover:border-slate-300")
                                    }
                                  >
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="font-bold text-xs text-slate-900 truncate" title={item.label}>
                                        {item.label}
                                      </span>
                                      {isSelected && (
                                        <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[9.5px] font-semibold shrink-0">
                                          Dipilih
                                        </span>
                                      )}
                                    </div>

                                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
                                      <span
                                        className={
                                          "px-2 py-0.5 rounded text-[11px] font-semibold " +
                                          (orderCount > 0
                                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                                            : "bg-slate-100 text-slate-600")
                                        }
                                      >
                                        {orderCount} order
                                      </span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleSelectContentType();
                                        }}
                                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                                      >
                                        <span>Pilih</span>
                                        <ChevronRight className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              };

                              return (
                                <div className="space-y-4">
                                  {pillarCards.length > 0 && (
                                    <div className="space-y-2.5">
                                      <div className="w-full py-2.5 px-4 rounded-xl bg-white border border-slate-200 text-emerald-900 text-sm font-extrabold tracking-wide text-center shadow-2xs">
                                        Pilar Konten ({pillarCards.length})
                                      </div>
                                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                                        {pillarCards.map(renderTypeCard)}
                                      </div>
                                    </div>
                                  )}
                                  {formatCards.length > 0 && (
                                    <div className="space-y-2.5">
                                      <div className="w-full py-2.5 px-4 rounded-xl bg-white border border-slate-200 text-amber-900 text-sm font-extrabold tracking-wide text-center shadow-2xs">
                                        Jenis / Format Konten ({formatCards.length})
                                      </div>
                                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                                        {formatCards.map(renderTypeCard)}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </section>
          
                          {activePopupGroup && (
                            <div
                              className="fixed inset-0 z-50 bg-slate-900/50 flex items-start lg:items-center justify-center p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar"
                              onClick={() => setEditorContentPopupType(null)}
                            >
                              <div
                                className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-5 sm:p-6 shadow-xl space-y-4 shrink-0 lg:max-h-[85vh] lg:flex lg:flex-col"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <div className="inline-flex items-center gap-2 flex-wrap">
                                      <h3 className="font-bold text-base text-slate-900">
                                        Order Jenis Konten: {activePopupGroup.label}
                                      </h3>
                                      <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                                        {activePopupGroup.orders.length} order
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                      Daftar order berstatus Antrean & Revisi. Pilih order yang ingin dikerjakan.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setEditorContentPopupType(null)}
                                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
          
                                <div className="lg:overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                                  {activePopupGroup.orders.length === 0 ? (
                                    <div className="p-6 text-center text-sm text-slate-500">
                                      Tidak ada order berstatus Antrean atau Revisi untuk jenis konten ini.
                                    </div>
                                  ) : (() => {
                                    const roleText = String(
                                      (typeof currentUser !== "undefined" && currentUser?.role) ||
                                        (typeof activeRole !== "undefined" ? activeRole : "") ||
                                        ""
                                    )
                                      .trim()
                                      .toLowerCase();
                                    const editorModeActive =
                                      Boolean(typeof isEditor !== "undefined" && isEditor) ||
                                      roleText.includes("editor");
          
                                    const renderPopupOrderRow = (ord) => {
                                      const stLabel = String(ord?.status || "Antrean").trim();
                                      const isRev = stLabel === "Revisi";
                                      const rawAcc = String(
                                        ord?.accountName || ord?.tiktokAccountName || ord?.brand || "-"
                                      ).trim();
                                      const handleAcc = rawAcc
                                        ? rawAcc.startsWith("@")
                                          ? rawAcc
                                          : `@${rawAcc}`
                                        : "-";
                                      const kindLabel = String(
                                        ord?.contentType || ord?.type || ord?.contentCategory || ""
                                      ).trim();
                                      const rawYb = String(ord?.yellowBasketType || "").trim().toLowerCase();
                                      const hasYb = rawYb === "dengan_keranjang" || ord?.hasYellowBasket === true;
          
                                      return (
                                        <div
                                          key={ord.docId || ord.id}
                                          onClick={() => {
                                            if (typeof setShowEditorSubmitTab === "function") {
                                              setShowEditorSubmitTab(false);
                                            }
                                            if (typeof setShowRevisionInput === "function") {
                                              setShowRevisionInput(false);
                                            }
                                            if (typeof setSelectedOrderId === "function") {
                                              setOrderNavList(Array.isArray(activePopupGroup?.orders) ? activePopupGroup.orders : []);
                                              setSelectedOrderId(ord.docId || ord.id);
                                            }
                                            setEditorContentPopupType(null);
                                          }}
                                          className={`p-3.5 transition flex items-center justify-between gap-3 cursor-pointer rounded-xl border ${
                                            hasYb
                                              ? "bg-amber-50/75 border-amber-300/80 my-2 hover:bg-amber-50"
                                              : "bg-white border-sky-200 my-2 hover:bg-sky-50 hover:border-sky-300"
                                          }`}
                                        >
                                          <div className="min-w-0 space-y-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                              <span className="font-semibold text-sm text-slate-900 truncate">
                                                {ord.title || ord.judul || ord.id || "Order Video"}
                                              </span>
                                              {hasYb && (
                                                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300/80 px-1.5 py-0.5 rounded-full shrink-0">
                                                  Keranjang Kuning
                                                </span>
                                              )}
                                              <span
                                                className={
                                                  "px-2 py-0.5 rounded-md text-[11px] font-semibold " +
                                                  (isRev
                                                    ? "bg-rose-50 text-rose-700 border border-rose-200"
                                                    : "bg-sky-50 text-sky-700 border border-sky-200")
                                                }
                                              >
                                                {stLabel}
                                              </span>
                                            </div>
                                            <div className="text-xs text-slate-500 truncate">
                                              {handleAcc} • {ord.platform || "TikTok"}
                                              {kindLabel ? `-${kindLabel}` : ""}
                                              {ord.deadline ? ` • Deadline: ${ord.deadline}` : ""}
                                            </div>
                                          </div>
                                          <span className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shrink-0">
                                            Kerjakan
                                          </span>
                                        </div>
                                      );
                                    };
          
                                    if (!editorModeActive) {
                                      return activePopupGroup.orders.map(renderPopupOrderRow);
                                    }
          
                                    const groupedMap = new Map();
                                    activePopupGroup.orders.forEach((ord) => {
                                      const rawAcc = String(
                                        ord?.accountName || ord?.tiktokAccountName || ord?.brand || "Tanpa Akun"
                                      ).trim();
                                      const handleAcc = rawAcc
                                        ? rawAcc.startsWith("@")
                                          ? rawAcc
                                          : `@${rawAcc}`
                                        : "@akun";
                                      const kindLabel = String(
                                        ord?.contentType ||
                                          ord?.type ||
                                          ord?.contentCategory ||
                                          activePopupGroup?.label ||
                                          "Umum"
                                      ).trim();
                                      const groupKey = `${handleAcc.toLowerCase()}||${kindLabel.toLowerCase()}`;
                                      if (!groupedMap.has(groupKey)) {
                                        groupedMap.set(groupKey, {
                                          key: groupKey,
                                          accountHandle: handleAcc,
                                          contentType: kindLabel,
                                          items: [],
                                        });
                                      }
                                      groupedMap.get(groupKey).items.push(ord);
                                    });
          
                                    return (
                                      <div className="p-3 space-y-3 bg-transparent">
                                        {Array.from(groupedMap.values()).map((grp) => (
                                          <div
                                            key={grp.key}
                                            className="bg-slate-50/70 rounded-xl border border-slate-200 overflow-hidden shadow-2xs"
                                          >
                                            <div className="px-3.5 py-2.5 bg-slate-50/70 border-b border-slate-200/70 flex items-center justify-between gap-2">
                                              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                                <span className="text-xs font-bold text-slate-900 truncate">
                                                  {grp.accountHandle}
                                                </span>
                                                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                                                  {grp.contentType}
                                                </span>
                                              </div>
                                              <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                                                {grp.items.length} order
                                              </span>
                                            </div>
                                            <div className="p-2.5 space-y-2">
                                              {grp.items.map(renderPopupOrderRow)}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    );
                                  })()}
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
          
                    {/* Grid Daftar Order Video Utama */}
                    {(() => {
                      if ((String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase().includes("publisher") || String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase() === "pub" || String((typeof currentUser !== "undefined" && currentUser?.role) || (typeof activeRole !== "undefined" ? activeRole : "") || "").trim().toLowerCase() === "penerbit")) return null;
                      const parseOrderMs = (item) => {
                        const raw = item?.createdAt ?? item?.timestamp ?? item?.updatedAt ?? item?.postedAt ?? null;
                        if (!raw) return null;
                        if (typeof raw === "number") return raw;
                        if (typeof raw?.toMillis === "function") return raw.toMillis();
                        if (typeof raw?.seconds === "number") return raw.seconds * 1000;
                        const dt = Date.parse(raw);
                        return Number.isNaN(dt) ? null : dt;
                      };
          
                      const baseSource = (Array.isArray(orders) ? orders : []).filter((ord) => {
                        if (!ord) return false;
                        const rText = String(
                          (typeof currentUser !== "undefined" && currentUser?.role) ||
                            (typeof activeRole !== "undefined" ? activeRole : "") ||
                            ""
                        )
                          .trim()
                          .toLowerCase();
                        const isBmAccount =
                          rText.includes("brand manager") ||
                          rText.includes("brand management") ||
                          rText === "manager" ||
                          rText === "admin" ||
                          rText === "owner";
                        if (!isBmAccount) {
                          if (rText.includes("editor") && typeof currentUser !== "undefined" && currentUser) {
                            return isOrderVisibleToCurrentEditor(ord, currentUser);
                          }
                          return true;
                        }
          
                        const myUid = String(currentUser?.uid || currentUser?.id || "").trim();
                        const myEmail = String(currentUser?.email || "").trim().toLowerCase();
                        const myName = String(currentUser?.name || "").trim().toLowerCase();
                        const orderUid = String(ord?.requestedByUid || "").trim();
                        const orderEmail = String(ord?.requestedByEmail || "").trim().toLowerCase();
                        const orderReqBy = String(ord?.requestedBy || "").trim().toLowerCase();
          
                        if (orderUid) return Boolean(myUid && orderUid === myUid);
                        if (orderEmail) return Boolean(myEmail && orderEmail === myEmail);
                        if (orderReqBy) return Boolean((myName && orderReqBy === myName) || (myEmail && orderReqBy === myEmail));
                        return false;
                      });
                      const compareOldestFirst = (a, b) => {
                        const msA = parseOrderMs(a.order);
                        const msB = parseOrderMs(b.order);
                        if (msA !== null && msB !== null && msA !== msB) return msA - msB;
                        if (msA !== null && msB === null) return -1;
                        if (msA === null && msB !== null) return 1;
                        return a.index - b.index;
                      };
          
                      const isPostedOrder = (ord) => {
                        const stLow = String(ord?.status || "").trim().toLowerCase();
                        return (
                          Boolean(ord?.isPosted) ||
                          Boolean(ord?.postedAt) ||
                          stLow === "sudah diposting" ||
                          stLow === "sudah diupload" ||
                          stLow === "sudah di-upload" ||
                          stLow === "terposting"
                        );
                      };
          
                      const activeRoleText = String(
                        (typeof currentUser !== "undefined" && currentUser?.role) ||
                          (typeof activeRole !== "undefined" ? activeRole : "") ||
                          ""
                      )
                        .trim()
                        .toLowerCase();
                      const isVideoEditorRole = activeRoleText.includes("editor");
                      const isProductionRole =
                        activeRoleText.includes("production") || activeRoleText.includes("produksi");
                      const isSmmRole =
                        activeRoleText.includes("sosial media") ||
                        activeRoleText.includes("social media") ||
                        activeRoleText === "smm" ||
                        activeRoleText === "sosmed";
          
                      const isReadyToPostOrPostedForProduction = (ord) => {
                        if (!ord) return false;
                        if (isPostedOrder(ord)) return true;
                        const stLow = String(ord?.status || "").trim().toLowerCase();
                        return stLow === "selesai" || stLow === "siap posting";
                      };
          
                      const displayedBrandOrders = (() => {
                        const isHistoryActive = typeof showContentHistory !== "undefined" && showContentHistory;
          
                        if (isProductionRole) {
                          return baseSource
                            .map((order, index) => ({ order, index }))
                            .filter(({ order }) => {
                              if (!order) return false;
                              const doneOrPosted = isReadyToPostOrPostedForProduction(order);
                              return isHistoryActive ? doneOrPosted : !doneOrPosted;
                            })
                            .sort(compareOldestFirst)
                            .map(({ order }) => order);
                        }
          
                        if (isVideoEditorRole) {
                          const isEditorActiveStatus = (ord) => {
                            const st = String(ord?.status || "").trim();
                            return st === "Antrean" || st === "Sedang Dikerjakan" || st === "Revisi";
                          };
          
                          const matchesSelectedContentType = (ord) => {
                            if (
                              typeof selectedEditorContentType === "undefined" ||
                              !selectedEditorContentType ||
                              String(selectedEditorContentType).trim().toLowerCase() === "semua"
                            ) {
                              return true;
                            }
                            const target = String(selectedEditorContentType).trim().toLowerCase();
                            const candidateValues = [];
                            if (Array.isArray(ord?.contentTypes)) candidateValues.push(...ord.contentTypes);
                            for (const key of [
                              "contentType",
                              "jenisKonten",
                              "tipeKonten",
                              "category",
                              "contentCategory",
                            ]) {
                              if (ord && ord[key]) candidateValues.push(ord[key]);
                            }
                            return candidateValues.some(
                              (val) => String(val || "").trim().toLowerCase() === target
                            );
                          };
          
                          if (isHistoryActive) {
                            return baseSource
                              .map((order, index) => ({ order, index }))
                              .filter(({ order }) => {
                                if (!order) return false;
                                if (isEditorActiveStatus(order)) return false;
                                return matchesSelectedContentType(order);
                              })
                              .sort(compareOldestFirst)
                              .map(({ order }) => order);
                          }
          
                          const queueList = baseSource
                            .map((order, index) => ({ order, index }))
                            .filter(
                              ({ order }) =>
                                order &&
                                !isPostedOrder(order) &&
                                String(order.status || "").trim() === "Antrean" &&
                                matchesSelectedContentType(order)
                            )
                            .sort(compareOldestFirst)
                            .map(({ order }) => order);
          
                          const workingList = baseSource
                            .map((order, index) => ({ order, index }))
                            .filter(
                              ({ order }) =>
                                order &&
                                !isPostedOrder(order) &&
                                String(order.status || "").trim() === "Sedang Dikerjakan" &&
                                matchesSelectedContentType(order)
                            )
                            .sort(compareOldestFirst)
                            .map(({ order }) => order);
          
                          const revisionList = baseSource
                            .map((order, index) => ({ order, index }))
                            .filter(
                              ({ order }) =>
                                order &&
                                !isPostedOrder(order) &&
                                String(order.status || "").trim() === "Revisi" &&
                                matchesSelectedContentType(order)
                            )
                            .sort(compareOldestFirst)
                            .map(({ order }) => order);
          
                          return [...queueList, ...workingList, ...revisionList];
                        }
          
                        if (isSmmRole) {
                          const isReviewStageForSmm = (ord) => {
                            const stLow = String(ord?.status || "").trim().toLowerCase();
                            return (
                              stLow === "review" ||
                              stLow === "kurasi bm" ||
                              stLow === "perlu review" ||
                              stLow.includes("review")
                            );
                          };
          
                          const isSmmReadyToPost = (ord) => {
                            if (!ord || isPostedOrder(ord) || isReviewStageForSmm(ord)) return false;
                            const stLow = String(ord?.status || "").trim().toLowerCase();
                            return stLow === "siap posting" || stLow === "selesai";
                          };
          
                          if (isHistoryActive) {
                            return baseSource
                              .map((order, index) => ({ order, index }))
                              .filter(({ order }) => order && isPostedOrder(order))
                              .sort(compareOldestFirst)
                              .map(({ order }) => order);
                          }
          
                          return baseSource
                            .map((order, index) => ({ order, index }))
                            .filter(({ order }) => isSmmReadyToPost(order))
                            .sort(compareOldestFirst)
                            .map(({ order }) => order);
                        }
          
                        const isNeedsBmReviewOrder = (ord) => {
                          if (!ord || isPostedOrder(ord)) return false;
                          const st = String(ord?.status || "").trim();
                          return st === "Review" || st === "Kurasi BM";
                        };
          
                        if (isHistoryActive) {
                          const getBmHistoryRank = (ord) => {
                            if (!ord) return -1;
                            if (isPostedOrder(ord)) return 1;
                            const stLow = String(ord?.status || "").trim().toLowerCase();
                            if (!isNeedsBmReviewOrder(ord) && (stLow === "siap posting" || stLow === "selesai")) {
                              return 0;
                            }
                            return -1;
                          };
          
                          return baseSource
                            .map((order, index) => ({ order, index, historyRank: getBmHistoryRank(order) }))
                            .filter(({ historyRank }) => historyRank === 0 || historyRank === 1)
                            .sort((a, b) => a.historyRank - b.historyRank || compareOldestFirst(a, b))
                            .map(({ order }) => order);
                        }
          
                        return baseSource
                          .map((order, index) => ({ order, index }))
                          .filter(({ order }) => isNeedsBmReviewOrder(order))
                          .sort(compareOldestFirst)
                          .map(({ order }) => order);
                      })();
          
                      return (
                    <>
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-sm sm:text-base font-bold text-slate-900">
                              Produktivitas Tim
                            </h2>
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200/70">
                              {(productivityData.isAdminOrOwner || productivityData.canViewAllTeam) ? "Seluruh Tim" : "Akun Anda"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {(productivityData.isAdminOrOwner || productivityData.canViewAllTeam)
                              ? "Pantau seluruh output, antrean, proses revisi, siap posting, dan tingkat penyelesaian tim."
                              : "Ringkasan output dan progres order konten video"}
                          </p>
                        </div>
          
                        <button
                          type="button"
                          onClick={() => setShowProductivityPanel((prev) => !prev)}
                          className={
                            "px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer shrink-0 self-start sm:self-auto " +
                            (showProductivityPanel
                              ? "bg-sky-600 text-white border-sky-600"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:border-sky-300 hover:text-sky-700")
                          }
                        >
                          {showProductivityPanel ? "Tutup Rekap" : "Lihat Produktivitas"}
                        </button>
                      </div>
          
                      {showProductivityPanel && (
                        <div className="space-y-4 pt-1 border-t border-slate-100">
                          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 pt-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {[
                                { id: "today", label: "Hari Ini" },
                                { id: "7d", label: "7 Hari" },
                                { id: "30d", label: "30 Hari" },
                                { id: "all", label: "Semua" },
                              ].map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => setProductivityRange(p.id)}
                                  className={
                                    "px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer " +
                                    (productivityRange === p.id
                                      ? "bg-slate-900 text-white border-slate-900"
                                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50")
                                  }
                                >
                                  {p.label}
                                </button>
                              ))}
                            </div>
          
                            <div className="flex items-center gap-2 flex-wrap">
                              {(productivityData.isAdminOrOwner || productivityData.canViewAllTeam) && (
                                <select
                                  value={productivityRoleFilter}
                                  onChange={(e) => setProductivityRoleFilter(e.target.value)}
                                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white"
                                >
                                  <option value="Semua">Semua Role</option>
                                  <option value="Team Produksi">Team Produksi</option>
                                  <option value="Video Editor">Video Editor</option>
                                  <option value="Brand Management">Brand Management</option>
                                  <option value="Publisher">Publisher</option>
                                </select>
                              )}
                              <input
                                type="text"
                                value={productivitySearch}
                                onChange={(e) => setProductivitySearch(e.target.value)}
                                placeholder="Cari nama user..."
                                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-700 bg-white w-full sm:w-44"
                              />
                            </div>
                          </div>
          
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                              <div className="text-[11px] font-medium text-slate-500">Total Order</div>
                              <div className="text-lg font-bold text-slate-900 mt-0.5">{productivityData.summary.total}</div>
                            </div>
                            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-3">
                              <div className="text-[11px] font-medium text-emerald-700">Selesai</div>
                              <div className="text-lg font-bold text-emerald-800 mt-0.5">{productivityData.summary.completed}</div>
                            </div>
                            <div className="rounded-xl bg-indigo-50/70 border border-indigo-200/70 p-3">
                              <div className="text-[11px] font-medium text-indigo-700">Menunggu Review</div>
                              <div className="text-lg font-bold text-indigo-800 mt-0.5">{productivityData.summary.review}</div>
                            </div>
                            <div className="rounded-xl bg-amber-50/70 border border-amber-200/70 p-3">
                              <div className="text-[11px] font-medium text-amber-800">Rasio Selesai</div>
                              <div className="text-lg font-bold text-amber-900 mt-0.5">{productivityData.completionRate}%</div>
                            </div>
                          </div>
          
                          {productivityData.rows.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
                              Belum ada data produktivitas pada periode atau filter yang dipilih.
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {productivityData.rows.map((row) => {
                                const isPublisherCard = String(row?.role || "")
                                  .trim()
                                  .toLowerCase()
                                  .includes("publisher");
                                const totalCount = Math.max(0, Number(row.total) || 0);
                                const queueCount = Math.max(0, Number(row.queue) || 0);
                                const progCount = Math.max(0, Number(row.inProgress) || 0);
                                const revCount = Math.max(0, Number(row.revision) || 0);
                                const readyCount = Math.max(0, Number(row.readyToPost) || 0);
                                const postedCount = Math.max(0, Number(row.posted) || 0);
                                const rawDoneCount = Math.max(
                                  0,
                                  Number(row.completed) || (readyCount + postedCount)
                                );
                                const doneCount = isPublisherCard
                                  ? Math.min(totalCount > 0 ? totalCount : postedCount, postedCount)
                                  : rawDoneCount;
                                const pct = isPublisherCard
                                  ? totalCount > 0
                                    ? Math.min(100, Math.max(0, Math.round((doneCount / totalCount) * 100)))
                                    : 0
                                  : Math.min(100, Math.max(0, Number(row.completionRate) || 0));
          
                                const denom =
                                  totalCount > 0
                                    ? totalCount
                                    : Math.max(queueCount + progCount + revCount + readyCount + postedCount + doneCount, 1);
          
                                const isFullyDone = isPublisherCard
                                  ? totalCount > 0 && postedCount >= totalCount
                                  : pct >= 100 ||
                                    (totalCount > 0 && doneCount >= totalCount && revCount === 0 && queueCount === 0);
          
                                const cleanPct = Math.min(100, Math.max(0, Number(pct) || 0));
          
                                let activeReach = 0;
                                let activeStage = "none";
          
                                if (isFullyDone || cleanPct >= 100) {
                                  activeReach = 100;
                                  activeStage = "done";
                                } else if (cleanPct > 0) {
                                  activeReach = Math.min(96, Math.max(8, cleanPct));
                                  if (revCount > 0) {
                                    activeStage = "revision";
                                  } else if (readyCount > 0 || postedCount > 0) {
                                    activeStage = "ready";
                                  } else if (progCount > 0 || (Number(row.review) || 0) > 0) {
                                    activeStage = "progress";
                                  } else {
                                    activeStage = "queue";
                                  }
                                } else if (revCount > 0) {
                                  activeReach = 12;
                                  activeStage = "revision";
                                } else if ((Number(row.review) || 0) > 0 || progCount > 0) {
                                  activeReach = 10;
                                  activeStage = "progress";
                                } else if (queueCount > 0) {
                                  activeReach = 8;
                                  activeStage = "queue";
                                }
          
                                const barStyleClass =
                                  activeStage === "done"
                                    ? "bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500 shadow-sm shadow-emerald-500/25"
                                    : activeStage === "revision"
                                    ? "bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 shadow-sm shadow-rose-500/25"
                                    : activeStage === "ready"
                                    ? "bg-gradient-to-r from-emerald-400 via-teal-500 to-cyan-500 shadow-sm shadow-teal-500/20"
                                    : activeStage === "progress"
                                    ? "bg-gradient-to-r from-sky-400 via-indigo-400 to-emerald-400 shadow-sm shadow-sky-500/20"
                                    : activeStage === "queue"
                                    ? "bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 shadow-sm shadow-amber-400/20"
                                    : "";
          
                                return (
                                  <div
                                    key={`${row.role}-${row.key}`}
                                    className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-2.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <div className="text-sm font-bold text-slate-900 truncate">{row.name}</div>
                                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white border border-slate-200 text-slate-600">
                                          {row.role}
                                        </span>
                                      </div>
                                      <div className="text-right shrink-0">
                                        <div className="text-xs font-bold text-emerald-700">{pct}% Selesai</div>
                                        <div className="text-[11px] text-slate-500">{doneCount}/{totalCount} order</div>
                                      </div>
                                    </div>
          
                                    <div className="space-y-1.5">
                                      <div className="w-full h-3 rounded-full bg-gradient-to-r from-slate-100 via-slate-200/75 to-slate-100 border border-slate-200/90 shadow-inner overflow-hidden flex items-center">
                                        {activeReach <= 0 ? (
                                          <span className="w-2.5 h-1.5 rounded-full bg-slate-300/90 ml-1" />
                                        ) : (
                                          <div
                                            className={`h-full rounded-full ${barStyleClass} transition-all duration-500 ease-out relative flex items-center justify-end`}
                                            style={{ width: `${activeReach}%` }}
                                          >
                                            <span className="absolute inset-0 bg-gradient-to-b from-white/35 via-white/10 to-transparent pointer-events-none" />
                                            <span className="w-1.5 h-1.5 rounded-full bg-white/90 mr-1 shrink-0" />
                                          </div>
                                        )}
                                      </div>
          
                                      {(queueCount > 0 || revCount > 0) && (
                                        <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
                                          {queueCount > 0 ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 font-semibold">
                                              <span className="w-2 h-2 rounded-full bg-amber-400" />
                                              Antrean: {queueCount}
                                            </span>
                                          ) : (
                                            <span />
                                          )}
          
                                          {revCount > 0 && (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-gradient-to-r from-orange-50 to-rose-50 text-rose-700 border border-rose-200/80 font-semibold">
                                              <span className="w-2 h-2 rounded-full bg-gradient-to-r from-orange-500 to-rose-500" />
                                              Revisi: {revCount}/{denom} konten
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
          
                                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 pt-0.5 flex-wrap">
                                      <span>Antrean: <b>{row.queue}</b></span>
                                      <span>Proses: <b>{row.inProgress}</b></span>
                                      <span>Review: <b>{row.review}</b></span>
                                      <span>Revisi: <b className="text-rose-600">{row.revision}</b></span>
                                      <span>Siap Posting: <b className="text-emerald-700">{row.readyToPost}</b></span>
                                      <span>Diposting: <b className="text-sky-700">{row.posted}</b></span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </section>
          
                    <section className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-baseline gap-2.5 min-w-0">
                          <h2 className="text-base font-bold text-slate-900 truncate">
                            {showContentHistory ? "Riwayat Konten" : "Daftar Order Video"}
                          </h2>
                          <span className="text-xs font-medium text-slate-500 shrink-0">
                            {(displayedBrandOrders?.length ?? 0)} order
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {Boolean(isEditor || String(currentUser?.role || "").toLowerCase().includes("editor")) && (
                            <select
                              value={editorPillarFilter}
                              onChange={(e) => setEditorPillarFilter(e.target.value)}
                              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-emerald-200 bg-emerald-50/70 text-emerald-900 focus:border-emerald-400 focus:outline-none cursor-pointer"
                            >
                              <option value="Semua">Semua Pilar</option>
                              {PILAR_KONTEN_TYPES.map((p) => (
                                <option key={p} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => setShowContentHistory((prev) => !prev)}
                            className={
                              "px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer shrink-0 " +
                              (showContentHistory
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:text-sky-700")
                            }
                          >
                            Riwayat Konten
                          </button>
                        </div>
                      </div>
          
                      {(displayedBrandOrders?.length ?? 0) === 0 ? (
                        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-1.5">
                          <p className="text-sm font-semibold text-slate-700">Belum ada order video yang tampil</p>
                          <p className="text-xs text-slate-500">
                            Klik tombol "+ Buat Order Video" untuk membuat order baru atau ubah filter pencarian.
                          </p>
                        </div>
                      ) : (() => {
                          const roleText = String(
                            (typeof currentUser !== "undefined" && currentUser?.role) ||
                              (typeof activeRole !== "undefined" ? activeRole : "") ||
                              ""
                          )
                            .trim()
                            .toLowerCase();
                          const editorModeActive =
                            Boolean(typeof isEditor !== "undefined" && isEditor) ||
                            roleText.includes("editor");
          
                          if (!editorModeActive) {
                            return (
                              <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
                          {displayedBrandOrders.map((ord) => {
                            const stLowCard = String(ord?.status || "").trim().toLowerCase();
                            const isPostedCard =
                              Boolean(ord?.isPosted) ||
                              Boolean(ord?.postedAt) ||
                              stLowCard === "sudah diposting" ||
                              stLowCard === "sudah diupload" ||
                              stLowCard === "sudah di-upload" ||
                              stLowCard === "terposting";
                            const isReadyToPostCard =
                              !isPostedCard &&
                              stLowCard !== "review" &&
                              stLowCard !== "kurasi bm" &&
                              !stLowCard.includes("review") &&
                              (stLowCard === "siap posting" || stLowCard === "selesai");
                            const baseStCfg = STATUS_CONFIG[ord.status] || {
                              label: ord.status || "Antrean",
                              badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                              dotClass: "bg-slate-500",
                            };
                            const stCfg = isSmmRole
                              ? isPostedCard
                                ? {
                                    label: "Terposting",
                                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                                    dotClass: "bg-slate-500",
                                  }
                                : isReadyToPostCard
                                ? {
                                    label: "Siap Posting",
                                    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
                                    dotClass: "bg-emerald-500",
                                  }
                                : baseStCfg
                              : isReadyToPostCard
                              ? {
                                  label: "Siap Posting",
                                  badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
                                  dotClass: "bg-emerald-500",
                                }
                              : isPostedCard
                              ? {
                                  label: "Terposting",
                                  badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                                  dotClass: "bg-slate-500",
                                }
                              : baseStCfg;
                            const rawYbCard = String(ord?.yellowBasketType || "").trim().toLowerCase();
                            const hasYbCard = rawYbCard === "dengan_keranjang" || ord?.hasYellowBasket === true;
                            const cardBorderClass = hasYbCard
                              ? "bg-amber-50/75 rounded-2xl border border-amber-300/90 p-5 shadow-xs hover:border-amber-400 transition flex flex-col justify-between gap-3 cursor-pointer"
                              : isSmmRole
                              ? isPostedCard
                                ? "bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition flex flex-col justify-between gap-3 cursor-pointer"
                                : "bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs hover:border-emerald-400 transition flex flex-col justify-between gap-3 cursor-pointer"
                              : "bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-sky-300 transition flex flex-col justify-between gap-3 cursor-pointer";
                            return (
                              <div
                                key={ord.docId || ord.id}
                                onClick={() => {
                                  if (typeof setShowEditorSubmitTab === "function") setShowEditorSubmitTab(false);
                                  if (typeof setShowRevisionInput === "function") setShowRevisionInput(false);
                                  setOrderNavList(Array.isArray(displayedBrandOrders) ? displayedBrandOrders : []);
                                  if (typeof setSelectedOrderId === "function") setSelectedOrderId(ord.docId || ord.id);
                                }}
                                className={cardBorderClass}
                              >
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className={
                                      isSmmRole
                                        ? isPostedCard
                                          ? "text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md"
                                          : "text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md"
                                        : "text-[11px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md"
                                    }>
                                      {ord.id || "ORDER"}
                                    </span>
                                    <span className={"inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border " + stCfg.badgeClass}>
                                      <span className={"w-1.5 h-1.5 rounded-full " + stCfg.dotClass} />
                                      {stCfg.label}
                                    </span>
                                  </div>
                                  <h3 className="text-sm font-bold text-slate-900 line-clamp-2">{ord.title || "Untitled Order"}</h3>
                                  <p className="text-xs text-slate-500 truncate">{ord.brand || "-"} • {ord.platform || "TikTok"}</p>
                                </div>
                                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                                  <span>{ord.contentType || ord.type || "Konten"}</span>
                                  <span className={isSmmRole && !isPostedCard ? "font-semibold text-emerald-700" : "font-semibold text-sky-700"}>
                                    {isSmmRole && !isPostedCard ? "Posting →" : "Detail →"}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                              </div>
                            );
                          }
          
                          const getOrdPillar = (ord) => {
                            const direct = String(ord?.pillar || ord?.pilarKonten || "").trim();
                            if (direct) return direct;
                            const m = /(?:^|\n|\|)\s*Pilar:\s*([^|\n]+)/i.exec(String(ord?.brief || ""));
                            if (m && m[1]) return m[1].trim();
                            for (const k of ["contentType", "category", "contentCategory"]) {
                              const v = String(ord?.[k] || "").trim();
                              if (v && pilarKontenLowerSet.has(v.toLowerCase())) return v;
                            }
                            return "";
                          };

                          const editorFilteredOrders =
                            editorPillarFilter && editorPillarFilter !== "Semua"
                              ? (displayedBrandOrders || []).filter(
                                  (ord) => getOrdPillar(ord).toLowerCase() === editorPillarFilter.toLowerCase()
                                )
                              : displayedBrandOrders || [];

                          const editorGroupsMap = new Map();
                          editorFilteredOrders.forEach((ord) => {
                            const rawAcc = String(
                              ord?.accountName || ord?.tiktokAccountName || ord?.brand || "Tanpa Akun"
                            ).trim();
                            const handleAcc = rawAcc
                              ? rawAcc.startsWith("@")
                                ? rawAcc
                                : `@${rawAcc}`
                              : "@akun";
                            const kindLabel = String(
                              getOrdPillar(ord) || ord?.contentType || ord?.type || ord?.contentCategory || "Umum"
                            ).trim();
                            const groupKey = `${handleAcc.toLowerCase()}||${kindLabel.toLowerCase()}`;
                            if (!editorGroupsMap.has(groupKey)) {
                              editorGroupsMap.set(groupKey, {
                                key: groupKey,
                                accountHandle: handleAcc,
                                contentType: kindLabel,
                                items: [],
                              });
                            }
                            editorGroupsMap.get(groupKey).items.push(ord);
                          });
          
                          return (
                            <div className="space-y-6">
                              {Array.from(editorGroupsMap.values()).map((grp) => {
                                const displayedBrandOrders = grp.items;
                                return (
                                  <div
                                    key={grp.key}
                                    className="bg-slate-50/70 rounded-2xl border border-slate-200/90 p-4 space-y-3.5"
                                  >
                                    <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-slate-200/80">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-sm font-bold text-slate-900">
                                          {grp.accountHandle}
                                        </span>
                                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold">
                                          {grp.contentType}
                                        </span>
                                      </div>
                                      <span className="text-xs font-semibold text-slate-500">
                                        {grp.items.length} order
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
                          {displayedBrandOrders.map((ord) => {
                            const stLowCard = String(ord?.status || "").trim().toLowerCase();
                            const isPostedCard =
                              Boolean(ord?.isPosted) ||
                              Boolean(ord?.postedAt) ||
                              stLowCard === "sudah diposting" ||
                              stLowCard === "sudah diupload" ||
                              stLowCard === "sudah di-upload" ||
                              stLowCard === "terposting";
                            const isReadyToPostCard =
                              !isPostedCard &&
                              stLowCard !== "review" &&
                              stLowCard !== "kurasi bm" &&
                              !stLowCard.includes("review") &&
                              (stLowCard === "siap posting" || stLowCard === "selesai");
                            const baseStCfg = STATUS_CONFIG[ord.status] || {
                              label: ord.status || "Antrean",
                              badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                              dotClass: "bg-slate-500",
                            };
                            const stCfg = isSmmRole
                              ? isPostedCard
                                ? {
                                    label: "Terposting",
                                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                                    dotClass: "bg-slate-500",
                                  }
                                : isReadyToPostCard
                                ? {
                                    label: "Siap Posting",
                                    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
                                    dotClass: "bg-emerald-500",
                                  }
                                : baseStCfg
                              : isReadyToPostCard
                              ? {
                                  label: "Siap Posting",
                                  badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
                                  dotClass: "bg-emerald-500",
                                }
                              : isPostedCard
                              ? {
                                  label: "Terposting",
                                  badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                                  dotClass: "bg-slate-500",
                                }
                              : baseStCfg;
                            const rawYbCard = String(ord?.yellowBasketType || "").trim().toLowerCase();
                            const hasYbCard = rawYbCard === "dengan_keranjang" || ord?.hasYellowBasket === true;
                            const cardBorderClass = hasYbCard
                              ? "bg-amber-50/75 rounded-2xl border border-amber-300/90 p-5 shadow-xs hover:border-amber-400 transition flex flex-col justify-between gap-3 cursor-pointer"
                              : isSmmRole
                              ? isPostedCard
                                ? "bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition flex flex-col justify-between gap-3 cursor-pointer"
                                : "bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs hover:border-emerald-400 transition flex flex-col justify-between gap-3 cursor-pointer"
                              : "bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-sky-300 transition flex flex-col justify-between gap-3 cursor-pointer";
                            return (
                              <div
                                key={ord.docId || ord.id}
                                onClick={() => {
                                  if (typeof setShowEditorSubmitTab === "function") setShowEditorSubmitTab(false);
                                  if (typeof setShowRevisionInput === "function") setShowRevisionInput(false);
                                  setOrderNavList(Array.isArray(displayedBrandOrders) ? displayedBrandOrders : []);
                                  if (typeof setSelectedOrderId === "function") setSelectedOrderId(ord.docId || ord.id);
                                }}
                                className={cardBorderClass}
                              >
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className={
                                      isSmmRole
                                        ? isPostedCard
                                          ? "text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md"
                                          : "text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md"
                                        : "text-[11px] font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md"
                                    }>
                                      {ord.id || "ORDER"}
                                    </span>
                                    <span className={"inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border " + stCfg.badgeClass}>
                                      <span className={"w-1.5 h-1.5 rounded-full " + stCfg.dotClass} />
                                      {stCfg.label}
                                    </span>
                                  </div>
                                  <h3 className="text-sm font-bold text-slate-900 line-clamp-2">{ord.title || "Untitled Order"}</h3>
                                  <p className="text-xs text-slate-500 truncate">{ord.brand || "-"} • {ord.platform || "TikTok"}</p>
                                </div>
                                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                                  <span>{ord.contentType || ord.type || "Konten"}</span>
                                  <span className={isSmmRole && !isPostedCard ? "font-semibold text-emerald-700" : "font-semibold text-sky-700"}>
                                    {isSmmRole && !isPostedCard ? "Posting →" : "Detail →"}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                    </section>
                    </>);
                    })()}
            </>)}
                </main>

                {isProfileModalOpen && (
                  <div className="fixed inset-0 z-[65] flex items-start sm:items-center justify-center p-4 pt-14 pb-24 lg:p-0 overflow-y-auto no-scrollbar lg:block">
                    <div
                      onClick={handleCloseProfileModal}
                      className="fixed inset-0 bg-slate-900/45 lg:bg-slate-900/15"
                    />
                    <form
                      onSubmit={handleSaveProfile}
                      style={
                        profilePopupPos.centered
                          ? undefined
                          : {
                              left: `${profilePopupPos.left}px`,
                              bottom: `${profilePopupPos.bottom}px`,
                              width: `${profilePopupPos.width}px`,
                              maxHeight: "calc(100vh - 32px)",
                            }
                      }
                      className={`${
                        profilePopupPos.centered
                          ? "relative w-full max-w-[416px] shrink-0"
                          : "fixed origin-bottom-left lg:overflow-y-auto"
                      } z-10 bg-white rounded-2xl border border-sky-100 p-4 sm:p-5 shadow-2xl space-y-3.5 no-scrollbar`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="font-bold text-base text-slate-900">Profil & Foto Akun</h3>
                        </div>
                        <button
                          type="button"
                          onClick={handleCloseProfileModal}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-4 pt-1">
                        {profilePhotoDraft ? (
                          <img
                            src={profilePhotoDraft}
                            alt={profileNameDraft || "Foto Profil"}
                            className="w-16 h-16 rounded-full object-cover border border-sky-200 shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-full bg-sky-100 border border-sky-200 text-sky-800 font-bold text-lg flex items-center justify-center shrink-0">
                            {String(profileNameDraft || displayUserName).trim().charAt(0).toUpperCase() || "U"}
                          </div>
                        )}
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <label className="inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-bold bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 cursor-pointer transition">
                            <span>Pilih Foto Profil</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={handleProfilePhotoChange}
                              className="hidden"
                            />
                          </label>
                          <p className="text-[11px] text-slate-500">
                            Maksimal <span className="font-semibold text-slate-700">5 MB</span> (JPG, PNG, WebP). Otomatis dikompres &amp; tersinkron di semua browser.
                          </p>
                          {profilePhotoDraft && (
                            <button
                              type="button"
                              onClick={() => { setProfilePhotoDraft(""); setProfileError(""); }}
                              className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                            >
                              Hapus foto profil
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-slate-700">Nama Tampilan</label>
                        <input
                          type="text"
                          value={profileNameDraft}
                          onChange={(e) => setProfileNameDraft(e.target.value)}
                          placeholder="Masukkan nama tampilan"
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-slate-700">Email</label>
                          <input
                            type="email"
                            value={profileEmailDraft}
                            onChange={(e) => setProfileEmailDraft(e.target.value)}
                            placeholder="nama@email.com"
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-slate-700">No. WA</label>
                          <input
                            type="text"
                            value={profileWaDraft}
                            onChange={(e) => setProfileWaDraft(e.target.value)}
                            placeholder="628xxxxxxxxxx"
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-slate-700">Tema Tampilan</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setProfileThemeDraft("liquidglass");
                              document.documentElement.dataset.theme = "liquidglass";
                            }}
                            className={`px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                              profileThemeDraft === "liquidglass"
                                ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400/25 text-amber-950"
                                : "bg-white border-slate-200 hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <div className="text-xs font-bold">Liquid Glass</div>
                            <div className="text-[10.5px] text-slate-500">Default · Efek kaca Apple</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setProfileThemeDraft("default");
                              document.documentElement.dataset.theme = "default";
                            }}
                            className={`px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                              profileThemeDraft === "default"
                                ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400/25 text-amber-950"
                                : "bg-white border-slate-200 hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <div className="text-xs font-bold">Standar</div>
                            <div className="text-[10.5px] text-slate-500">Tanpa efek Liquid Glass</div>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-slate-700">Mode Warna (Lokal)</label>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setProfileModeDraft("system");
                              document.documentElement.dataset.mode = resolveEffectiveMode("system");
                            }}
                            className={`px-2.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                              profileModeDraft === "system"
                                ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400/25 text-amber-950"
                                : "bg-white border-slate-200 hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <div className="text-xs font-bold">Sistem</div>
                            <div className="text-[10px] text-slate-500">Ikuti OS</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setProfileModeDraft("light");
                              document.documentElement.dataset.mode = "light";
                            }}
                            className={`px-2.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                              profileModeDraft === "light"
                                ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400/25 text-amber-950"
                                : "bg-white border-slate-200 hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <div className="text-xs font-bold">Terang</div>
                            <div className="text-[10px] text-slate-500">Light</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setProfileModeDraft("dark");
                              document.documentElement.dataset.mode = "dark";
                            }}
                            className={`px-2.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                              profileModeDraft === "dark"
                                ? "bg-amber-50 border-amber-400 ring-2 ring-amber-400/25 text-amber-950"
                                : "bg-white border-slate-200 hover:border-slate-300 text-slate-700"
                            }`}
                          >
                            <div className="text-xs font-bold">Gelap</div>
                            <div className="text-[10px] text-slate-500">Dark</div>
                          </button>
                        </div>
                      </div>

                      {profileError && (
                        <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                          {profileError}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={handleCloseProfileModal}
                          className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={isSavingProfile}
                          className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                        >
                          {isSavingProfile ? "Menyimpan..." : "Simpan Profil"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}
          
                {isNewOrderOpen && (
                  <div className="fixed inset-0 z-40 bg-slate-900/40 flex items-start lg:items-center justify-center p-3 sm:p-4 overflow-y-auto no-scrollbar">
                    <div className="bg-white rounded-2xl border border-sky-100 max-w-lg w-full my-auto shadow-xl flex flex-col lg:max-h-[90dvh] lg:overflow-hidden" style={{ backgroundImage: "linear-gradient(145deg, rgba(255, 255, 255, 0.92) 0%, rgba(240, 249, 255, 0.35) 58%, rgba(254, 243, 199, 0.38) 100%)" }}>
                      <div className="flex items-center justify-between px-5 sm:px-6 pt-5 pb-3 border-b border-slate-100/80 shrink-0">
                        <h3 className="font-bold text-base text-slate-900">Buat Order Video Vertikal (9:16)</h3>
                        <button type="button" onClick={() => { setIsNewOrderOpen(false); setSelectedOrderAccounts([]); setNewRawFootageByAccount({}); setNewPillar(""); setNewContentType(""); }} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
                      </div>
                      <form onSubmit={(e) => { if (typeof handleCreateOrder === "function") return handleCreateOrder(e); e.preventDefault(); }} className="space-y-3.5 px-5 sm:px-6 py-4 lg:overflow-y-auto no-scrollbar">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="relative">
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Akun Tiktok</label>
                            <div className="relative">
                              <div className="relative flex items-center">
                                <input
                                  type="text"
                                  required
                                  value={newBrand}
                                  onClick={() => setIsTiktokDropdownOpen(true)}
                                  onFocus={() => setIsTiktokDropdownOpen(true)}
                                  onBlur={() => setTimeout(() => setIsTiktokDropdownOpen(false), 160)}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setNewBrand(val);
                                    setIsTiktokDropdownOpen(true);
                                    const found = (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).find(
                                      (acc) =>
                                        String(acc?.accountName || "").toLowerCase() === val.trim().toLowerCase() ||
                                        String(acc?.brandName || "").toLowerCase() === val.trim().toLowerCase()
                                    );
                                    if (found) {
                                      const cleanTypes = sanitizeContentTypes(found.contentTypes);
                                      if ((cleanTypes?.length ?? 0) > 0) {
                                        setNewContentType(cleanTypes[0]);
                                      }
                                    }
                                  }}
                                  placeholder="Pilih atau ketik @akun / brand..."
                                  autoComplete="off"
                                  className="w-full px-3 py-2 pr-14 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 transition text-sm bg-white"
                                />
                                {newBrand && (
                                  <button
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      setNewBrand("");
                                      setNewContentType("");
                                      setIsTiktokDropdownOpen(true);
                                    }}
                                    title="Reset & tampilkan semua akun"
                                    className="absolute right-2 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 rounded bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>
                            {isTiktokDropdownOpen && (
                              <div
                                className="absolute left-0 right-0 mt-1.5 z-30 max-h-56 overflow-y-auto rounded-xl bg-white border border-slate-300 shadow-2xl py-1 transition-all duration-150"
                              >
                                {(Array.isArray(tiktokAccounts) ? tiktokAccounts : [])
                                  .filter((acc) => {
                                    const q = (newBrand || "").trim().toLowerCase();
                                    if (!q) return true;
                                    const bName = String(acc?.brandName || "").toLowerCase();
                                    const aName = String(acc?.accountName || "").toLowerCase();
                                    const isExactSelected = bName === q || aName === q;
                                    if (isExactSelected) return true;
                                    return bName.includes(q) || aName.includes(q);
                                  })
                                  .map((acc) => {
                                    const cleanTypes = sanitizeContentTypes(acc.contentTypes);
                                    return (
                                      <button
                                        key={acc.id}
                                        type="button"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          setNewBrand(acc.accountName);
                                          setNewPillar("");
                                          setNewContentType("");
                                          setIsTiktokDropdownOpen(false);
                                        }}
                                        className="w-full text-left px-3.5 py-2 hover:bg-sky-50/80 transition flex flex-col cursor-pointer border-b border-slate-50 last:border-b-0"
                                      >
                                        <span className="text-xs font-bold text-slate-900 leading-tight">
                                          {acc.brandName}
                                        </span>
                                        <span className="text-[11px] font-medium text-sky-700 leading-tight mt-0.5">
                                          {acc.accountName}
                                        </span>
                                      </button>
                                    );
                                  })}
                                {(tiktokAccounts?.length ?? 0) === 0 && (
                                  <div className="px-3.5 py-2.5 text-xs text-slate-500">
                                    Belum ada akun TikTok. Klik "+ Tambah Akun TikTok".
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Platform</label>
                            <select value="TikTok" onChange={() => setNewPlatform("TikTok")} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 text-slate-800">
                              <option value="TikTok">TikTok</option>
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Pilar konten</label>
                            <select
                              value={orderModalPillarOptions.includes(newPillar) ? newPillar : ""}
                              onChange={(e) => setNewPillar(e.target.value)}
                              disabled={orderModalPillarOptions.length === 0}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 transition text-sm bg-white text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                            >
                              <option value="">{orderModalPillarOptions.length === 0 ? "Pilih akun TikTok dulu" : "Pilih pilar konten"}</option>
                              {orderModalPillarOptions.map((p, idx) => (
                                <option key={String(p) + "_" + idx} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis konten</label>
                            <select
                              value={orderModalFormatOptions.includes(newContentType) ? newContentType : ""}
                              onChange={(e) => setNewContentType(e.target.value)}
                              disabled={orderModalFormatOptions.length === 0}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 transition text-sm bg-white text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                            >
                              <option value="">{orderModalFormatOptions.length === 0 ? "Pilih akun TikTok dulu" : "Pilih jenis konten"}</option>
                              {orderModalFormatOptions.map((ct, idx) => (
                                <option key={String(ct) + "_" + idx} value={ct}>
                                  {ct}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Opsi Keranjang Kuning</label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setNewYellowBasket("dengan_keranjang")}
                              className={`px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                newYellowBasket === "dengan_keranjang"
                                  ? "bg-amber-50 border-amber-400 text-amber-900 shadow-2xs"
                                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full ${newYellowBasket === "dengan_keranjang" ? "bg-amber-500" : "bg-slate-300"}`} />
                              Video dengan Keranjang Kuning
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewYellowBasket("tanpa_keranjang")}
                              className={`px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                newYellowBasket === "tanpa_keranjang"
                                  ? "bg-slate-900 border-slate-900 text-white shadow-2xs"
                                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full ${newYellowBasket === "tanpa_keranjang" ? "bg-sky-400" : "bg-slate-300"}`} />
                              Video tanpa Keranjang Kuning
                            </button>
                          </div>
                        </div>
                        {(() => {
                          const list = Array.isArray(tiktokAccounts) ? tiktokAccounts : [];
                          const getTypesForAcc = (acc) => {
                            const rawTypes =
                              typeof sanitizeContentTypes === "function"
                                ? sanitizeContentTypes(acc?.contentTypes)
                                : Array.isArray(acc?.contentTypes)
                                ? acc.contentTypes
                                : [];
                            return (Array.isArray(rawTypes) ? rawTypes : [])
                              .map((t) => String(t || "").trim())
                              .filter(Boolean);
                          };
          
                          const primaryAccName =
                            (selectedOrderAccounts && selectedOrderAccounts[0]) || newBrand || "";
                          const primaryObj = list.find(
                            (a) =>
                              String(a?.accountName || "").trim().toLowerCase() ===
                                String(primaryAccName).trim().toLowerCase() ||
                              String(a?.brandName || "").trim().toLowerCase() ===
                                String(primaryAccName).trim().toLowerCase()
                          );
                          const primaryTypes = getTypesForAcc(primaryObj);
                          const activeContentType = String(
                            newContentType || newPillar || ""
                          ).trim();
          
                          const sameCategoryAccounts = activeContentType
                            ? list.filter((a) =>
                                getTypesForAcc(a).some(
                                  (t) => t.toLowerCase() === activeContentType.toLowerCase()
                                )
                              )
                            : primaryAccName
                            ? list.filter(
                                (a) =>
                                  String(a?.accountName || "").trim().toLowerCase() ===
                                  String(primaryAccName).trim().toLowerCase()
                              )
                            : [];
          
                          if (!activeContentType && sameCategoryAccounts.length === 0) return null;
          
                          const toggleAccountSelection = (accName) => {
                            const cleanAcc = String(accName || "").trim();
                            if (!cleanAcc) return;
                            setSelectedOrderAccounts((prev) => {
                              const base =
                                Array.isArray(prev) && prev.length > 0
                                  ? prev
                                  : newBrand
                                  ? [newBrand]
                                  : [];
                              const exists = base.some(
                                (x) => String(x).toLowerCase() === cleanAcc.toLowerCase()
                              );
                              let next;
                              if (exists) {
                                if (base.length === 1) return base;
                                next = base.filter(
                                  (x) => String(x).toLowerCase() !== cleanAcc.toLowerCase()
                                );
                              } else {
                                next = [...base, cleanAcc];
                              }
                              setNewBrand(next[0] || "");
                              return next;
                            });
                          };
          
                          const currentSelected =
                            selectedOrderAccounts && selectedOrderAccounts.length > 0
                              ? selectedOrderAccounts
                              : newBrand
                              ? [newBrand]
                              : [];
          
                          return (
                            <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                                <span>
                                  Akun dengan jenis konten{" "}
                                  <strong className="text-slate-800">{activeContentType || "-"}</strong>{" "}
                                  <span className="text-slate-500">({currentSelected.length} dipilih)</span>
                                </span>
                                {sameCategoryAccounts.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const allNames = sameCategoryAccounts
                                        .map((a) => String(a?.accountName || "").trim())
                                        .filter(Boolean);
                                      setSelectedOrderAccounts(allNames);
                                      if (allNames[0]) setNewBrand(allNames[0]);
                                    }}
                                    className="text-sky-700 font-semibold hover:underline cursor-pointer whitespace-nowrap"
                                  >
                                    Pilih semua ({sameCategoryAccounts.length})
                                  </button>
                                )}
                              </div>
                              {sameCategoryAccounts.length > 1 && (
                                <div className="flex flex-row flex-wrap items-center gap-1.5">
                                  {sameCategoryAccounts.map((acc) => {
                                    const accName = String(acc?.accountName || "").trim();
                                    const isChecked = currentSelected.some(
                                      (s) => String(s).toLowerCase() === accName.toLowerCase()
                                    );
                                    return (
                                      <button
                                        key={acc.id || accName}
                                        type="button"
                                        onClick={() => toggleAccountSelection(accName)}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                                          isChecked
                                            ? "bg-sky-600 text-white border-sky-600 shadow-2xs"
                                            : "bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:bg-sky-50"
                                        }`}
                                      >
                                        <span>{isChecked ? "✓" : "+"}</span>
                                        <span>{accName}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah Konten / Batch (1 - 20)</label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={batchCount}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (Number.isNaN(val)) {
                                setBatchCount(1);
                              } else {
                                setBatchCount(Math.min(20, Math.max(1, val)));
                              }
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                          />
                          <p className="text-[11px] text-slate-500 mt-1">Maksimal 20 video dalam 1 kali kirim. Setiap video akan dibuatkan item order terpisah agar Video Editor bisa submit hasilnya per video.</p>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Konten</label>
                          <input type="text" required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Contoh: Hook 3 Detik Promo Spesial" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Link Referensi (Opsional)</label>
                          <input type="url" value={newReferenceUrl} onChange={(e) => setNewReferenceUrl(e.target.value)} placeholder="https://..." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Brief & Catatan Visual</label>
                          <textarea required rows={3} value={newBrief} onChange={(e) => setNewBrief(e.target.value)} placeholder="Tulis hook, pacing, caption, atau referensi gaya edit..." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Link RAW Footage {selectedOrderAccounts.length > 1 ? `(${selectedOrderAccounts.length} akun)` : ""} <span className="text-rose-600">*</span>
                          </label>
                          {selectedOrderAccounts.length > 1 ? (
                            <div className="space-y-2 rounded-xl border border-sky-100 bg-sky-50/40 p-2.5">
                              {selectedOrderAccounts.map((accName) => {
                                const accVal =
                                  newRawFootageByAccount[accName] !== undefined
                                    ? newRawFootageByAccount[accName]
                                    : "";
                                return (
                                  <div key={accName} className="space-y-1">
                                    <span className="block text-[11px] font-bold text-slate-700">
                                      {accName}
                                    </span>
                                    <input
                                      type="url"
                                      required
                                      value={accVal}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        setNewRawFootageByAccount((prev) => ({
                                          ...prev,
                                          [accName]: v,
                                        }));
                                        if (accName === newBrand) setNewRawFootageUrl(v);
                                      }}
                                      placeholder={`https://drive.google.com/... (${accName})`}
                                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <input type="url" required value={newRawFootageUrl} onChange={(e) => setNewRawFootageUrl(e.target.value)} placeholder="https://drive.google.com/..." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                          )}
                        </div>
          
                        
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Deadline (DD/MM/YYYY)</label>
                            <input type="date" value={newDeadline} onChange={(e) => setNewDeadline(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                            {newDeadline && (
                              <p className="mt-1 text-[11px] font-medium text-slate-500">
                                Format tanggal: <span className="font-bold text-slate-700">{(() => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(newDeadline).trim()); return m ? `${m[3]}/${m[2]}/${m[1]}` : newDeadline; })()}</span>
                              </p>
                            )}
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Prioritas</label>
                            <select value={newPriority} onChange={(e) => setNewPriority(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                              <option value="Normal">Normal</option>
                              <option value="Tinggi">Tinggi</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Video Editor</label>
                            <select value={newAssignedEditor} onChange={(e) => setNewAssignedEditor(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                              <><option value="">Semua Editor</option>{Array.from(new Map((Array.isArray(editors) ? editors : []).filter((ed) => ed && (ed.name || ed.fullName || ed.email)).map((ed) => { const label = String(ed.name || ed.fullName || ed.email).trim(); return [label.toLowerCase(), { key: ed.id || ed.docId || label, value: label, label }]; })).values()).map((opt) => <option key={opt.key} value={opt.value}>{opt.label}</option>)}</>
                            </select>
                          </div>
                        </div>
          
                        <div className="pt-2 flex justify-end gap-2">
                          <button type="button" onClick={() => { setIsNewOrderOpen(false); setSelectedOrderAccounts([]); setNewRawFootageByAccount({}); setNewPillar(""); setNewContentType(""); }} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer">Batal</button>
                          <button type="submit" className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm">Kirim Order (Otomatis Antrean + WA)</button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}

                {isFashtrackOpen && (
                  <div className="fixed inset-0 z-40 bg-slate-900/40 flex items-start lg:items-center justify-center p-3 sm:p-4 overflow-y-auto no-scrollbar">
                    <div className="bg-white rounded-2xl border border-sky-100 max-w-lg w-full my-auto shadow-xl flex flex-col lg:max-h-[90dvh] lg:overflow-hidden" style={{ backgroundImage: "linear-gradient(145deg, rgba(255, 255, 255, 0.92) 0%, rgba(240, 249, 255, 0.35) 58%, rgba(229, 245, 233, 0.38) 100%)" }}>
                      <div className="flex items-center justify-between px-5 sm:px-6 pt-5 pb-3 border-b border-slate-100/80 shrink-0">
                        <h3 className="font-bold text-base text-slate-900 flex items-center gap-2"><Zap className="w-4 h-4 text-red-600 fill-red-600 shrink-0" /> Fast Track Video</h3>
                        <button type="button" onClick={() => { setIsFashtrackOpen(false); setFtSelectedAccounts([]); setFtVideoByAccount({}); setFtPillar(""); setFtContentType(""); }} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
                      </div>
                      <form onSubmit={(e) => { if (typeof handleCreateFashtrackOrder === "function") return handleCreateFashtrackOrder(e); e.preventDefault(); }} className="space-y-3.5 px-5 sm:px-6 py-4 lg:overflow-y-auto no-scrollbar">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="relative">
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Akun Tiktok / Brand</label>
                            <div className="relative">
                              <div className="relative flex items-center">
                                <input
                                  type="text"
                                  required
                                  value={ftBrand}
                                  onClick={() => setFtIsTiktokDropdownOpen(true)}
                                  onFocus={() => setFtIsTiktokDropdownOpen(true)}
                                  onBlur={() => setTimeout(() => setFtIsTiktokDropdownOpen(false), 160)}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setFtBrand(val);
                                    setFtIsTiktokDropdownOpen(true);
                                    const found = (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).find(
                                      (acc) =>
                                        String(acc?.accountName || "").toLowerCase() === val.trim().toLowerCase() ||
                                        String(acc?.brandName || "").toLowerCase() === val.trim().toLowerCase()
                                    );
                                    if (found) {
                                      const cleanTypes = sanitizeContentTypes(found.contentTypes);
                                      setFtContentType(Array.isArray(cleanTypes) && cleanTypes.length > 0 ? cleanTypes[0] : "");
                                    }
                                  }}
                                  placeholder="Pilih atau ketik @akun / brand..."
                                  autoComplete="off"
                                  className="w-full px-3 py-2 pr-14 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 transition text-sm bg-white"
                                />
                                {ftBrand && (
                                  <button
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      setFtBrand("");
                                      setFtIsTiktokDropdownOpen(true);
                                    }}
                                    title="Reset & tampilkan semua akun"
                                    className="absolute right-2 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 rounded bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                            </div>
                            {ftIsTiktokDropdownOpen && (
                              <div
                                style={{ backgroundColor: "#ffffff", backgroundImage: "none" }}
                                className="absolute left-0 right-0 mt-1.5 z-30 max-h-56 overflow-y-auto rounded-xl border border-slate-300 shadow-2xl py-1 transition-all duration-150"
                              >
                                {(Array.isArray(tiktokAccounts) ? tiktokAccounts : [])
                                  .filter((acc) => {
                                    const q = (ftBrand || "").trim().toLowerCase();
                                    if (!q) return true;
                                    const bName = String(acc?.brandName || "").toLowerCase();
                                    const aName = String(acc?.accountName || "").toLowerCase();
                                    const isExactSelected = bName === q || aName === q;
                                    if (isExactSelected) return true;
                                    return bName.includes(q) || aName.includes(q);
                                  })
                                  .map((acc) => (
                                    <button
                                      key={acc.id}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        setFtBrand(acc.accountName);
                                        setFtPillar("");
                                        setFtContentType("");
                                        setFtIsTiktokDropdownOpen(false);
                                      }}
                                      className="w-full text-left px-3.5 py-2 hover:bg-sky-50/80 transition flex flex-col cursor-pointer border-b border-slate-50 last:border-b-0"
                                    >
                                      <span className="text-xs font-bold text-slate-900 leading-tight">
                                        {acc.brandName}
                                      </span>
                                      <span className="text-[11px] font-medium text-sky-700 leading-tight mt-0.5">
                                        {acc.accountName}
                                      </span>
                                    </button>
                                  ))}
                                {(tiktokAccounts?.length ?? 0) === 0 && (
                                  <div className="px-3.5 py-2.5 text-xs text-slate-500">
                                    Belum ada akun TikTok. Klik "+ Tambah Akun TikTok".
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Platform</label>
                            <select value="TikTok" onChange={() => {}} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50 text-slate-800">
                              <option value="TikTok">TikTok</option>
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Pilar konten</label>
                            <select
                              value={fashtrackPillarOptions.includes(ftPillar) ? ftPillar : ""}
                              onChange={(e) => setFtPillar(e.target.value)}
                              disabled={fashtrackPillarOptions.length === 0}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 transition text-sm bg-white text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                            >
                              <option value="">{fashtrackPillarOptions.length === 0 ? "Pilih akun TikTok dulu" : "Pilih pilar konten"}</option>
                              {fashtrackPillarOptions.map((p, idx) => (
                                <option key={String(p) + "_" + idx} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Konten</label>
                            <select
                              value={fashtrackFormatOptions.includes(ftContentType) ? ftContentType : ""}
                              onChange={(e) => setFtContentType(e.target.value)}
                              disabled={fashtrackFormatOptions.length === 0}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 transition text-sm bg-white text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                            >
                              <option value="">{fashtrackFormatOptions.length === 0 ? "Pilih akun TikTok dulu" : "Pilih jenis konten"}</option>
                              {fashtrackFormatOptions.map((ct, idx) => (
                                <option key={String(ct) + "_" + idx} value={ct}>
                                  {ct}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-700">Opsi Keranjang Kuning</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setFtYellowBasket("dengan_keranjang")}
                              className={`px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                ftYellowBasket === "dengan_keranjang"
                                  ? "bg-amber-50 border-amber-400 text-amber-900 shadow-2xs"
                                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full ${ftYellowBasket === "dengan_keranjang" ? "bg-amber-500" : "bg-slate-300"}`} />
                              Video dengan Keranjang Kuning
                            </button>
                            <button
                              type="button"
                              onClick={() => setFtYellowBasket("tanpa_keranjang")}
                              className={`px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                ftYellowBasket === "tanpa_keranjang"
                                  ? "bg-slate-900 border-slate-900 text-white shadow-2xs"
                                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full ${ftYellowBasket === "tanpa_keranjang" ? "bg-sky-400" : "bg-slate-300"}`} />
                              Video tanpa Keranjang Kuning
                            </button>
                          </div>
                        </div>
                        {(Boolean(String(ftBrand || "").trim()) || ftSelectedAccounts.length > 0) && Array.isArray(tiktokAccounts) && tiktokAccounts.length > 1 && (() => {
                          const allFtAccounts = tiktokAccounts
                            .map((a) => String(a?.accountName || "").trim())
                            .filter(Boolean);
                          const currentFtSelected =
                            ftSelectedAccounts.length > 0
                              ? ftSelectedAccounts
                              : ftBrand
                              ? [ftBrand]
                              : [];
                          const toggleFtAccount = (accName) => {
                            setFtSelectedAccounts((prev) => {
                              const base = prev.length > 0 ? prev : ftBrand ? [ftBrand] : [];
                              const exists = base.some((x) => x.toLowerCase() === accName.toLowerCase());
                              let next;
                              if (exists) {
                                if (base.length === 1) return base;
                                next = base.filter((x) => x.toLowerCase() !== accName.toLowerCase());
                              } else {
                                next = [...base, accName];
                              }
                              setFtBrand(next[0] || "");
                              return next;
                            });
                          };
                          return (
                            <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                                <span>
                                  Pilih Akun TikTok <span className="text-slate-500">({currentFtSelected.length} dipilih)</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFtSelectedAccounts(allFtAccounts);
                                    if (allFtAccounts[0]) setFtBrand(allFtAccounts[0]);
                                  }}
                                  className="text-sky-700 font-semibold hover:underline cursor-pointer whitespace-nowrap"
                                >
                                  Pilih semua ({allFtAccounts.length})
                                </button>
                              </div>
                              <div className="flex flex-row flex-wrap items-center gap-1.5">
                                {allFtAccounts.map((accName) => {
                                  const isChecked = currentFtSelected.some(
                                    (s) => s.toLowerCase() === accName.toLowerCase()
                                  );
                                  return (
                                    <button
                                      key={accName}
                                      type="button"
                                      onClick={() => toggleFtAccount(accName)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                                        isChecked
                                          ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                                          : "bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50"
                                      }`}
                                    >
                                      <span>{isChecked ? "✓" : "+"}</span>
                                      <span>{accName}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Konten</label>
                          <input type="text" required value={ftTitle} onChange={(e) => setFtTitle(e.target.value)} placeholder="Contoh: Hook 3 Detik Promo Spesial" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Link Referensi (Opsional)</label>
                          <input type="url" value={ftReferenceUrl} onChange={(e) => setFtReferenceUrl(e.target.value)} placeholder="https://..." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Brief &amp; Catatan Visual</label>
                          <textarea rows={3} value={ftBrief} onChange={(e) => setFtBrief(e.target.value)} placeholder="Tulis hook, pacing, caption, atau referensi gaya edit..." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Link Video {ftSelectedAccounts.length > 1 ? `(${ftSelectedAccounts.length} akun)` : ""} <span className="text-rose-600">*</span>
                          </label>
                          {ftSelectedAccounts.length > 1 ? (
                            <div className="space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/40 p-2.5">
                              {ftSelectedAccounts.map((accName) => (
                                <div key={accName} className="space-y-1">
                                  <span className="block text-[11px] font-bold text-slate-700">{accName}</span>
                                  <input
                                    type="url"
                                    required
                                    value={ftVideoByAccount[accName] || ""}
                                    onChange={(e) => {
                                      const v = e.target.value;
                                      setFtVideoByAccount((prev) => ({ ...prev, [accName]: v }));
                                      if (accName === ftBrand) setFtVideoUrl(v);
                                    }}
                                    placeholder={`https://drive.google.com/... (${accName})`}
                                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <input type="url" required value={ftVideoUrl} onChange={(e) => setFtVideoUrl(e.target.value)} placeholder="https://drive.google.com/..." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Posting (DD/MM/YYYY)</label>
                            <input type="date" value={ftPostingDate} onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => setFtPostingDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer bg-white" />
                            {ftPostingDate && (
                              <p className="mt-1 text-[11px] font-medium text-slate-500">
                                Format tanggal: <span className="font-bold text-slate-700">{(() => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ftPostingDate).trim()); return m ? `${m[3]}/${m[2]}/${m[1]}` : ftPostingDate; })()}</span>
                              </p>
                            )}
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Upload</label>
                            <input type="time" value={ftPostingTime} onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => setFtPostingTime(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm cursor-pointer bg-white" />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Caption Video (Opsional)</label>
                          <textarea rows={2} value={ftCaption} onChange={(e) => setFtCaption(e.target.value)} placeholder="Tulis caption & hashtag posting..." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white" />
                        </div>

                        {/* Acc BM checkbox — checked => langsung Siap Posting, unchecked => Kurasi BM */}
                        <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 space-y-1.5">
                          <div className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={ftAccBm}
                              onChange={(e) => setFtAccBm(e.target.checked)}
                              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 h-4 w-4 cursor-pointer"
                            />
                            <span className="text-sm font-semibold text-slate-700">
                              Acc BM sudah disetujui (centang jika BM telah approve)
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {ftAccBm ? "Langsung jadi Siap Posting (bypass kurasi BM)" : "Akan melewati kurasi BM terlebih dahulu"}
                          </p>
                        </div>

                        <div className="pt-2 flex justify-end gap-2">
                          <button type="button" onClick={() => { setIsFashtrackOpen(false); setFtSelectedAccounts([]); setFtVideoByAccount({}); setFtPillar(""); setFtContentType(""); }} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer">Batal</button>
                          <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm">Kirim ke BM</button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}

                {selectedOrder && (() => {
                  const selYbRaw = String(selectedOrder?.yellowBasketType || "").trim().toLowerCase();
                  const selBasketState =
                    selYbRaw === "tanpa_keranjang" || selectedOrder?.hasYellowBasket === false
                      ? "without"
                      : selYbRaw === "dengan_keranjang" || selectedOrder?.hasYellowBasket === true
                      ? "with"
                      : "unknown";
                  return (
                  <div className="fixed inset-0 z-[60] bg-slate-900/45 flex items-start lg:items-center justify-center p-2.5 sm:p-4 pb-24 lg:pb-4 overflow-y-auto no-scrollbar">
                    <div
                      className={`bg-white rounded-2xl max-w-5xl w-full p-4 sm:p-6 shadow-xl my-2 lg:my-4 lg:max-h-[94dvh] lg:overflow-y-auto no-scrollbar ${
                        selBasketState === "with"
                          ? "border-2 border-amber-300"
                          : "border border-sky-100"
                      }`}
                      style={{
                        backgroundImage:
                          selBasketState === "with"
                            ? "linear-gradient(145deg, rgba(255, 253, 238, 0.98) 0%, rgba(254, 243, 199, 0.62) 60%, rgba(255, 251, 235, 0.96) 100%)"
                            : "linear-gradient(145deg, rgba(255, 255, 255, 0.96) 0%, rgba(240, 249, 255, 0.42) 65%, rgba(248, 250, 252, 0.92) 100%)",
                      }}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-2.5 lg:gap-4 pb-4 border-b border-slate-100">
                        <div className="min-w-0 space-y-2 order-2 lg:order-1">
                          {(() => {
                            const rawAcc = String(selectedOrder.accountName || selectedOrder.brand || "").trim();
                            const normAcc = rawAcc.replace(/^@+/, "").toLowerCase();
                            const matchedAcc = (Array.isArray(tiktokAccounts) ? tiktokAccounts : []).find((a) => {
                              const aName = String(a?.accountName || a?.tiktokAccountName || "").trim().replace(/^@+/, "").toLowerCase();
                              const bName = String(a?.brandName || "").trim().toLowerCase();
                              return Boolean(normAcc && (aName === normAcc || bName === normAcc));
                            });
                            const baseHandle = String(matchedAcc?.accountName || matchedAcc?.tiktokAccountName || rawAcc)
                              .trim()
                              .replace(/^@+/, "")
                              .toLowerCase();
                            const cachedAcc = baseHandle ? tiktokProfileCache?.[baseHandle] : null;
                            const cachedProf = cachedAcc?.profile || {};
                            const accAvatar = cachedProf.avatar || matchedAcc?.logoUrl || "";
                            const accDisplayName =
                              cachedProf.nickname || matchedAcc?.brandName || rawAcc || "Akun TikTok";
                            const accHandle = String(cachedAcc?.customHandle || baseHandle || "akun")
                              .trim()
                              .replace(/^@+/, "");
                            return (
                              <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 rounded-full overflow-hidden bg-slate-900 text-white border border-slate-200 flex items-center justify-center shrink-0 text-sm font-bold shadow-2xs">
                                  {accAvatar ? (
                                    <img
                                      src={accAvatar}
                                      alt={accDisplayName}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    "♪"
                                  )}
                                </div>
                                <div className="min-w-0 leading-tight">
                                  <div className="text-sm font-extrabold text-slate-900 truncate">
                                    {accDisplayName}
                                  </div>
                                  <div className="text-xs font-medium text-slate-500 truncate">
                                    @{accHandle}
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 min-w-0">
                            <span
                              style={{ fontSize: "clamp(8.5px, 0.7vw, 11px)" }}
                              className="font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0"
                            >
                              {selectedOrder.id}
                            </span>
                            {(() => {
                              const rawAcc = String(selectedOrder.accountName || selectedOrder.brand || "").trim();
                              const handleAcc = rawAcc ? (rawAcc.startsWith("@") ? rawAcc : `@${rawAcc}`) : "@akun";
                              const contentKind = String(
                                selectedOrder.contentType || selectedOrder.type || selectedOrder.contentCategory || ""
                              ).trim();
                              const suffixKind = contentKind ? `-${contentKind}` : "";
                              return (
                                <span
                                  style={{ fontSize: "clamp(8.5px, 0.7vw, 11px)" }}
                                  className="font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 whitespace-nowrap truncate min-w-0"
                                  title={`${handleAcc} · ${String(selectedOrder.platform || "tiktok").toLowerCase()}(9:16)${suffixKind}`}
                                >
                                  {handleAcc} · {String(selectedOrder.platform || "tiktok").toLowerCase()}(9:16){suffixKind}
                                </span>
                              );
                            })()}
                            {(() => {
                              const st = STATUS_CONFIG[selectedOrder.status] || STATUS_CONFIG["Antrean"];
                              return (
                                <span
                                  style={{ fontSize: "clamp(8.5px, 0.7vw, 11px)" }}
                                  className={"inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 " + st.badgeClass}
                                >
                                  <span className={"w-1.5 h-1.5 rounded-full shrink-0 " + st.dotClass} />
                                  Status: {st.label}
                                </span>
                              );
                            })()}
                            {(selectedOrder.yellowBasketType || typeof selectedOrder.hasYellowBasket === "boolean") && (
                              <span
                                style={{ fontSize: "clamp(8.5px, 0.7vw, 11px)" }}
                                className={
                                  "inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 " +
                                  (selectedOrder.yellowBasketType === "tanpa_keranjang" || selectedOrder.hasYellowBasket === false
                                    ? "bg-slate-100 text-slate-700 border-slate-200"
                                    : "bg-amber-50 text-amber-800 border-amber-300")
                                }
                              >
                                {selectedOrder.yellowBasketType === "tanpa_keranjang" || selectedOrder.hasYellowBasket === false
                                  ? "Tanpa Keranjang Kuning"
                                  : "Dengan Keranjang Kuning"}
                              </span>
                            )}
                          </div>
                          <h3 className="text-lg font-bold text-slate-900">{selectedOrder.title}</h3>
                        </div>
                        <div className="flex items-center justify-between lg:justify-end gap-1.5 shrink-0 order-1 lg:order-2 pb-2 lg:pb-0 border-b border-slate-100/80 lg:border-b-0">
                          {(() => {
                            const matchOrder = (o) =>
                              (selectedOrder?.docId && o?.docId === selectedOrder.docId) ||
                              (selectedOrder?.id && o?.id === selectedOrder.id);
                            const customList = Array.isArray(orderNavList) ? orderNavList : [];
                            const scopedList = Array.isArray(filteredOrders) ? filteredOrders : [];
                            const navList =
                              customList.length > 0 && customList.some(matchOrder)
                                ? customList
                                : scopedList.some(matchOrder)
                                ? scopedList
                                : Array.isArray(orders)
                                ? orders
                                : [];
                            const curIdx = navList.findIndex(matchOrder);
                            if (curIdx === -1 || navList.length <= 1) return null;
                            const prevOrd = curIdx > 0 ? navList[curIdx - 1] : null;
                            const nextOrd = curIdx < navList.length - 1 ? navList[curIdx + 1] : null;
                            return (
                              <div className="inline-flex items-center gap-1 mr-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                                <button
                                  type="button"
                                  disabled={!prevOrd}
                                  title="Order sebelumnya"
                                  onClick={() => {
                                    if (!prevOrd) return;
                                    setIsEditingOrder(false);
                                    setSelectedOrderId(prevOrd.docId || prevOrd.id);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
                                >
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Sebelumnya</span>
                                </button>
                                <span className="text-[11px] font-bold text-slate-500 px-1 tabular-nums">
                                  {curIdx + 1}/{navList.length}
                                </span>
                                <button
                                  type="button"
                                  disabled={!nextOrd}
                                  title="Order selanjutnya"
                                  onClick={() => {
                                    if (!nextOrd) return;
                                    setIsEditingOrder(false);
                                    setSelectedOrderId(nextOrd.docId || nextOrd.id);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
                                >
                                  <span className="hidden sm:inline">Selanjutnya</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })()}
                          {Boolean(currentUser) && normalizeWorkflowRole(currentUser?.role) !== WORKFLOW_ROLES.PUBLISHER && (
                            <button
                              type="button"
                              disabled={isAuditor}
                              onClick={() => {
                                if (isAuditor) {
                                  triggerAuditorLockToast();
                                  return;
                                }
                                if (isEditingOrder) {
                                  setIsEditingOrder(false);
                                  return;
                                }
                                setEditOrderForm({
                                  title: String(selectedOrder.title || ""),
                                  yellowBasketType:
                                    selectedOrder.yellowBasketType === "tanpa_keranjang" || selectedOrder.hasYellowBasket === false
                                      ? "tanpa_keranjang"
                                      : "dengan_keranjang",
                                  assignedEditor: String(selectedOrder.assignedEditor || ""),
                                  deadline: String(selectedOrder.deadline || ""),
                                  priority: String(selectedOrder.priority || "Normal"),
                                  referenceUrl: String(selectedOrder.referenceUrl || ""),
                                  brief: String(selectedOrder.brief || ""),
                                  rawFootageUrl: String(selectedOrder.rawFootageUrl || ""),
                                });
                                setIsEditingOrder(true);
                              }}
                              title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition ${
                                isAuditor
                                  ? "bg-sky-50 text-sky-700 border border-sky-200 cursor-not-allowed"
                                  : isEditingOrder
                                  ? "bg-slate-200 text-slate-800 cursor-pointer"
                                  : "bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 cursor-pointer"
                              }`}
                            >
                              {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                              {isEditingOrder ? "Batal Edit" : "Edit Order"}
                            </button>
                          )}
                          <button type="button" onClick={() => { setIsEditingOrder(false); setOrderNavList([]); setSelectedOrderId(null); }} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
                        </div>
                      </div>
          
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[285px_minmax(0,1fr)_285px] gap-4 lg:gap-5 pt-4 lg:pt-5 items-stretch">
                        <div className="hidden md:block md:order-1 lg:order-1 min-w-0">
                          <ReferenceVideoPlayer
                            referenceUrl={selectedOrder.referenceUrl}
                            brief={selectedOrder.brief}
                            title={selectedOrder.title}
                          />
                        </div>

                        <div className="order-2 md:order-3 md:col-span-2 lg:col-span-1 lg:order-2 space-y-4 min-w-0">
                          {isEditingOrder && Boolean(currentUser) && normalizeWorkflowRole(currentUser?.role) !== WORKFLOW_ROLES.PUBLISHER ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (!selectedOrder) return;
                                const cleanTitle = String(editOrderForm.title || "").trim();
                                if (!cleanTitle) {
                                  alert("Judul video tidak boleh kosong.");
                                  return;
                                }
                                setIsSavingOrderEdit(true);
                                try {
                                  const isTanpa = editOrderForm.yellowBasketType === "tanpa_keranjang";
                                  const patch = {
                                    title: cleanTitle,
                                    yellowBasketType: isTanpa ? "tanpa_keranjang" : "dengan_keranjang",
                                    hasYellowBasket: !isTanpa,
                                    assignedEditor: String(editOrderForm.assignedEditor || "").trim(),
                                    deadline: String(editOrderForm.deadline || "").trim(),
                                    priority: String(editOrderForm.priority || "Normal").trim(),
                                    referenceUrl: String(editOrderForm.referenceUrl || "").trim(),
                                    brief: String(editOrderForm.brief || "").trim(),
                                    rawFootageUrl: String(editOrderForm.rawFootageUrl || "").trim(),
                                    updatedAt: new Date().toISOString(),
                                  };
                                  if (!currentUser?.isDevPreview && selectedOrder.docId && typeof db !== "undefined" && db) {
                                    await updateDoc(doc(db, "orders", selectedOrder.docId), patch);
                                  }
                                  setOrders((prev) => {
                                    const next = (Array.isArray(prev) ? prev : []).map((item) => {
                                      const match =
                                        (selectedOrder.docId && item.docId === selectedOrder.docId) ||
                                        (selectedOrder.id && item.id === selectedOrder.id);
                                      return match ? { ...item, ...patch } : item;
                                    });
                                    try {
                                      localStorage.setItem("cf_cache_orders_v1", JSON.stringify(next));
                                    } catch {}
                                    return next;
                                  });
                                  setIsEditingOrder(false);
                                } catch (err) {
                                  console.error("Gagal memperbarui order:", err);
                                  alert(err?.message || "Gagal menyimpan perubahan order.");
                                } finally {
                                  setIsSavingOrderEdit(false);
                                }
                              }}
                              className="bg-sky-50/60 p-3.5 rounded-xl border border-sky-200 space-y-2.5 text-xs"
                            >
                              <div className="font-bold text-sky-900">Edit Detail Order Video</div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Judul Video</label>
                                <input
                                  type="text"
                                  required
                                  value={editOrderForm.title}
                                  onChange={(e) => setEditOrderForm((p) => ({ ...p, title: e.target.value }))}
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Opsi Keranjang</label>
                                  <select
                                    value={editOrderForm.yellowBasketType}
                                    onChange={(e) => setEditOrderForm((p) => ({ ...p, yellowBasketType: e.target.value }))}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                  >
                                    <option value="dengan_keranjang">Dengan Keranjang Kuning</option>
                                    <option value="tanpa_keranjang">Tanpa Keranjang Kuning</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Video Editor</label>
                                  <select
                                    value={editOrderForm.assignedEditor}
                                    onChange={(e) => setEditOrderForm((p) => ({ ...p, assignedEditor: e.target.value }))}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                  >
                                    <option value="">Semua Editor</option>
                                    {Array.from(
                                      new Map(
                                        (Array.isArray(editors) ? editors : [])
                                          .filter((ed) => ed && (ed.name || ed.fullName || ed.email))
                                          .map((ed) => {
                                            const label = String(ed.name || ed.fullName || ed.email).trim();
                                            return [label.toLowerCase(), { key: ed.id || ed.docId || label, value: label, label }];
                                          })
                                      ).values()
                                    ).map((opt) => (
                                      <option key={opt.key} value={opt.value}>{opt.label}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Deadline</label>
                                  <input
                                    type="date"
                                    value={editOrderForm.deadline}
                                    onChange={(e) => setEditOrderForm((p) => ({ ...p, deadline: e.target.value }))}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Prioritas</label>
                                  <select
                                    value={editOrderForm.priority}
                                    onChange={(e) => setEditOrderForm((p) => ({ ...p, priority: e.target.value }))}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                  >
                                    <option value="Normal">Normal</option>
                                    <option value="Tinggi">Tinggi</option>
                                  </select>
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Link Referensi</label>
                                <input
                                  type="text"
                                  value={editOrderForm.referenceUrl}
                                  onChange={(e) => setEditOrderForm((p) => ({ ...p, referenceUrl: e.target.value }))}
                                  placeholder="https://..."
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Brief / Catatan</label>
                                <textarea
                                  rows={2}
                                  value={editOrderForm.brief}
                                  onChange={(e) => setEditOrderForm((p) => ({ ...p, brief: e.target.value }))}
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Link RAW Footage</label>
                                <input
                                  type="text"
                                  value={editOrderForm.rawFootageUrl}
                                  onChange={(e) => setEditOrderForm((p) => ({ ...p, rawFootageUrl: e.target.value }))}
                                  placeholder="https://drive.google.com/..."
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                />
                              </div>
                              <div className="flex justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setIsEditingOrder(false)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                                >
                                  Batal
                                </button>
                                <button
                                  type="submit"
                                  disabled={isSavingOrderEdit}
                                  className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-xs font-bold cursor-pointer"
                                >
                                  {isSavingOrderEdit ? "Menyimpan..." : "Simpan Perubahan"}
                                </button>
                              </div>
                            </form>
                          ) : (
                          <div className="min-w-0 text-xs text-slate-600 space-y-1.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 [overflow-wrap:anywhere]">
                            <div><span className="font-semibold text-slate-800">Pemesan:</span> {selectedOrder.requestedBy} ({selectedOrder.requestedByRole})</div>
                            <div><span className="font-semibold text-slate-800">Editor:</span> {selectedOrder.assignedEditor || "-"}</div>
                            <div><span className="font-semibold text-slate-800">Deadline:</span> {selectedOrder.deadline || "-"}</div>
                            <div><span className="font-semibold text-slate-800">Prioritas:</span> {selectedOrder.priority || "Normal"}</div>
                            <div className="pt-1">
                              <span className="font-semibold text-slate-800">Referensi:</span>{" "}
                              {selectedOrder.referenceUrl ? (
                                <a href={selectedOrder.referenceUrl} target="_blank" rel="noreferrer" className="text-sky-700 underline break-all">{selectedOrder.referenceUrl}</a>
                              ) : (
                                <span>-</span>
                              )}
                            </div>
                            <div className="pt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
                              <span className="font-semibold text-slate-800">Brief:</span> {selectedOrder.brief || "-"}
                            </div>
                            <div className="pt-1 space-y-1.5">
                              <div>
                                <span className="font-semibold text-slate-800">Link RAW Footage:</span>{" "}
                                {selectedOrder.rawFootageUrl ? (
                                  <a
                                    href={extractFirstValidUrl(selectedOrder.rawFootageUrl)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-sky-700 underline break-all"
                                  >
                                    {extractFirstValidUrl(selectedOrder.rawFootageUrl)}
                                  </a>
                                ) : (
                                  <span>-</span>
                                )}
                              </div>
                              {selectedOrder.rawFootageUrl && (() => {
                                const cleanRawUrl = extractFirstValidUrl(selectedOrder.rawFootageUrl);
                                const isDriveFolder = Boolean(extractGoogleDriveFolderId(cleanRawUrl));
                                return (
                                  <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={rawDownloadState.loading || rawDownloadState.downloading}
                                        onClick={() => handleDownloadRawFootage(cleanRawUrl, selectedOrder.title)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-[11px] font-bold shadow-sm transition cursor-pointer"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        {rawDownloadState.loading
                                          ? "Membaca folder..."
                                          : rawDownloadState.downloading
                                            ? rawDownloadState.total > 0
                                              ? `Mengunduh ${rawDownloadState.percent}%`
                                              : "Mengunduh..."
                                            : isDriveFolder
                                              ? "Download RAW (Folder)"
                                              : "Download RAW"}
                                      </button>
                                      <a
                                        href={cleanRawUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold transition"
                                      >
                                        Buka Drive
                                      </a>
                                    </div>
                                    {(rawDownloadState.downloading || (rawDownloadState.percent > 0 && rawDownloadState.message)) && (
                                      <div className="p-2.5 rounded-lg bg-emerald-50/90 border border-emerald-200 space-y-1.5">
                                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800">
                                          <span className="truncate">
                                            {rawDownloadState.totalFiles > 1 && rawDownloadState.downloading
                                              ? `(${rawDownloadState.fileIndex}/${rawDownloadState.totalFiles}) `
                                              : ""}
                                            {rawDownloadState.message || `Mengunduh: ${rawDownloadState.currentFileName}`}
                                          </span>
                                          <span className="shrink-0 tabular-nums font-bold">
                                            {rawDownloadState.total > 0
                                              ? `${rawDownloadState.percent}%`
                                              : rawDownloadState.percent === 100
                                                ? "100%"
                                                : "..."}
                                          </span>
                                        </div>
                                        <div className="w-full h-2 rounded-full bg-emerald-200/80 overflow-hidden">
                                          <div
                                            className={`h-full rounded-full transition-all duration-150 ${
                                              rawDownloadState.percent === 100
                                                ? "bg-emerald-600"
                                                : rawDownloadState.total > 0
                                                  ? "bg-emerald-500"
                                                  : "bg-emerald-500 animate-pulse"
                                            }`}
                                            style={{
                                              width:
                                                rawDownloadState.total > 0 || rawDownloadState.percent === 100
                                                  ? `${Math.max(4, rawDownloadState.percent)}%`
                                                  : "65%",
                                            }}
                                          />
                                        </div>
                                        {rawDownloadState.loaded > 0 && (
                                          <div className="text-[10px] font-medium text-emerald-700 tabular-nums">
                                            {rawDownloadState.total > 0
                                              ? `${formatBytesMB(rawDownloadState.loaded)} / ${formatBytesMB(rawDownloadState.total)}`
                                              : `${formatBytesMB(rawDownloadState.loaded)} diunduh`}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                    {!rawDownloadState.downloading && rawDownloadState.percent === 0 && rawDownloadState.message && (
                                      <div className="text-[11px] font-semibold text-emerald-700">
                                        {rawDownloadState.message}
                                      </div>
                                    )}
                                    {rawDownloadState.error && (
                                      <div className="text-[11px] font-semibold text-rose-600">
                                        {rawDownloadState.error}
                                      </div>
                                    )}
                                    {rawDownloadState.files.length > 0 && (
                                      <div className="p-2 rounded-lg bg-white border border-slate-200 space-y-1 max-h-40 overflow-y-auto">
                                        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
                                          Isi Folder ({rawDownloadState.files.length} file)
                                        </div>
                                        {rawDownloadState.files.map((file, idx) => (
                                          <div
                                            key={file.id}
                                            className="flex items-center justify-between gap-2 text-[11px] py-1 border-t border-slate-100 first:border-t-0"
                                          >
                                            <span className="truncate text-slate-700 font-medium" title={file.path || file.name}>
                                              {file.path || file.name}
                                            </span>
                                            <button
                                              type="button"
                                              disabled={rawDownloadState.downloading}
                                              onClick={() => handleDownloadSingleRawFile(file, rawDownloadState.files, idx + 1, rawDownloadState.files.length)}
                                              className="inline-flex items-center gap-1 shrink-0 px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 text-emerald-700 font-bold text-[10px] cursor-pointer"
                                            >
                                              <Download className="w-3 h-3" /> Unduh
                                            </button>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                            {selectedOrder.storyboardUrl && (
                              <div className="pt-2 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800">Storyboard:</span>
                                  <div className="flex items-center gap-3">
                                    <button
                                      type="button"
                                      onClick={() => downloadStoryboardImage(selectedOrder.storyboardUrl, selectedOrder.title)}
                                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                                    >
                                      <Download className="w-3.5 h-3.5" /> Download
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setOrderStoryboardZoomUrl(selectedOrder.storyboardUrl)}
                                      className="text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
                                    >
                                      Perbesar (Zoom)
                                    </button>
                                  </div>
                                </div>
                                <img
                                  src={selectedOrder.storyboardUrl}
                                  alt="Storyboard Order"
                                  onClick={() => setOrderStoryboardZoomUrl(selectedOrder.storyboardUrl)}
                                  className="w-full max-h-48 object-contain rounded-xl border border-slate-200 bg-white cursor-zoom-in"
                                />
                              </div>
                            )}
                            {selectedOrder.revisionNote && (
                              <div className="mt-2 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 whitespace-pre-wrap [overflow-wrap:anywhere]">
                                <span className="font-bold">Catatan Revisi:</span> {selectedOrder.revisionNote}
                              </div>
                            )}
                          </div>
                          )}
          
                          {/* PANEL AKSI BERDASARKAN ROLE */}
                          {(currentUser?.role === "Video Editor" || Boolean(isEditor)) ? (
                            <div className="p-4 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-3">
                              <div className="text-xs font-bold text-slate-800">Kontrol Pengerjaan Editor</div>
          
                              {(selectedOrder.status === "Antrean" || selectedOrder.status === "Revisi") && (
                                <div className="space-y-2">
                                  <p className="text-xs text-slate-600">
                                    {selectedOrder.status === "Antrean"
                                      ? "Order otomatis masuk antrean. Klik tombol di bawah saat kamu mulai mengerjakan."
                                      : "Ada permintaan revisi. Klik tombol di bawah untuk mulai mengerjakan revisi."}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={handleEditorStartWork}
                                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                                  >
                                    <Wrench className="w-4 h-4" />
                                    Sedang Dikerjakan
                                  </button>
                                </div>
                              )}
          
                              {selectedOrder.status === "Sedang Dikerjakan" && (
                                <div className="space-y-3">
                                  {!showEditorSubmitTab ? (
                                    <button
                                      type="button"
                                      onClick={() => setShowEditorSubmitTab(true)}
                                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-4 h-4" />
                                      Selesai
                                    </button>
                                  ) : (
                                    <form onSubmit={handleEditorSubmitVideo} className="p-3.5 rounded-xl bg-white border border-sky-200 space-y-3">
                                      <div className="text-xs font-bold text-sky-900">Kirim Link Hasil Edit Video (9:16)</div>
                                      <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Link Video Hasil Edit (MP4)</label>
                                        <input
                                          type="url"
                                          required
                                          value={editorVideoUrl}
                                          onChange={(e) => setEditorVideoUrl(e.target.value)}
                                          placeholder="https://.../hasil-video-9x16.mp4"
                                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                                        />
                                      </div>
                                      <div className="flex gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setShowEditorSubmitTab(false)}
                                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                                        >
                                          Batal
                                        </button>
                                        <button
                                          type="submit"
                                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-xs transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                                        >
                                          <Send className="w-3.5 h-3.5" />
                                          Kirim (Status jadi Review + Notif WA)
                                        </button>
                                      </div>
                                    </form>
                                  )}
                                </div>
                              )}
          
                              {(selectedOrder.status === "Kurasi BM" || selectedOrder.status === "Review") && (
                                <div className="space-y-2.5">
                                  <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-800 font-medium">
                                    Video sudah dikirim dan berstatus <span className="font-bold">Kurasi BM</span>. Menunggu kurasi Brand Manager (Revisi / Siap Posting).
                                  </div>
                                  {!isAuditor && !isReplacingEditorLink ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplacementEditorUrl(selectedOrder.previewUrl || selectedOrder.videoUrl || "");
                                        setIsReplacingEditorLink(true);
                                      }}
                                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white hover:bg-sky-50 border border-sky-200 text-sky-700 font-semibold text-xs transition cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                      Ganti Link Google Drive / Video
                                    </button>
                                  ) : !isAuditor && isReplacingEditorLink ? (
                                    <form onSubmit={handleReplaceEditorVideoLink} className="p-3 rounded-xl bg-white border border-sky-200 space-y-2.5">
                                      <div className="text-xs font-bold text-sky-900">Ganti Link Hasil Edit (Google Drive / MP4)</div>
                                      <input
                                        type="url"
                                        required
                                        value={replacementEditorUrl}
                                        onChange={(e) => setReplacementEditorUrl(e.target.value)}
                                        placeholder="https://drive.google.com/file/d/..."
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                                      />
                                      <div className="flex gap-2">
                                        <button
                                          type="button"
                                          disabled={isSavingReplacementLink}
                                          onClick={() => {
                                            setIsReplacingEditorLink(false);
                                            setReplacementEditorUrl("");
                                          }}
                                          className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                                        >
                                          Batal
                                        </button>
                                        <button
                                          type="submit"
                                          disabled={isSavingReplacementLink}
                                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400 text-white font-semibold text-xs transition cursor-pointer"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          {isSavingReplacementLink ? "Menyimpan..." : "Simpan Link Baru"}
                                        </button>
                                      </div>
                                    </form>
                                  ) : null}
                                </div>
                              )}
          
                              {(selectedOrder.status === "Siap Posting" || selectedOrder.status === "Selesai") && !selectedOrder.isPosted && (
                                <>
                                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
                                    Order ini telah lolos kurasi dan berstatus <span className="font-bold">Siap Posting</span> untuk dipublikasikan oleh SMM.
                                  </div>
                                  <OrderScheduleInfoCard
                          order={selectedOrder}
                          canEditSchedule={Boolean(!isAuditor && (isBrandManager || (typeof canCurateOrder === "function" && canCurateOrder(currentUser?.role))))}
                          onSaveScheduleInline={async (ord, values) => {
                            if (!ord || !ord.docId) return;
                            const scheduledDate = String(values.scheduledDate || "").trim();
                            const scheduledTime = String(values.scheduledTime || "").trim();
                            const scheduledCaption = String(values.scheduledCaption || "").trim();
                            const scheduledAt = scheduledDate
                              ? new Date(`${scheduledDate}T${scheduledTime || "10:00"}:00`).toISOString()
                              : "";
                            const patchFields = {
                              scheduledDate,
                              scheduledTime,
                              scheduledCaption,
                              scheduledAt,
                            };
                            await updateDoc(doc(db, "orders", ord.docId), patchFields);
                            if (typeof setOrders === "function") {
                              setOrders((prev) =>
                                (Array.isArray(prev) ? prev : []).map((item) => {
                                  const match =
                                    (ord.docId && item.docId === ord.docId) ||
                                    (ord.id && item.id === ord.id);
                                  return match ? { ...item, ...patchFields } : item;
                                })
                              );
                            }
                            if (typeof setSelectedOrder === "function") {
                              setSelectedOrder((prev) =>
                                prev && ((ord.docId && prev.docId === ord.docId) || (ord.id && prev.id === ord.id))
                                  ? { ...prev, ...patchFields }
                                  : prev
                              );
                            }
                          }}
                        />
                                </>
                              )}
          
                              {selectedOrder.status === "Sudah Diposting" && (() => {
                                const rawPostedAt =
                                  selectedOrder.postedAtMs ||
                                  selectedOrder.postedAtIso ||
                                  selectedOrder.postedAt ||
                                  "";
                                let postedDateObj = null;
                                if (typeof rawPostedAt === "number") {
                                  postedDateObj = new Date(rawPostedAt);
                                } else if (rawPostedAt && typeof rawPostedAt.toDate === "function") {
                                  postedDateObj = rawPostedAt.toDate();
                                } else if (rawPostedAt && typeof rawPostedAt.seconds === "number") {
                                  postedDateObj = new Date(rawPostedAt.seconds * 1000);
                                } else if (rawPostedAt) {
                                  postedDateObj = new Date(rawPostedAt);
                                }
                                const validPostedDate =
                                  postedDateObj && !Number.isNaN(postedDateObj.getTime())
                                    ? postedDateObj
                                    : null;
                                const formattedPostedTime = validPostedDate
                                  ? `${String(validPostedDate.getDate()).padStart(2, "0")}/${String(
                                      validPostedDate.getMonth() + 1
                                    ).padStart(2, "0")}/${validPostedDate.getFullYear()} ${String(
                                      validPostedDate.getHours()
                                    ).padStart(2, "0")}:${String(validPostedDate.getMinutes()).padStart(
                                      2,
                                      "0"
                                    )} WIB`
                                  : "";
                                const rawPostedActor = String(
                                  selectedOrder.postedBy ||
                                    selectedOrder.postedByName ||
                                    selectedOrder.publisherName ||
                                    ""
                                ).trim();
                                const rawPostedEmail = String(
                                  selectedOrder.postedByEmail ||
                                    selectedOrder.publisherEmail ||
                                    ""
                                )
                                  .trim()
                                  .toLowerCase();
                                const rawPostedUid = String(
                                  selectedOrder.postedByUid ||
                                    selectedOrder.publisherUid ||
                                    ""
                                ).trim();
                                const matchedPostedMember = Array.isArray(
                                  typeof teamUsers !== "undefined" ? teamUsers : null
                                )
                                  ? teamUsers.find((m) => {
                                      const mIds = [m?.uid, m?.userId, m?.id, m?.docId]
                                        .map((v) => String(v || "").trim())
                                        .filter(Boolean);
                                      const mEmail = String(m?.email || "").trim().toLowerCase();
                                      const mName = String(
                                        m?.name || m?.displayName || m?.fullName || ""
                                      )
                                        .trim()
                                        .toLowerCase();
                                      return (
                                        (rawPostedUid && mIds.includes(rawPostedUid)) ||
                                        (rawPostedEmail && mEmail === rawPostedEmail) ||
                                        (rawPostedActor && mName === rawPostedActor.toLowerCase())
                                      );
                                    })
                                  : null;
                                const resolvedTeamName = String(
                                  matchedPostedMember?.name ||
                                    matchedPostedMember?.displayName ||
                                    matchedPostedMember?.fullName ||
                                    ""
                                ).trim();
                                const postedEmailPrefix =
                                  rawPostedEmail && rawPostedEmail.includes("@")
                                    ? rawPostedEmail.split("@")[0]
                                    : "";
                                const rolePublisherMember = Array.isArray(
                                  typeof teamUsers !== "undefined" ? teamUsers : null
                                )
                                  ? teamUsers.find((m) => {
                                      const r = String(m?.role || m?.userRole || "").toLowerCase();
                                      return r.includes("publisher") || r.includes("smm");
                                    })
                                  : null;
                                const rolePublisherName = String(
                                  rolePublisherMember?.name ||
                                    rolePublisherMember?.displayName ||
                                    rolePublisherMember?.fullName ||
                                    ""
                                ).trim();

                                const postedActorLabel =
                                  resolvedTeamName ||
                                  (rawPostedActor && rawPostedActor.toLowerCase() !== "publisher"
                                    ? rawPostedActor
                                    : "") ||
                                  postedEmailPrefix ||
                                  rolePublisherName ||
                                  rawPostedActor ||
                                  "Publisher";

                                return (
                                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                                    <div className="font-semibold">
                                      Konten telah dipublikasikan dan berstatus <span className="font-bold">Sudah Diposting</span>.
                                    </div>
                                    <div className="text-[11px] text-emerald-800">
                                      Diklik posting oleh <span className="font-bold">{postedActorLabel || "Publisher"}</span>
                                      {formattedPostedTime ? (
                                        <>
                                          {" "}pada <span className="font-bold">{formattedPostedTime}</span>
                                        </>
                                      ) : null}
                                      .
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          ) : (
                            /* PANEL UNTUK BRAND MANAGER & Brand Manager */
                            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                              {(isOrderReadyToPostStatus(selectedOrder) || isOrderPostedStatus(selectedOrder)) && (
                      <OrderScheduleInfoCard
                          order={selectedOrder}
                          canEditSchedule={Boolean(!isAuditor && (isBrandManager || (typeof canCurateOrder === "function" && canCurateOrder(currentUser?.role))))}
                        onSaveScheduleInline={async (ord, values) => {
                          if (!ord || !ord.docId) return;
                          const scheduledDate = String(values.scheduledDate || "").trim();
                          const scheduledTime = String(values.scheduledTime || "").trim();
                          const scheduledCaption = String(values.scheduledCaption || "").trim();
                          const scheduledAt = scheduledDate
                            ? new Date(`${scheduledDate}T${scheduledTime || "10:00"}:00`).toISOString()
                            : "";
                          const patchFields = {
                            scheduledDate,
                            scheduledTime,
                            scheduledCaption,
                            scheduledAt,
                          };
                          await updateDoc(doc(db, "orders", ord.docId), patchFields);
                          if (typeof setOrders === "function") {
                            setOrders((prev) =>
                              (Array.isArray(prev) ? prev : []).map((item) => {
                                const match =
                                  (ord.docId && item.docId === ord.docId) ||
                                  (ord.id && item.id === ord.id);
                                return match ? { ...item, ...patchFields } : item;
                              })
                            );
                          }
                          if (typeof setSelectedOrder === "function") {
                            setSelectedOrder((prev) =>
                              prev && ((ord.docId && prev.docId === ord.docId) || (ord.id && prev.id === ord.id))
                                ? { ...prev, ...patchFields }
                                : prev
                            );
                          }
                        }}
                      />
                    )}
                    <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-800">Keputusan Review Order</span>
                                <span className="text-[11px] font-semibold text-slate-500">
                                  {selectedOrder.status === "Antrean" && "Keterangan: Masih dalam antrean editor"}
                                  {selectedOrder.status === "Sedang Dikerjakan" && "Keterangan: Sedang dikerjakan oleh editor"}
                                  {selectedOrder.status === "Revisi" && "Keterangan: Sedang direvisi oleh editor"}
                                  {(selectedOrder.status === "Kurasi BM" || selectedOrder.status === "Review") && "Keterangan: Menunggu kurasi Brand Manager"}
                                  {(selectedOrder.status === "Siap Posting" || selectedOrder.status === "Selesai") && !selectedOrder.isPosted && "Keterangan: Lolos kurasi, siap diposting SMM"}
                                  {selectedOrder.status === "Sudah Diposting" && "Keterangan: Sudah dipublikasikan"}
                                </span>
                              </div>
          
                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  disabled={isAuditor || (selectedOrder.status === "Selesai" && Boolean(selectedOrder.isPosted))}
                                  onClick={() => {
                                    if (isAuditor) {
                                      triggerAuditorLockToast();
                                      return;
                                    }
                                    if (typeof setShowEditorSubmitTab === "function") setShowEditorSubmitTab(false);
                                    setShowRevisionInput((prev) => !prev);
                                  }}
                                  title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
                                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-rose-600 text-white font-semibold text-xs transition ${
                                    isAuditor
                                      ? "cursor-not-allowed"
                                      : "hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                                  }`}
                                >
                                  {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                                  Revisi
                                </button>
          
                                <button
                                  type="button"
                                  disabled={isAuditor || !canCurateOrder(currentUser?.role) || (selectedOrder.status !== "Kurasi BM" && selectedOrder.status !== "Review")}
                                  onClick={handleApproveComplete}
                                  title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
                                  className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-emerald-600 text-white font-semibold text-xs transition-all duration-150 ${
                                    isAuditor
                                      ? "cursor-not-allowed"
                                      : "hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                                  }`}
                                >
                                  {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                  Selesai
                                </button>
                              </div>
          
                              {canMarkPosted(currentUser?.role) && (selectedOrder.status === "Siap Posting" || selectedOrder.status === "Selesai") && !selectedOrder.isPosted && (
                                <div className="pt-2 space-y-2">
                                  {selBasketState !== "unknown" && (
                                    <div
                                      className={`w-full rounded-xl border px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 ${
                                        selBasketState === "with"
                                          ? "bg-amber-100/90 border-amber-300 text-amber-950"
                                          : "bg-slate-100 border-slate-300 text-slate-700"
                                      }`}
                                    >
                                      <span>
                                        {selBasketState === "with"
                                          ? "Dengan Keranjang Kuning"
                                          : "Tanpa Keranjang Kuning"}
                                      </span>
                                      <span className="text-[10.5px] font-medium opacity-80">
                                        {selBasketState === "with"
                                          ? "Tautkan produk saat posting"
                                          : "Posting tanpa tautan produk"}
                                      </span>
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    disabled={postingOrderDocId === selectedOrder.docId}
                                    onClick={() => handleMarkOrderAsPosted(selectedOrder)}
                                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-xs transition cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {postingOrderDocId === selectedOrder.docId ? "Menandai Terposting..." : "Posting"}
                                  </button>
                                </div>
                              )}
          
                              {selectedOrder.status === "Selesai" && Boolean(selectedOrder.isPosted) && (
                                <div className="pt-2">
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 text-xs font-semibold">
                                    Sudah Diposting
                                  </span>
                                </div>
                              )}
          
                              {isBrandManager && (
                                <div className="pt-4 border-t border-slate-200 flex items-center justify-end">
                                  <button
                                    type="button"
                                    disabled={isAuditor || isDeletingOrder}
                                    onClick={() => handleDeleteVideoOrder(selectedOrder)}
                                    title={isAuditor ? "Dikunci (Mode Auditor)" : undefined}
                                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold transition ${
                                      isAuditor ? "cursor-not-allowed" : "hover:bg-rose-700 disabled:bg-slate-300 cursor-pointer"
                                    }`}
                                  >
                                    {isAuditor ? <Lock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                                    {isDeletingOrder ? "Menghapus Orderan..." : "Hapus Orderan"}
                                  </button>
                                </div>
                              )}
          
                              {selectedOrder.status !== "Kurasi BM" && selectedOrder.status !== "Review" && (
                                <p className="text-[11px] text-slate-500">
                                  Tombol <span className="font-semibold">Revisi</span> dan <span className="font-semibold">Siap Posting</span> hanya aktif saat status <span className="font-semibold text-indigo-700">Kurasi BM</span> untuk Brand Manager.
                                </p>
                              )}
          
                              {showRevisionInput && canCurateOrder(currentUser?.role) && (selectedOrder.status === "Kurasi BM" || selectedOrder.status === "Review") && (
                                <form onSubmit={async (e) => {
                                  if (e && typeof e.preventDefault === "function") e.preventDefault();
                                  const currentOrderSnapshot = selectedOrder;
                                  const cleanNote = String(revisionNote || "").trim() || currentOrderSnapshot?.brief || "-";
                                  try {
                                    if (typeof handleRequestRevision === "function") {
                                      await handleRequestRevision(e);
                                    }
                                    if (currentOrderSnapshot?.docId && typeof updateDoc === "function" && typeof doc === "function" && typeof db !== "undefined" && db) {
                                      await updateDoc(doc(db, "orders", currentOrderSnapshot.docId), {
                                        status: "Revisi",
                                        revisionNote: cleanNote,
                                        updatedAt: typeof serverTimestamp === "function" ? serverTimestamp() : new Date().toISOString(),
                                      });
                                    }
                                    if (typeof setShowRevisionInput === "function") setShowRevisionInput(false);
                                    if (typeof setRevisionNote === "function") setRevisionNote("");
                                  } catch (err) {
                                    console.error("Gagal mengirim revisi order:", err);
                                  }
                                }} className="p-3 rounded-xl bg-white border border-rose-200 space-y-2.5">
                                  <label className="block text-[11px] font-bold text-rose-800">Catatan Revisi untuk Editor (Opsional)</label>
                                  <textarea
                                    rows={2}
                                    value={revisionNote}
                                    onChange={(e) => setRevisionNote(e.target.value)}
                                    placeholder="Tulis bagian yang perlu diperbaiki..."
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button type="button" onClick={() => setShowRevisionInput(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer">Batal</button>
                                    <button type="submit" className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm">Kirim Revisi + Notif WA Editor</button>
                                  </div>
                                </form>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="order-1 md:order-2 lg:order-3 min-w-0 w-full max-w-[360px] mx-auto md:max-w-none md:mx-0">
                          <VideoPreviewPlayer
                            previewUrl={selectedOrder.previewUrl}
                            title={selectedOrder.title}
                            platform={selectedOrder.platform}
                            compact
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  );
                })()}
          
                {isWaModalOpen && (
                  <div className="fixed inset-0 z-[60] pointer-events-none">
                    <div
                      onClick={() => setIsWaModalOpen(false)}
                      className="fixed inset-0 bg-slate-900/10 pointer-events-auto"
                    />
                    <div
                      style={{
                        top: `${waPopoverPos.top}px`,
                        right: `${waPopoverPos.right}px`,
                        width: `${waPopoverPos.width}px`,
                        backgroundImage:
                          "linear-gradient(145deg, rgba(255, 255, 255, 0.96) 0%, rgba(240, 249, 255, 0.55) 58%, rgba(254, 243, 199, 0.45) 100%)",
                      }}
                      className="fixed z-10 pointer-events-auto origin-top-right bg-white rounded-2xl border border-sky-100 p-4 shadow-2xl space-y-3 max-h-[calc(100vh-24px)] flex flex-col"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 shrink-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <Bell className="w-4 h-4 text-amber-500 shrink-0" />
                          <h3 className="font-bold text-sm text-slate-900 truncate">Riwayat Notifikasi WA</h3>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={handleMarkAllWaAsRead}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                          >
                            Tandai Semua Dibaca
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsWaModalOpen(false)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <div className="space-y-2 overflow-y-auto pr-1 flex-1 min-h-0">
                        {(Array.isArray(waLogs) ? waLogs.length : 0) === 0 ? (
                          <p className="text-xs text-slate-400 py-2">Belum ada log notifikasi WA.</p>
                        ) : (
                          waLogs.map((log) => {
                            const isRead = Array.isArray(readWaLogIds) && readWaLogIds.includes(log.id);
                            return (
                              <div
                                key={log.id}
                                className={`p-3 rounded-xl border border-slate-200/80 text-xs space-y-1 ${
                                  isRead ? "bg-slate-100/70 opacity-65" : "bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 font-semibold text-slate-800">
                                  <span className="truncate">
                                    {log.event} → {log.targetName} (+{log.phone})
                                  </span>
                                  <span className="text-[11px] text-slate-400 shrink-0">{log.time}</span>
                                </div>
                                <p className="text-slate-600">{log.message}</p>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {activeTiktokAccount && (() => {
                  const linkedOrders = (Array.isArray(orders) ? orders : []).filter(
                    (ord) => isOrderOwnedByCurrentAccount(ord) && isOrderMatchedToTiktokAccount(ord, activeTiktokAccount)
                  );
                  const checkPosted = (ord) => {
                    if (typeof isOrderPostedStatus === "function") return isOrderPostedStatus(ord);
                    const st = String(ord?.status || "").trim().toLowerCase();
                    return Boolean(ord?.isPosted) || Boolean(ord?.postedAt) || st === "sudah diposting";
                  };
                  const checkReadyToPost = (ord) => {
                    if (typeof isOrderReadyToPostStatus === "function") return isOrderReadyToPostStatus(ord);
                    const st = String(ord?.status || "").trim().toLowerCase();
                    return !checkPosted(ord) && (st === "siap posting" || st === "selesai");
                  };
                  const readyToPostList = linkedOrders.filter((ord) => checkReadyToPost(ord));
                  const postedList = linkedOrders.filter((ord) => checkPosted(ord));
                  const inProgressList = linkedOrders.filter(
                    (ord) => !checkReadyToPost(ord) && !checkPosted(ord)
                  );
          
                  const q = (accountSearchQuery || "").trim().toLowerCase();
                  const filteredOrders = linkedOrders.filter((ord) => {
                    const matchesQuery =
                      !q ||
                      String(ord.id || "").toLowerCase().includes(q) ||
                      String(ord.title || "").toLowerCase().includes(q) ||
                      String(ord.brand || "").toLowerCase().includes(q);
                    const matchesStatus =
                      accountStatusFilter === "Semua" || ord.status === accountStatusFilter;
                    const matchesPlatform =
                      accountPlatformFilter === "Semua" || ord.platform === accountPlatformFilter;
                    return matchesQuery && matchesStatus && matchesPlatform;
                  });
          
                  const removedSet = new Set((Array.isArray(removedTtTypes) ? removedTtTypes : []).map((x) => String(x || "").trim().toLowerCase()));
                  const allAvailableTypes = Array.from(
                    new Map(
                      sanitizeContentTypes([
                        ...TIKTOK_CONTENT_TYPES,
                        ...(Array.isArray(editTtSelectedTypes) ? editTtSelectedTypes : []),
                      ])
                        .filter((t) => !removedSet.has(String(t || "").trim().toLowerCase()))
                        .map((t) => [String(t || "").trim().toLowerCase(), String(t || "").trim()])
                    ).values()
                  ).filter(Boolean);
          
                  return (
                    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-start lg:items-center justify-center p-4 pt-12 pb-24 lg:p-4 overflow-y-auto no-scrollbar">
                      <div className="bg-white rounded-2xl border border-slate-200 max-w-5xl w-full shrink-0 lg:max-h-[90vh] lg:flex lg:flex-col shadow-2xl lg:overflow-hidden">
                        {/* Header */}
                        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/70">
                          <div className="flex items-center gap-3 min-w-0">
                            {(() => {
                              const logoSrc = String(
                                activeTiktokAccount?.logoUrl ||
                                  activeTiktokAccount?.avatarUrl ||
                                  activeTiktokAccount?.photoURL ||
                                  activeTiktokAccount?.logo ||
                                  ""
                              ).trim();
                              const brandLabel = String(
                                activeTiktokAccount?.brandName || activeTiktokAccount?.accountName || "CF"
                              ).trim();
                              const brandLower = brandLabel.toLowerCase();
          
                              if (logoSrc) {
                                return (
                                  <img
                                    src={logoSrc}
                                    alt={brandLabel}
                                    className="w-10 h-10 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                                  />
                                );
                              }
          
                              let badgeStyle = "bg-slate-900 text-white";
                              if (brandLower.includes("primagold") || brandLower.includes("kambing")) {
                                badgeStyle = "bg-[#6F0092] text-[#fff6f6]";
                              } else if (brandLower.includes("herbapil") || brandLower.includes("madu")) {
                                badgeStyle = "bg-[#164c19] text-[#fff6f6]";
                              } else if (brandLower.includes("youzhi") || brandLower.includes("ziozi") || brandLower.includes("salep")) {
                                badgeStyle = "bg-[#700909] text-[#FFC561]";
                              }
          
                              const initials = brandLabel
                                .split(/\s+/)
                                .filter(Boolean)
                                .slice(0, 2)
                                .map((w) => w[0]?.toUpperCase() || "")
                                .join("") || "♪";
          
                              return (
                                <div
                                  className={`w-10 h-10 rounded-xl ${badgeStyle} flex items-center justify-center font-bold text-xs tracking-wide shadow-xs shrink-0`}
                                  title={brandLabel}
                                >
                                  {initials}
                                </div>
                              );
                            })()}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-base text-slate-900 truncate">
                                  {activeTiktokAccount.accountName || activeTiktokAccount.brandName}
                                </h3>
                                <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-[11px] font-semibold">
                                  {activeTiktokAccount.brandName}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500">
                                Monitoring konten akun & manajemen akun TikTok
                              </p>
                            </div>
                          </div>
          
                          
                          <div className="relative z-20 flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setActiveTiktokAccountId(null)}
                            className="p-2 rounded-xl hover:bg-slate-200/70 text-slate-600 cursor-pointer shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                          </div>
                        </div>
          
                        {/* Tab & Aksi Hapus (Khusus Brand Manager) */}
                        <div className="px-6 pt-3 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap bg-white">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setTiktokDrawerTab("monitoring")}
                              className={
                                "px-3.5 py-2 text-xs font-semibold border-b-2 transition cursor-pointer " +
                                (tiktokDrawerTab === "monitoring"
                                  ? "border-sky-600 text-sky-700"
                                  : "border-transparent text-slate-500 hover:text-slate-800")
                              }
                            >
                              Daftar Konten Akun ({linkedOrders.length})
                            </button>
                            {isBrandManager && (
                              <button
                                type="button"
                                onClick={() => setTiktokDrawerTab("edit")}
                                className={
                                  "px-3.5 py-2 text-xs font-semibold border-b-2 transition cursor-pointer " +
                                  (tiktokDrawerTab === "edit"
                                    ? "border-sky-600 text-sky-700"
                                    : "border-transparent text-slate-500 hover:text-slate-800")
                                }
                              >
                                Edit Akun & Jenis Konten
                              </button>
                            )}
                          </div>
          
                          {isBrandManager && (
                            <button
                              type="button"
                              disabled={isDeletingTtAccount}
                              onClick={handleDeleteTiktokAccount}
                              className="mb-2 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                            >
                              {isDeletingTtAccount ? "Menghapus..." : "Hapus Akun"}
                            </button>
                          )}
                        </div>
          
                        {/* Body */}
                        <div className="p-6 overflow-y-auto space-y-5 flex-1 bg-slate-50/40">
                          {tiktokDrawerTab === "monitoring" || !isBrandManager ? (
                            <>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                                  <div className="text-[11px] font-semibold text-slate-600 uppercase">
                                    Dalam Produksi
                                  </div>
                                  <div className="text-2xl font-bold text-slate-900 mt-0.5">
                                    {inProgressList.length}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Antrean / Proses / Review / Revisi
                                  </div>
                                </div>
          
                                <div className="rounded-xl border border-emerald-200 bg-white p-3.5">
                                  <div className="text-[11px] font-semibold text-emerald-700 uppercase">
                                    Siap Posting
                                  </div>
                                  <div className="text-2xl font-bold text-slate-900 mt-0.5">
                                    {readyToPostList.length}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Status "Selesai" & belum diposting
                                  </div>
                                </div>
          
                                <div className="rounded-xl border border-sky-200 bg-white p-3.5">
                                  <div className="text-[11px] font-semibold text-sky-700 uppercase">
                                    Sudah Diposting
                                  </div>
                                  <div className="text-2xl font-bold text-slate-900 mt-0.5">
                                    {postedList.length}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Sudah ditandai terposting di Detail Order
                                  </div>
                                </div>
                              </div>
          
                              {/* Baris Cari ID Order, Judul Konten, atau Brand + Filter Status & Platform */}
                              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
                                <input
                                  type="text"
                                  value={accountSearchQuery}
                                  onChange={(e) => setAccountSearchQuery(e.target.value)}
                                  placeholder="Cari ID order, judul konten, atau brand..."
                                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-sky-500"
                                />
                                <select
                                  value={accountStatusFilter}
                                  onChange={(e) => setAccountStatusFilter(e.target.value)}
                                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white text-slate-700 focus:outline-none focus:border-sky-500"
                                >
                                  <option value="Semua">Semua Status</option>
                                  {Object.keys(STATUS_CONFIG || {}).map((st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={accountPlatformFilter}
                                  onChange={(e) => setAccountPlatformFilter(e.target.value)}
                                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white text-slate-700 focus:outline-none focus:border-sky-500"
                                >
                                  <option value="Semua">Semua Platform</option>
                                  {(PLATFORMS || ["TikTok", "Instagram Reels", "YouTube Shorts"]).map((pf) => (
                                    <option key={pf} value={pf}>
                                      {pf}
                                    </option>
                                  ))}
                                </select>
                              </div>
          
                              {/* Grid Kotak-Kotak (Card Grid) Daftar Konten Akun */}
                              {filteredOrders.length === 0 ? (
                                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                                  Belum ada konten order yang sesuai dengan filter pada akun ini.
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
                                  {filteredOrders.map((ord) => {
                                    const stCfg = STATUS_CONFIG[ord.status] || {
                                      label: ord.status || "Antrean",
                                      badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                                      dotClass: "bg-slate-500",
                                    };
                                    const isReady = ord.status === "Selesai" && !ord.isPosted;
                                    const isPosted = ord.status === "Selesai" && Boolean(ord.isPosted);
          
                                    return (
                                      <div
                                        key={ord.docId || ord.id}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (typeof setActiveTiktokAccountId === "function") setActiveTiktokAccountId(null);
                                          if (typeof setSelectedOrderId === "function") setSelectedOrderId(ord.docId || ord.id);
                                        }}
                                        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-sky-400 transition flex flex-col justify-between gap-4 cursor-pointer"
                                      >
                                        <div className="space-y-2.5">
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 text-[11px] font-bold truncate">
                                              {ord.id} • {ord.brand || activeTiktokAccount.brandName}
                                            </span>
                                            <span
                                              className={
                                                "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold shrink-0 " +
                                                (isPosted
                                                  ? "bg-sky-50 text-sky-700 border-sky-200"
                                                  : isReady
                                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                    : stCfg.badgeClass)
                                              }
                                            >
                                              <span
                                                className={
                                                  "w-1.5 h-1.5 rounded-full " +
                                                  (isPosted
                                                    ? "bg-sky-500"
                                                    : isReady
                                                      ? "bg-emerald-500"
                                                      : stCfg.dotClass || "bg-slate-500")
                                                }
                                              />
                                              {isPosted ? "Sudah Diposting" : isReady ? "Siap Posting" : stCfg.label}
                                            </span>
                                          </div>
          
                                          <div>
                                            <h4 className="font-bold text-sm text-slate-900 line-clamp-1">
                                              {ord.title}
                                            </h4>
                                            <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                                              {ord.brief || ord.contentType || "-"}
                                            </p>
                                          </div>
                                        </div>
          
                                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 text-[11px] font-semibold truncate">
                                              {(() => {
                                                const plat = ord.platform || "TikTok";
                                                const ratio = ord.aspectRatio || "9:16";
                                                const kind = String(
                                                  ord.contentType || ord.type || ord.contentCategory || ""
                                                ).trim();
                                                return `${plat} (${ratio})${kind ? `-${kind}` : ""}`;
                                              })()}
                                            </span>
                                            <span className="text-[11px] text-slate-500 truncate">
                                              {ord.deadline || "-"}
                                            </span>
                                          </div>
          
                                          <span className="inline-flex items-center gap-0.5 text-xs font-bold text-sky-700 shrink-0">
                                            <span>Detail</span>
                                            <ChevronRight className="w-3.5 h-3.5" />
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          ) : !canEditTiktokCard(currentUser?.role) ? (
                            <div className="bg-white rounded-2xl border border-slate-200 p-5 text-xs text-slate-600">
                              Pengubahan data akun TikTok hanya tersedia untuk Brand Manager.
                            </div>
                          ) : (
                            /* Tab Edit Akun & Jenis Konten (Khusus Brand Manager) */
                            <form
                              onSubmit={handleUpdateTiktokAccountDetail}
                              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Nama Brand
                                  </label>
                                  <input
                                    type="text"
                                    value={editTtBrandName}
                                    onChange={(e) => setEditTtBrandName(e.target.value)}
                                    placeholder="Contoh: PrimaGold"
                                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-sky-500"
                                    required
                                  />
                                </div>
          
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Handle / Akun TikTok
                                  </label>
                                  <input
                                    type="text"
                                    value={editTtAccountName}
                                    onChange={(e) => setEditTtAccountName(e.target.value)}
                                    placeholder="@primagold_official"
                                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-sky-500"
                                    required
                                  />
                                </div>
                              </div>
          
                              {/* LOGO_EDIT_SECTION */}
                              <div className="space-y-2">
                                <label className="block text-xs font-semibold text-slate-700">Logo Brand</label>
                                <div className="flex flex-wrap items-center gap-3">
                                  <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                                    {editTtBrandLogo ? (
                                      <img src={editTtBrandLogo} alt="Logo Brand" className="w-full h-full object-cover" />
                                    ) : (
                                      <span className="text-[11px] font-bold text-slate-400">LOGO</span>
                                    )}
                                  </div>
                                  <label className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                                    Pilih / Ganti Logo
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={(e) => handleTtLogoFileChange(e, "edit")}
                                      className="hidden"
                                    />
                                  </label>
                                  {editTtBrandLogo && (
                                    <button
                                      type="button"
                                      onClick={() => setEditTtBrandLogo("")}
                                      className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    >
                                      Hapus Logo
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="space-y-3">
                                <label className="block text-xs font-semibold text-slate-700">
                                  Jenis Konten Akun (Pilar Konten & Format Konten)
                                </label>
                                <div className="space-y-2">
                                  <div className="text-[11px] font-bold text-emerald-700">Pilar Konten Video</div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {PILAR_KONTEN_TYPES.map((typeName) => {
                                      const active = (Array.isArray(editTtSelectedTypes) ? editTtSelectedTypes : []).includes(typeName);
                                      return (
                                        <button
                                          key={typeName}
                                          type="button"
                                          onClick={() => toggleEditTtContentType(typeName)}
                                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${getContentTypeChipClass(typeName, active)}`}
                                        >
                                          {active ? "✓ " : "+ "}{typeName}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                                <div className="border-t border-slate-200 pt-2.5 space-y-2">
                                  <div className="text-[11px] font-bold text-amber-700">Format Konten Video</div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {FORMAT_KONTEN_TYPES.map((typeName) => {
                                      const active = (Array.isArray(editTtSelectedTypes) ? editTtSelectedTypes : []).includes(typeName);
                                      return (
                                        <button
                                          key={typeName}
                                          type="button"
                                          onClick={() => toggleEditTtContentType(typeName)}
                                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${getContentTypeChipClass(typeName, active)}`}
                                        >
                                          {active ? "✓ " : "+ "}{typeName}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                                {allAvailableTypes.filter((t) => !PILAR_KONTEN_SET.has(t.toLowerCase()) && !FORMAT_KONTEN_SET.has(t.toLowerCase())).length > 0 && (
                                  <div className="border-t border-slate-200 pt-2.5 space-y-2">
                                    <div className="text-[11px] font-bold text-slate-600">Tag Kustom</div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {allAvailableTypes
                                        .filter((t) => !PILAR_KONTEN_SET.has(t.toLowerCase()) && !FORMAT_KONTEN_SET.has(t.toLowerCase()))
                                        .map((typeName) => {
                                          const active = (Array.isArray(editTtSelectedTypes) ? editTtSelectedTypes : []).includes(typeName);
                                          return (
                                            <button
                                              key={typeName}
                                              type="button"
                                              onClick={() => toggleEditTtContentType(typeName)}
                                              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${getContentTypeChipClass(typeName, active)}`}
                                            >
                                              {active ? "✓ " : "+ "}{typeName}
                                            </button>
                                          );
                                        })}
                                    </div>
                                  </div>
                                )}
          
                                <div className="flex items-center gap-2 pt-2">
                                  <input
                                    type="text"
                                    value={editTtCustomType}
                                    onChange={(e) => setEditTtCustomType(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleAddEditTtCustomType();
                                      }
                                    }}
                                    placeholder="Tambah jenis konten kustom baru..."
                                    className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-sky-500"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleAddEditTtCustomType}
                                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                                  >
                                    Tambah Tag
                                  </button>
                                </div>
                              </div>
          
                              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setTiktokDrawerTab("monitoring")}
                                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                                >
                                  Batal
                                </button>
                                <button
                                  type="submit"
                                  disabled={isSavingTtEdit}
                                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50 duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                                >
                                  {isSavingTtEdit ? "Menyimpan..." : "Simpan Perubahan Akun"}
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
          
                {isAddTiktokModalOpen && canCreateTiktokAccount(currentUser?.role) && (
                  <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-base text-slate-900">Tambah Akun TikTok</h3>
                        <button
                          type="button"
                          onClick={() => setIsAddTiktokModalOpen(false)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      {/* LOGO_ADD_SECTION */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">Logo Brand (Opsional)</label>
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                            {ttBrandLogo ? (
                              <img src={ttBrandLogo} alt="Preview Logo Brand" className="w-full h-full object-cover" />
                            ) : (
                              <span className="text-[10px] font-bold text-slate-400">LOGO</span>
                            )}
                          </div>
                          <label className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                            Upload Logo
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleTtLogoFileChange(e, "add")}
                              className="hidden"
                            />
                          </label>
                          {ttBrandLogo && (
                            <button
                              type="button"
                              onClick={() => setTtBrandLogo("")}
                              className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </div>
                      <form onSubmit={handleSaveTiktokAccount} className="space-y-3.5">
                                      <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Brand <span className="text-rose-600">*</span></label>
                          <input
                            type="text"
                            required
                            value={ttBrandName}
                            onChange={(e) => setTtBrandName(e.target.value)}
                            placeholder="Contoh: PrimaGold"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Akun TikTok <span className="text-rose-600">*</span></label>
                          <input
                            type="text"
                            required
                            value={ttAccountName}
                            onChange={(e) => setTtAccountName(e.target.value)}
                            placeholder="Contoh: @primagold.id"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Pilihan Jenis Konten (Bisa pilih lebih dari 1) <span className="text-rose-600">*</span>
                          </label>
                          <div className="space-y-3 max-h-60 overflow-y-auto p-3 rounded-xl border border-slate-200 bg-slate-50/60">
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-bold text-emerald-700">Pilar Konten Video</div>
                              <div className="flex flex-wrap gap-1.5">
                                {PILAR_KONTEN_TYPES.map((ct) => {
                                  const checked = ttSelectedTypes.includes(ct);
                                  return (
                                    <button
                                      key={ct}
                                      type="button"
                                      onClick={() => toggleTtContentType(ct)}
                                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${getContentTypeChipClass(ct, checked)}`}
                                    >
                                      {checked ? "✓ " : "+ "}{ct}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            <div className="border-t border-slate-200 pt-2.5 space-y-1.5">
                              <div className="text-[11px] font-bold text-amber-700">Format Konten Video</div>
                              <div className="flex flex-wrap gap-1.5">
                                {FORMAT_KONTEN_TYPES.map((ct) => {
                                  const checked = ttSelectedTypes.includes(ct);
                                  return (
                                    <button
                                      key={ct}
                                      type="button"
                                      onClick={() => toggleTtContentType(ct)}
                                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer ${getContentTypeChipClass(ct, checked)}`}
                                    >
                                      {checked ? "✓ " : "+ "}{ct}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                          {(Array.isArray(ttSelectedTypes) ? ttSelectedTypes.length : 0) === 0 && (
                            <p className="text-[11px] text-rose-600 mt-1">Pilih minimal 1 jenis konten.</p>
                          )}
                        </div>
                        <div className="pt-2 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setIsAddTiktokModalOpen(false)}
                            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            disabled={(Array.isArray(ttSelectedTypes) ? ttSelectedTypes.length : 0) === 0}
                            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                          >
                            Simpan Akun TikTok
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}
              </div>
                <ScheduleFormModal
                  isOpen={scheduleModalState.isOpen}
                  mode={scheduleModalState.mode}
                  order={scheduleModalState.targetOrder}
                  isSaving={scheduleModalState.isSaving}
                  onClose={() =>
                    setScheduleModalState({ isOpen: false, mode: "create", targetOrder: null, isSaving: false })
                  }
                  onSubmitSchedule={async (values) => {
                    if (scheduleModalState.mode === "edit") {
                      await handleSaveScheduleUpdate(values);
                      return;
                    }
                    const targetOrd = scheduleModalState.targetOrder || selectedOrder;
                    if (!targetOrd) return;
                    setScheduleModalState((prev) => ({ ...prev, isSaving: true }));
                    try {
                      await applyReadyToPostWithSchedule(targetOrd, values);
                      setScheduleModalState({ isOpen: false, mode: "create", targetOrder: null, isSaving: false });
                    } catch (err) {
                      console.error("Gagal menetapkan Siap Posting dengan jadwal:", err);
                      alert(err?.message || "Gagal menyimpan jadwal Siap Posting.");
                      setScheduleModalState((prev) => ({ ...prev, isSaving: false }));
                    }
                  }}
                />
          
                {pendingDeleteOrder && (
                  <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-rose-200 shadow-2xl max-w-md w-full p-6 space-y-4">
                      <div className="space-y-1.5">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold">
                          Peringatan Penghapusan Orderan
                        </div>
                        <h3 className="text-lg font-bold text-slate-900">
                          Hapus Orderan Video?
                        </h3>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          Orderan video{" "}
                          <span className="font-bold text-slate-900">
                            {pendingDeleteOrder.id ? `${pendingDeleteOrder.id} - ` : ""}
                            {pendingDeleteOrder.title || "tanpa judul"}
                          </span>{" "}
                          akan dihapus secara permanen dan tidak dapat dikembalikan. Apakah Anda yakin ingin melanjutkan?
                        </p>
                      </div>
          
                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          disabled={isDeletingOrder}
                          onClick={() => setPendingDeleteOrder(null)}
                          className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingOrder}
                          onClick={confirmDeleteVideoOrder}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 text-white text-xs font-bold transition-all cursor-pointer duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {isDeletingOrder ? "Menghapus..." : "Ya, Hapus Orderan"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
        </div>
        <div className={`w-full min-w-0 relative z-0 mt-2 lg:mt-0 h-auto lg:sticky lg:top-3 lg:self-start ${import.meta.env.DEV && devPreviewRole ? "lg:h-[calc(100vh_-_4.25rem)]" : "lg:h-[calc(100vh_-_1.5rem)]"} flex flex-col shrink-0 transition-all duration-300 ease-in-out lg:overflow-hidden ${activeLeftNav === "preproduction" || activeLeftNav === "analytics" || activeLeftNav === "tiktok_growth" ? "hidden lg:flex lg:w-0 lg:ml-0 lg:opacity-0 lg:pointer-events-none" : activeLeftNav === "team" || activeLeftNav === "tiktok_profile" ? "hidden lg:flex lg:w-[25%] lg:ml-3 lg:opacity-100 lg:translate-x-0" : "w-full cf-cal-home lg:w-[25%] lg:ml-3 lg:opacity-100 lg:translate-x-0"}`}>
          <div className="w-full h-full flex flex-col gap-2.5 min-h-0">
          <div className="bg-white rounded-2xl border border-sky-100/90 shadow-sm px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-bold text-slate-800 truncate">Notifikasi Tim</span>
            <button type="button" onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const width = Math.min(400, Math.max(290, window.innerWidth - 24));
              const right = Math.max(12, Math.min(window.innerWidth - rect.right, window.innerWidth - width - 12));
              const top = Math.min(rect.bottom + 8, window.innerHeight - 260);
              setWaPopoverPos({ top, right, width });
              setIsWaModalOpen((prev) => !prev);
            }} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 hover:shadow-sm cursor-pointer shrink-0">
              <Bell className="w-3.5 h-3.5 text-amber-600" />
              <span className="whitespace-nowrap shrink-0">Notif WA</span>
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold">{Array.isArray(waLogs) ? waLogs.filter((l) => !(Array.isArray(readWaLogIds) && readWaLogIds.includes(l.id))).length : 0}</span>
            </button>
          </div>
          <div className="w-full flex-1 min-h-0 flex flex-col">
          {isTalent ? (
            <TalentScheduleCalendar
              submissions={talentSubmissions}
              currentUser={currentUser}
              onSelectSubmission={(item) => {
                setActiveLeftNav("talent");
                setTalentCalendarOpenId(item?.docId || item?.id || null);
              }}
            />
          ) : (
          <PostingSchedulePanel
            orders={typeof orders !== "undefined" ? orders : []}
            canEditSchedule={Boolean(!isAuditor && (isBrandManager || (typeof canCurateOrder === "function" && canCurateOrder(currentUser?.role))))}
            onSelectOrder={(ord) => {
              const targetOrderId = ord?.docId || ord?.id || null;
              if (!targetOrderId) return;
              if (typeof setActiveTiktokAccountId === "function") setActiveTiktokAccountId(null);
              if (typeof setShowNotificationsModal === "function") setShowNotificationsModal(false);
              if (typeof setSelectedOrderId === "function") setSelectedOrderId(targetOrderId);
            }}
          />
          )}
          </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}



function formatDateKeyLocal(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseMinutesFromHHMM(hhmm) {
  if (!hhmm || typeof hhmm !== "string") return null;
  const clean = hhmm.trim().slice(0, 5);
  const parts = clean.split(":");
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const min = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(min)) return null;
  return h * 60 + min;
}

function JogjaPrayerReminderModal() {
  const [prayerTimes, setPrayerTimes] = React.useState({
    dhuhr: "11:45",
    asr: "15:05",
  });
  const [activePrayer, setActivePrayer] = React.useState(null);
  const activePrayerRef = React.useRef(null);
  const shownKeysRef = React.useRef(new Set());
  const prayerTimesRef = React.useRef(prayerTimes);

  React.useEffect(() => {
    prayerTimesRef.current = prayerTimes;
  }, [prayerTimes]);

  React.useEffect(() => {
    activePrayerRef.current = activePrayer;
  }, [activePrayer]);

  React.useEffect(() => {
    const todayKey = formatDateKeyLocal(new Date());
    try {
      const saved = JSON.parse(window.localStorage.getItem("cf_jogja_prayer_shown_v1") || "{}");
      if (saved && saved.date === todayKey && Array.isArray(saved.keys)) {
        shownKeysRef.current = new Set(saved.keys);
      } else {
        window.localStorage.setItem(
          "cf_jogja_prayer_shown_v1",
          JSON.stringify({ date: todayKey, keys: [] })
        );
      }
    } catch (_) {}
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);

    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();

    fetch(
      `https://api.aladhan.com/v1/timings/${dd}-${mm}-${yyyy}?latitude=-7.7956&longitude=110.3695&method=20`,
      { signal: controller.signal }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json || !json.data || !json.data.timings) return;
        const dhuhr = String(json.data.timings.Dhuhr || "").slice(0, 5);
        const asr = String(json.data.timings.Asr || "").slice(0, 5);
        if (parseMinutesFromHHMM(dhuhr) !== null && parseMinutesFromHHMM(asr) !== null) {
          setPrayerTimes({ dhuhr, asr });
        }
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timer));

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const persistShownKey = React.useCallback((prayerId, dateKey) => {
    shownKeysRef.current.add(`${dateKey}:${prayerId}`);
    try {
      window.localStorage.setItem(
        "cf_jogja_prayer_shown_v1",
        JSON.stringify({
          date: dateKey,
          keys: Array.from(shownKeysRef.current),
        })
      );
    } catch (_) {}
  }, []);

  const handleCloseModal = React.useCallback(() => {
    const current = activePrayerRef.current;
    if (current) {
      persistShownKey(current.id, current.dateKey);
    }
    setActivePrayer(null);
  }, [persistShownKey]);

  React.useEffect(() => {
    const evaluateSchedule = () => {
      const now = new Date();
      const day = now.getDay(); // 0=Minggu, 1=Senin..5=Jumat, 6=Sabtu
      const dateKey = formatDateKeyLocal(now);
      const nowMins = now.getHours() * 60 + now.getMinutes();

      if (day === 0) {
        setActivePrayer(null);
        return;
      }

      const currentActive = activePrayerRef.current;
      if (currentActive) {
        const diff = nowMins - currentActive.prayerMinutes;
        if (diff > 30 || diff < 0) {
          persistShownKey(currentActive.id, currentActive.dateKey);
          setActivePrayer(null);
          return;
        }
      }

      const times = prayerTimesRef.current;
      const dhuhrMins = parseMinutesFromHHMM(times.dhuhr);
      const asrMins = parseMinutesFromHHMM(times.asr);
      const candidates = [];

      if (dhuhrMins !== null) {
        candidates.push({
          id: "dhuhr",
          label: "Dzuhur",
          time: times.dhuhr,
          prayerMinutes: dhuhrMins,
          dateKey,
        });
      }

      if (day >= 1 && day <= 5 && asrMins !== null) {
        candidates.push({
          id: "asr",
          label: "Ashar",
          time: times.asr,
          prayerMinutes: asrMins,
          dateKey,
        });
      }

      for (const item of candidates) {
        const key = `${dateKey}:${item.id}`;
        if (shownKeysRef.current.has(key)) continue;
        const elapsed = nowMins - item.prayerMinutes;
        if (elapsed >= 0 && elapsed <= 30) {
          persistShownKey(item.id, item.dateKey);
          setActivePrayer(item);
          return;
        }
      }
    };

    evaluateSchedule();
    const intervalId = window.setInterval(evaluateSchedule, 20000);
    return () => window.clearInterval(intervalId);
  }, [persistShownKey]);
  if (!activePrayer) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] pointer-events-auto flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={"Pengingat Sholat " + activePrayer.label + " Yogyakarta"}
      onClick={handleCloseModal}
    >
      <style>{`
        @keyframes cfPrayerBellSwing {
          0%, 100% { transform: rotate(0deg); }
          12% { transform: rotate(18deg); }
          24% { transform: rotate(-16deg); }
          36% { transform: rotate(12deg); }
          48% { transform: rotate(-9deg); }
          60% { transform: rotate(5deg); }
          72% { transform: rotate(0deg); }
        }
        .cf-prayer-bell {
          transform-origin: 50% 14%;
          animation: cfPrayerBellSwing 2.2s ease-in-out infinite;
        }
      `}</style>

      <div
        className="relative w-full max-w-md sm:max-w-lg rounded-3xl border-2 border-amber-200/85 bg-gradient-to-b from-teal-900 via-emerald-800 to-amber-100 shadow-2xl text-white pointer-events-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Animasi lonceng bergerak sedikit keluar di ujung kanan atas */}
        <div
          className="pointer-events-none absolute -top-3.5 -right-3.5 z-20 flex h-12 w-12 items-center justify-center rounded-full border-2 border-amber-200 bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 text-emerald-950 shadow-xl"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            className="cf-prayer-bell h-6 w-6"
            fill="currentColor"
          >
            <path d="M12 2a1.5 1.5 0 0 0-1.5 1.5v.68A6.5 6.5 0 0 0 5.5 10.6v4.65l-1.7 1.7a.75.75 0 0 0 .53 1.28h15.34a.75.75 0 0 0 .53-1.28l-1.7-1.7V10.6a6.5 6.5 0 0 0-5-6.42V3.5A1.5 1.5 0 0 0 12 2zm0 19.5a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 21.5z" />
          </svg>
        </div>

        <div className="relative overflow-hidden rounded-3xl">
          <svg
            viewBox="0 0 480 500"
            className="pointer-events-none absolute inset-0 h-full w-full"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="cfMosqueSkyGrad" x1="240" y1="0" x2="240" y2="500" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0f3d3e" />
                <stop offset="46%" stopColor="#146c5c" />
                <stop offset="84%" stopColor="#a7f3d0" stopOpacity="0.62" />
                <stop offset="100%" stopColor="#fef3c7" />
              </linearGradient>
              <radialGradient id="cfClockGlassGrad" cx="240" cy="225" r="108" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
                <stop offset="72%" stopColor="#ecfdf5" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#d1fae5" stopOpacity="0.45" />
              </radialGradient>
            </defs>

            <rect width="480" height="500" fill="url(#cfMosqueSkyGrad)" />

            <circle cx="72" cy="64" r="28" stroke="#fde68a" strokeWidth="1.2" opacity="0.22" fill="none" />
            <circle cx="402" cy="78" r="22" stroke="#fde68a" strokeWidth="1.2" opacity="0.2" fill="none" />

            {/* Menara masjid sisi kiri */}
            <rect x="44" y="145" width="28" height="260" fill="#ecfdf5" opacity="0.46" />
            <rect x="38" y="208" width="40" height="6" rx="2.5" fill="#fde68a" opacity="0.7" />
            <path d="M44 145 Q58 106 72 145 Z" fill="#fef3c7" opacity="0.75" />
            <circle cx="58" cy="101" r="3.5" fill="#fbbf24" />

            {/* Kubah utama & kubah samping */}
            <path d="M142 390 C142 298, 338 298, 338 390 Z" fill="#f0fdfa" opacity="0.68" />
            <path d="M232 322 Q240 296 248 322" stroke="#fbbf24" strokeWidth="2.4" fill="none" />
            <path d="M78 402 C78 344, 182 344, 182 402 Z" fill="#ccfbf1" opacity="0.55" />
            <path d="M298 402 C298 344, 402 344, 402 402 Z" fill="#ccfbf1" opacity="0.55" />

            {/* Dinding & gerbang masjid bawah */}
            <rect x="0" y="386" width="480" height="114" fill="#f8fafc" opacity="0.86" />
            <path d="M210 500 L210 436 Q240 410 270 436 L270 500 Z" fill="#0f766e" opacity="0.22" />

            <circle
              cx="240"
              cy="225"
              r="98"
              fill="url(#cfClockGlassGrad)"
              stroke="#ffffff"
              strokeWidth="1.6"
              strokeOpacity="0.75"
            />
          </svg>

          <div className="relative z-10 flex flex-col items-center px-6 sm:px-8 pt-5 pb-7 text-center">
            <div className="flex w-full items-center justify-between pr-8">
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide text-amber-200 backdrop-blur-sm border border-white/25">
                {"Yogyakarta"}
              </span>
              <button
                type="button"
                onClick={handleCloseModal}
                aria-label="Tutup popup sholat"
                className="cursor-pointer rounded-full bg-black/25 px-3 py-1 text-xs font-bold text-white/95 hover:bg-black/40 transition-colors"
              >
                ✕
              </button>
            </div>

            <p className="mt-2 text-xs sm:text-sm font-semibold tracking-widest uppercase text-amber-200">
              {"Hayya 'Alash-Shalah"}
            </p>
            <h2 className="mt-0.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-white drop-shadow">
              {"Pengingat Waktu Sholat"}
            </h2>

            {/* Lingkaran konten jam & nama waktu sholat */}
            <div className="my-4 flex h-44 w-44 sm:h-48 sm:w-48 flex-col items-center justify-center rounded-full border-2 border-white/85 bg-white/80 px-4 text-slate-900 shadow-lg backdrop-blur-md">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                {"WIB"}
              </span>
              <span className="text-4xl sm:text-[42px] leading-none font-black tracking-tight text-slate-900 mt-0.5">
                {activePrayer.time}
              </span>
              <span className="mt-2 rounded-full bg-emerald-800 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
                {activePrayer.label}
              </span>
            </div>

            {/* Pesan ajakan dengan kontras tinggi agar mudah dibaca */}
            <div className="w-full max-w-md rounded-2xl border border-emerald-950/20 bg-slate-900/85 px-4 py-3 text-sm leading-relaxed text-white shadow-md backdrop-blur-sm">
              <p>
                {"Telah masuk waktu sholat "}
                <strong className="font-extrabold text-amber-300">{activePrayer.label}</strong>
                {" wilayah Yogyakarta. Mari sejenak jeda & tunaikan ibadah."}
              </p>
              <p className="mt-2 text-xs text-emerald-100/95">
                <strong className="font-bold text-white">CreativeFlow Studio</strong>{" "}
                <span className="font-light text-emerald-100/80">support by</span>{" "}
                <strong className="font-bold text-amber-200">ADSY</strong>
              </p>
            </div>

            <div className="mt-4 flex w-full max-w-md flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={handleCloseModal}
                className="cursor-pointer flex-1 rounded-full bg-emerald-700 px-5 py-3 text-sm font-bold text-white shadow-md hover:bg-emerald-800 active:scale-[0.99] transition-all"
              >
                {"Sholat Sekarang"}
              </button>
              <button
                type="button"
                onClick={handleCloseModal}
                className="cursor-pointer flex-1 rounded-full border border-emerald-950/25 bg-white px-5 py-3 text-sm font-bold text-slate-900 hover:bg-emerald-50 transition-colors"
              >
                {"Abaikan"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <CreativeFlowApp />
      <JogjaPrayerReminderModal />
    </AppErrorBoundary>
  );
}


function resolveCatSceneKey(now = new Date()) {
  const day = now.getDay(); // 0=Minggu, 1=Senin..5=Jumat, 6=Sabtu
  const mins = now.getHours() * 60 + now.getMinutes();

  // 21:00 - 06:00 berlaku di semua hari (lintas tengah malam: >= 1260 atau < 360)
  if (mins >= 21 * 60 || mins < 6 * 60) {
    return "sleep_work_dream";
  }

  // Minggu (0)
  if (day === 0) {
    if (mins < 8 * 60 + 30) return "jog_park";
    if (mins < 16 * 60) return "beach_vacation";
    return "watch_cinema";
  }

  // Sabtu (6)
  if (day === 6) {
    if (mins < 8 * 60 + 30) return "commute_grumpy";
    if (mins < 11 * 60 + 30) return "work_energetic";
    if (mins < 12 * 60) return "work_hungry_food";
    if (mins < 13 * 60) return "eat_greedy_happy";
    if (mins < 14 * 60) return "work_sleepy_home";
    return "play_ball";
  }

  // Senin - Jumat (1..5)
  if (mins < 8 * 60 + 30) return "commute_grumpy";
  if (mins < 11 * 60 + 30) return "work_energetic";
  if (mins < 12 * 60) return "work_hungry_food";
  if (mins < 13 * 60) return "eat_greedy_happy";
  if (mins < 16 * 60) return "work_sleepy_home";
  return "play_ball";
}

function CatBaseHead({ mood = "happy", x = 40, y = 27, scale = 1 }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      {/* Telinga luar & dalam dengan gradasi */}
      <path d="M-9.2 -3.2 L-13.2 -14.8 L-2.2 -7.2 Z" fill="url(#cfFurGrad)" />
      <path d="M9.2 -3.2 L13.2 -14.8 L2.2 -7.2 Z" fill="url(#cfFurGrad)" />
      <path d="M-8.2 -4.6 L-11.2 -12.2 L-3.8 -7.2 Z" fill="#fda4af" opacity="0.78" />
      <path d="M8.2 -4.6 L11.2 -12.2 L3.8 -7.2 Z" fill="#fda4af" opacity="0.78" />

      {/* Kepala dengan shading & highlight atas */}
      <ellipse cx="0" cy="0.2" rx="12.8" ry="10.4" fill="url(#cfFurGrad)" />
      <path d="M-8.5 -5.5 Q0 -10.5 8.5 -5.5" stroke="#fde68a" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" fill="none" />

      {/* Belang tabby halus di dahi */}
      <path d="M-2.2 -9.6 L-1.8 -6.2 M0 -10 L0 -5.8 M2.2 -9.6 L1.8 -6.2" stroke="#7c2d12" strokeWidth="1.25" strokeLinecap="round" opacity="0.6" />

      {/* Moncong & pipi */}
      <ellipse cx="-3.6" cy="3.1" rx="4.5" ry="3.3" fill="url(#cfChestGrad)" opacity="0.92" />
      <ellipse cx="3.6" cy="3.1" rx="4.5" ry="3.3" fill="url(#cfChestGrad)" opacity="0.92" />

      {mood === "sleepy" ? (
        <g stroke="#1e293b" strokeWidth="1.35" strokeLinecap="round" fill="none">
          <path d="M-7.2 -1.2 Q-4.6 1.1 -2.1 -1.2" />
          <path d="M2.1 -1.2 Q4.6 1.1 7.2 -1.2" />
        </g>
      ) : (
        <g className="cf-real-eye">
          <ellipse cx="-4.6" cy="-1.1" rx="2.8" ry="3.2" fill="#fef08a" />
          <ellipse cx="-4.4" cy="-1.1" rx="1.15" ry="2.6" fill="#0f172a" />
          <circle cx="-5.2" cy="-2.2" r="0.8" fill="#ffffff" />

          <ellipse cx="4.6" cy="-1.1" rx="2.8" ry="3.2" fill="#fef08a" />
          <ellipse cx="4.8" cy="-1.1" rx="1.15" ry="2.6" fill="#0f172a" />
          <circle cx="4" cy="-2.2" r="0.8" fill="#ffffff" />
        </g>
      )}

      {/* Hidung & ekspresi mulut */}
      <path d="M-1.7 1.6 L1.7 1.6 L0.2 3.5 Q0 3.7 -0.2 3.5 Z" fill="#fb7185" />
      {mood === "grumpy" && (
        <path d="M-4.3 5.5 Q0 3.6 4.3 5.5" stroke="#7c2d12" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      )}
      {mood === "happy" && (
        <path d="M0 3.5 Q-1.7 5.5 -3.4 4.5 M0 3.5 Q1.7 5.5 3.4 4.5" stroke="#7c2d12" strokeWidth="1.2" strokeLinecap="round" fill="none" />
      )}
      {mood === "eat" && (
        <ellipse cx="0" cy="5.3" rx="2.5" ry="2.1" fill="#881337" />
      )}
      {mood === "sleepy" && (
        <ellipse cx="0" cy="5.2" rx="1.5" ry="1.3" fill="#9f1239" opacity="0.78" />
      )}

      {/* Kumis tipis berlapis */}
      <line x1="-15.2" y1="0.8" x2="-8.6" y2="1.8" stroke="#78350f" strokeWidth="0.85" strokeLinecap="round" opacity="0.7" />
      <line x1="-15.5" y1="3.4" x2="-8.8" y2="3.6" stroke="#78350f" strokeWidth="0.85" strokeLinecap="round" opacity="0.7" />
      <line x1="8.6" y1="1.8" x2="15.2" y2="0.8" stroke="#78350f" strokeWidth="0.85" strokeLinecap="round" opacity="0.7" />
      <line x1="8.8" y1="3.6" x2="15.5" y2="3.4" stroke="#78350f" strokeWidth="0.85" strokeLinecap="round" opacity="0.7" />
    </g>
  );
}

function ScheduledCatWidget() {
  const [sceneKey, setSceneKey] = React.useState(() => resolveCatSceneKey(new Date()));

  React.useEffect(() => {
    const syncScene = () => setSceneKey(resolveCatSceneKey(new Date()));
    syncScene();
    const timer = window.setInterval(syncScene, 30000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="w-full py-1 flex flex-col items-center justify-center overflow-visible">
      <style>{`
        @keyframes cfRealTailSwing {
          0%, 100% { transform: rotate(-6.5deg); }
          50% { transform: rotate(8.5deg); }
        }
        @keyframes cfRealHeadTrack {
          0%, 100% { transform: rotate(0deg) translateY(0px); }
          45% { transform: rotate(4deg) translateY(1px); }
          75% { transform: rotate(-1.8deg) translateY(0.3px); }
        }
        @keyframes cfRealPawTap {
          0%, 100% { transform: rotate(0deg) translate(0px, 0px); }
          45% { transform: rotate(-15deg) translate(2.4px, 1.8px); }
          70% { transform: rotate(2.5deg) translate(-0.4px, 0px); }
        }
        @keyframes cfRealYarnRoll {
          0%, 100% { transform: translate(0px, 0px) rotate(0deg); }
          45% { transform: translate(4px, 1.2px) rotate(95deg); }
          75% { transform: translate(1px, -0.8px) rotate(45deg); }
        }
        @keyframes cfRealBlink {
          0%, 92%, 100% { transform: scaleY(1); }
          96% { transform: scaleY(0.12); }
        }
        @keyframes cfBreathTorso {
          0%, 100% { transform: scale(1, 1); }
          50% { transform: scale(1.025, 0.975); }
        }
        @keyframes cfTypeHands {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-2.2px); }
        }
        @keyframes cfFoodOrbit {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes cfEatChomp {
          0%, 100% { transform: scaleY(1) translateY(0px); }
          50% { transform: scaleY(0.86) translateY(1.2px); }
        }
        @keyframes cfWalkBob {
          0%, 100% { transform: translateY(0px) rotate(-1.2deg); }
          50% { transform: translateY(-1.8px) rotate(1.2deg); }
        }
        @keyframes cfDreamFloat {
          0%, 100% { transform: translateY(0px); opacity: 0.96; }
          50% { transform: translateY(-2.8px); opacity: 0.72; }
        }
        @keyframes cfWaveSlide {
          0%, 100% { transform: translateX(0px); }
          50% { transform: translateX(2.6px); }
        }
        .cf-real-tail { transform-origin: 24px 51px; animation: cfRealTailSwing 2.5s ease-in-out infinite; }
        .cf-real-head { transform-origin: 40px 27px; animation: cfRealHeadTrack 2.3s ease-in-out infinite; }
        .cf-real-paw { transform-origin: 48px 39px; animation: cfRealPawTap 2.2s ease-in-out infinite; }
        .cf-real-yarn { transform-origin: 72px 51.5px; animation: cfRealYarnRoll 2.2s ease-in-out infinite; }
        .cf-real-eye { transform-box: fill-box; transform-origin: center; animation: cfRealBlink 4.2s ease-in-out infinite; }
        .cf-breath-torso { transform-box: fill-box; transform-origin: center; animation: cfBreathTorso 3.2s ease-in-out infinite; }
        .cf-type-hands { animation: cfTypeHands 0.45s ease-in-out infinite; }
        .cf-food-orbit { transform-origin: 40px 11px; animation: cfFoodOrbit 3.6s linear infinite; }
        .cf-eat-chomp { transform-origin: 42px 35px; animation: cfEatChomp 0.55s ease-in-out infinite; }
        .cf-walk-bob { animation: cfWalkBob 0.75s ease-in-out infinite; }
        .cf-dream-float { animation: cfDreamFloat 2.5s ease-in-out infinite; }
        .cf-wave-slide { animation: cfWaveSlide 2.6s ease-in-out infinite; }
      `}</style>

      {(() => {
        const gifMap = {
          play_ball: { src: "/cat-scenes/play_ball.webp", alt: "Play ball cat" },
          work_energetic: { src: "/cat-scenes/work_energetic.webp", alt: "Work energetic cat" },
          work_happy_extra: { src: "/cat-scenes/work_happy_extra.webp", alt: "Work happy extra cat" },
          work_hungry_food: { src: "/cat-scenes/work_hungry_food.webp", alt: "Work hungry food cat" },
          work_sleepy_home: { src: "/cat-scenes/work_sleepy_home.webp", alt: "Work sleepy home cat" },
          eat_greedy_happy: { src: "/cat-scenes/eat_greedy_happy.webp", alt: "Eat greedy happy cat" },
          sleep_work_dream: { src: "/cat-scenes/sleep_work_dream.webp", alt: "Sleep work dream cat" },
          commute_grumpy: { src: "/cat-scenes/commute_grumpy.webp", alt: "Commute grumpy cat" },
          beach_vacation: { src: "/cat-scenes/beach_vacation.webp", alt: "Beach vacation cat" },
          watch_cinema: { src: "/cat-scenes/watch_cinema.webp", alt: "Watch cinema cat" },
          jog_park: { src: "/cat-scenes/jog_park.webp", alt: "Jog park cat" },
        };
        const asset = gifMap[sceneKey] || gifMap.work_energetic;
        return (
          <div className="cf-cat-card w-full h-48 sm:h-56 flex items-center justify-center bg-transparent border-0 shadow-none">
            <img
              src={asset.src}
              alt={asset.alt}
              className="w-full h-full object-contain block"
            />
          </div>
        );
      })()}
    </div>
  );
}