import { WORKFLOW_ROLES, ORDER_STATUSES } from "./workflowRules.js";

export const DEV_PREVIEW_ROLES = [
  { role: WORKFLOW_ROLES.BRAND_MANAGER, label: "Brand Manager", shortLabel: "BM" },
  { role: WORKFLOW_ROLES.PRODUCTION, label: "Team Produksi", shortLabel: "Produksi" },
  { role: WORKFLOW_ROLES.EDITOR, label: "Editor", shortLabel: "Editor" },
  { role: WORKFLOW_ROLES.PUBLISHER, label: "Publisher", shortLabel: "Publisher" },
];

export const DEV_PREVIEW_TEAM_USERS = [
  {
    id: "dev-bm-1",
    uid: "dev-bm-1",
    name: "Raka Pratama (Preview)",
    email: "bm@preview.local",
    role: WORKFLOW_ROLES.BRAND_MANAGER,
    whatsapp: "6281200000001",
  },
  {
    id: "dev-prod-1",
    uid: "dev-prod-1",
    name: "Sinta Maharani (Preview)",
    email: "produksi@preview.local",
    role: WORKFLOW_ROLES.PRODUCTION,
    whatsapp: "6281200000002",
  },
  {
    id: "dev-ed-1",
    uid: "dev-ed-1",
    name: "Dimas Wijaya (Preview)",
    email: "editor@preview.local",
    role: WORKFLOW_ROLES.EDITOR,
    whatsapp: "6281200000003",
  },
  {
    id: "dev-pub-1",
    uid: "dev-pub-1",
    name: "Nadia Putri (Preview)",
    email: "publisher@preview.local",
    role: WORKFLOW_ROLES.PUBLISHER,
    whatsapp: "6281200000004",
  },
];

export const DEV_PREVIEW_TIKTOK_ACCOUNTS = [
  {
    id: "dev-tt-1",
    docId: "dev-tt-1",
    brandName: "Adsy Skincare",
    accountName: "@adsyskincare.id",
    logoUrl: "/Logo_3.jpeg",
    brandLogo: "/Logo_3.jpeg",
    contentTypes: ["Edukasi", "Testimoni", "Soft Selling"],
  },
  {
    id: "dev-tt-2",
    docId: "dev-tt-2",
    brandName: "Adsy Coffee",
    accountName: "@adsycoffee.official",
    logoUrl: "/Logo_3.jpeg",
    brandLogo: "/Logo_3.jpeg",
    contentTypes: ["Behind The Scene", "Promo", "Storytelling"],
  },
];

