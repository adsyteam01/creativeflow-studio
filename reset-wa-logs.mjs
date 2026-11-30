import fs from "node:fs";
import path from "node:path";
import { initializeApp } from "firebase/app";
import {
  getFirestore,
  collection,
  getDocs,
  writeBatch,
} from "firebase/firestore";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

const env = {
  ...loadEnvFile(path.resolve(".env")),
  ...loadEnvFile(path.resolve(".env.local")),
  ...process.env,
};

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  console.error(
    "Konfigurasi Firebase tidak lengkap. Pastikan VITE_FIREBASE_API_KEY dan VITE_FIREBASE_PROJECT_ID ada di .env / .env.local."
  );
  process.exit(1);
}

const hasConfirm = process.argv.includes("--confirm");
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

if (env.CF_RESET_EMAIL && env.CF_RESET_PASSWORD) {
  await signInWithEmailAndPassword(auth, env.CF_RESET_EMAIL, env.CF_RESET_PASSWORD);
  console.log(`Login berhasil sebagai: ${env.CF_RESET_EMAIL}`);
}

const snapshot = await getDocs(collection(db, "waLogs"));
const totalDocs = snapshot.size;

console.log(`Ditemukan ${totalDocs} dokumen di koleksi "waLogs" (project: ${firebaseConfig.projectId}).`);

if (!hasConfirm) {
  console.log("Mode simulasi (dry-run). Tidak ada data yang dihapus.");
  console.log("Jalankan ulang dengan --confirm untuk menghapus semuanya:");
  console.log("  node reset-wa-logs.mjs --confirm");
  process.exit(0);
}

if (totalDocs === 0) {
  console.log('Koleksi "waLogs" sudah kosong.');
  process.exit(0);
}

const BATCH_SIZE = 400;
const docs = snapshot.docs;
let deletedCount = 0;

for (let i = 0; i < docs.length; i += BATCH_SIZE) {
  const chunk = docs.slice(i, i + BATCH_SIZE);
  const batch = writeBatch(db);
  for (const docSnap of chunk) {
    batch.delete(docSnap.ref);
  }
  await batch.commit();
  deletedCount += chunk.length;
  console.log(`Terhapus ${deletedCount}/${totalDocs} dokumen...`);
}

console.log(`Selesai! Seluruh ${deletedCount} dokumen di "waLogs" telah dihapus.`);
process.exit(0);