function getIsoOffset(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function createDevPreviewOrders() {
  const now = Date.now();
  const todayIso = getIsoOffset(0);
  const tomorrowIso = getIsoOffset(1);
  const yesterdayIso = getIsoOffset(-1);

  return [
    {
      docId: "dev-ord-1",
      id: "ORD-DEV-001",
      title: "Hook 3 Detik Serum Vitamin C",
      brand: "Adsy Skincare",
      tiktokAccountId: "dev-tt-1",
      tiktokAccountName: "@adsyskincare.id",
      platform: "TikTok",
      contentType: "Edukasi",
      status: ORDER_STATUSES.QUEUE,
      editorName: "Dimas Wijaya (Preview)",
      editorEmail: "editor@preview.local",
      editorUid: "dev-ed-1",
      createdByName: "Sinta Maharani (Preview)",
      createdByEmail: "produksi@preview.local",
      createdByUid: "dev-prod-1",
      brief: "Opening hook fokus masalah kulit kusam, lanjut demo tekstur serum.",
      scheduledDate: tomorrowIso,
      scheduledTime: "19:00",
      createdAtMs: now - 3600 * 1000 * 6,
      updatedAtMs: now - 3600 * 1000 * 5,
    },
    {
      docId: "dev-ord-2",
      id: "ORD-DEV-002",
      title: "POV Barista Pagi Hari",
      brand: "Adsy Coffee",
      tiktokAccountId: "dev-tt-2",
      tiktokAccountName: "@adsycoffee.official",
      platform: "Reels",
      contentType: "Behind The Scene",
      status: ORDER_STATUSES.IN_PROGRESS,
      editorName: "Dimas Wijaya (Preview)",
      editorEmail: "editor@preview.local",
      editorUid: "dev-ed-1",
      createdByName: "Sinta Maharani (Preview)",
      createdByEmail: "produksi@preview.local",
      createdByUid: "dev-prod-1",
      brief: "Cut cepat sesuai beat musik, tambahkan subtitle tebal di tengah.",
      scheduledDate: tomorrowIso,
      scheduledTime: "12:00",
      createdAtMs: now - 3600 * 1000 * 12,
      updatedAtMs: now - 3600 * 1000 * 2,
    },
    {
      docId: "dev-ord-3",
      id: "ORD-DEV-003",
      title: "Review Jujur Sunscreen SPF 50",
      brand: "Adsy Skincare",
      tiktokAccountId: "dev-tt-1",
      tiktokAccountName: "@adsyskincare.id",
      platform: "TikTok",
      contentType: "Testimoni",
      status: ORDER_STATUSES.BM_CURATION,
      editorName: "Dimas Wijaya (Preview)",
      editorEmail: "editor@preview.local",
      editorUid: "dev-ed-1",
      createdByName: "Sinta Maharani (Preview)",
      createdByEmail: "produksi@preview.local",
      createdByUid: "dev-prod-1",
      previewUrl: "https://example.com/preview-sunscreen.mp4",
      brief: "Tunjukkan hasil no whitecast di outdoor.",
      scheduledDate: todayIso,
      scheduledTime: "20:00",
      createdAtMs: now - 3600 * 1000 * 18,
      updatedAtMs: now - 3600 * 1000 * 1,
    },
    {
      docId: "dev-ord-4",
      id: "dev-ord-4",
      title: "Promo Bundling Kopi Susu",
      brand: "Adsy Coffee",
      tiktokAccountId: "dev-tt-2",
      tiktokAccountName: "@adsycoffee.official",
      platform: "TikTok",
      contentType: "Promo",
      status: ORDER_STATUSES.REVISION,
      editorName: "Dimas Wijaya (Preview)",
      editorEmail: "editor@preview.local",
      editorUid: "dev-ed-1",
      createdByName: "Sinta Maharani (Preview)",
      createdByEmail: "produksi@preview.local",
      createdByUid: "dev-prod-1",
      revisionNote: "Perbesar teks harga promo di detik 0:08.",
      scheduledDate: tomorrowIso,
      scheduledTime: "17:00",
      createdAtMs: now - 3600 * 1000 * 24,
      updatedAtMs: now - 1800 * 1000,
    },
    {
      docId: "dev-ord-5",
      id: "dev-ord-5",
      title: "Night Routine Glowing 7 Hari",
      brand: "Adsy Skincare",
      tiktokAccountId: "dev-tt-1",
      tiktokAccountName: "@adsyskincare.id",
      platform: "TikTok",
      contentType: "Soft Selling",
      status: ORDER_STATUSES.READY_TO_POST,
      editorName: "Dimas Wijaya (Preview)",
      editorEmail: "editor@preview.local",
      editorUid: "dev-ed-1",
      createdByName: "Sinta Maharani (Preview)",
      createdByEmail: "produksi@preview.local",
      createdByUid: "dev-prod-1",
      scheduledDate: todayIso,
      scheduledTime: "18:30",
      scheduledCaption: "Rutinitas malam simpel biar kulit tetap lembap ✨ #skincare",
      createdAtMs: now - 3600 * 1000 * 30,
      updatedAtMs: now - 900 * 1000,
    },
    {
      docId: "dev-ord-6",
      id: "dev-ord-6",
      title: "Cerita Roast Beans Arabica",
      brand: "Adsy Coffee",
      tiktokAccountId: "dev-tt-2",
      tiktokAccountName: "@adsycoffee.official",
      platform: "Shorts",
      contentType: "Storytelling",
      status: ORDER_STATUSES.POSTED,
      editorName: "Dimas Wijaya (Preview)",
      editorEmail: "editor@preview.local",
      editorUid: "dev-ed-1",
      createdByName: "Sinta Maharani (Preview)",
      createdByEmail: "produksi@preview.local",
      createdByUid: "dev-prod-1",
      postedByName: "Nadia Putri (Preview)",
      postedByEmail: "publisher@preview.local",
      postedByUid: "dev-pub-1",
      scheduledDate: yesterdayIso,
      scheduledTime: "15:00",
      postedAtMs: now - 3600 * 1000 * 20,
      viewsCount: 18400,
      createdAtMs: now - 3600 * 1000 * 48,
      updatedAtMs: now - 3600 * 1000 * 20,
    },
  ];
}

export function getDevPreviewUser(role) {
  const matched = DEV_PREVIEW_TEAM_USERS.find((u) => u.role === role) || DEV_PREVIEW_TEAM_USERS[0];
  return {
    ...matched,
    isDevPreview: true,
  };
}

export function createDevPreviewScripts() {
  const todayIso = getIsoOffset(0);
  const tomorrowIso = getIsoOffset(1);
  const nextWeekIso = getIsoOffset(3);

  return [
    {
      docId: "dev-scr-1",
      id: "SCR-DEV-001",
      title: "IN THIS ECONOMY — Paket Bundling Hemat",
      category: "Edukasi",
      authorName: "April",
      referenceUrl: "https://vt.tiktok.com/ZSexample1",
      shootDate: tomorrowIso,
      talentCount: 1,
      location: "Outdoor",
      storyboardUrl: "",
      selectedBrands: ["Adsy Skincare", "Adsy Coffee"],
      scriptsByBrand: {
        "Adsy Skincare":
          'Hook (Langsung): "Eh eh, tunggu dulu! Jangan di-scroll!"\nBody: "In this economy, perawatan kulit tetap jalan tanpa bikin kantong jebol! Ada paket bundling 2 botol lebih hemat."\nCTA: "Cek keranjang kuning sekarang!"',
        "Adsy Coffee":
          'Hook (Langsung): "Eh eh, tunggu dulu! Jangan di-scroll!"\nBody: "In this economy, ngopi enak tiap hari nggak perlu mahal! Adsy Coffee lagi ada bundling hemat."\nCTA: "Checkout di keranjang kuning!"',
      },
      takeStatusByBrand: { "Adsy Skincare": true, "Adsy Coffee": false },
      rawFootageByBrand: {
        "Adsy Skincare": "https://drive.google.com/drive/folders/raw-in-this-economy-skincare",
        "Adsy Coffee": "",
      },
      rawFootageUrl: "https://drive.google.com/drive/folders/raw-in-this-economy-skincare",
      status: "Siap Shoot",
      createdAtMs: Date.now() - 86400000 * 2,
    },
    {
      docId: "dev-scr-2",
      id: "SCR-DEV-002",
      title: "TEBAK HURUF — Challenge Kantor",
      category: "Testimoni",
      authorName: "April",
      referenceUrl: "https://vt.tiktok.com/ZSexample2",
      shootDate: todayIso,
      talentCount: 2,
      location: "R. Meeting / Kantor",
      storyboardUrl: "",
      selectedBrands: ["Adsy Skincare"],
      scriptsByBrand: {
        "Adsy Skincare":
          'Host A: "Tebak huruf depannya A!"\nHost B: "Adsy Skincare! Lagi ada promo spesial nih!"',
      },
      takeStatusByBrand: { "Adsy Skincare": false },
      rawFootageByBrand: { "Adsy Skincare": "" },
      rawFootageUrl: "",
      status: "Menunggu ACC BM",
      createdAtMs: Date.now() - 86400000,
    },
    {
      docId: "dev-scr-3",
      id: "SCR-DEV-003",
      title: "POV Barista Packing Promo",
      category: "Promo",
      authorName: "Vini",
      referenceUrl: "https://vt.tiktok.com/ZSexample3",
      shootDate: nextWeekIso,
      talentCount: 2,
      location: "Gudang",
      storyboardUrl: "",
      selectedBrands: ["Adsy Coffee"],
      scriptsByBrand: {
        "Adsy Coffee":
          'Pembicara 1: "Gudang full orderan Adsy Coffee!"\nPembicara 2: "Jangan sampai kelewatan promo di keranjang kuning!"',
      },
      takeStatusByBrand: { "Adsy Coffee": true },
      rawFootageByBrand: {
        "Adsy Coffee": "https://drive.google.com/drive/folders/raw-gudang-coffee",
      },
      rawFootageUrl: "https://drive.google.com/drive/folders/raw-gudang-coffee",
      status: "Selesai Take",
      createdAtMs: Date.now() - 86400000 * 4,
    },
  ];
}
