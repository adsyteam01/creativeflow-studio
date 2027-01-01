const FOLDER_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

function extractFolderId(input) {
  const s = String(input || "").trim();
  if (!s) return "";
  if (FOLDER_ID_RE.test(s)) return s;
  const m = s.match(/\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/i);
  if (m && FOLDER_ID_RE.test(m[1])) return m[1];
  return "";
}

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .trim();
}

function buildDirectDownloadUrl(fileId) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
}

function parseEmbeddedFolderHtml(html, parentPath = "") {
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const folderName = decodeHtmlEntities(titleMatch ? titleMatch[1] : "");

  const files = [];
  const subfolders = [];
  const seen = new Set();

  const entryRegex = /<div class="flip-entry"[^>]*id="entry-([^"]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([\s\S]*?)<\/div>(?:[\s\S]*?<div class="flip-entry-last-modified">\s*<div>([\s\S]*?)<\/div>)?/gi;
  let match;
  while ((match = entryRegex.exec(html)) !== null) {
    const id = decodeHtmlEntities(match[1]);
    const href = decodeHtmlEntities(match[2]);
    const name = decodeHtmlEntities(match[3]);
    const modified = decodeHtmlEntities(match[4] || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const isFolder = /\/drive\/(?:u\/\d+\/)?folders\//i.test(href);
    const displayName = parentPath ? `${parentPath}/${name}` : name;

    if (isFolder) {
      subfolders.push({ id, name: displayName, rawName: name, modified });
    } else {
      files.push({
        id,
        name: name || `raw-${id}`,
        path: displayName || name || `raw-${id}`,
        modified,
        downloadUrl: buildDirectDownloadUrl(id),
        viewUrl: `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`,
      });
    }
  }

  return { folderName, files, subfolders };
}

async function fetchFolderHtml(folderId) {
  const endpoint = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`;
  const resp = await fetch(endpoint, {
    method: "GET",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
    },
  });
  if (!resp.ok) {
    throw new Error(`Google Drive mengembalikan HTTP ${resp.status}`);
  }
  return await resp.text();
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const rawInput =
    req.method === "POST"
      ? req.body?.id || req.body?.url || ""
      : req.query?.id || req.query?.url || "";
  const folderId = extractFolderId(rawInput);
  if (!folderId) {
    return res.status(400).json({ ok: false, error: "Link atau ID folder Google Drive tidak valid." });
  }

  try {
    const rootHtml = await fetchFolderHtml(folderId);
    const { folderName, files: rootFiles, subfolders } = parseEmbeddedFolderHtml(rootHtml);
    const allFiles = [...rootFiles];

    const MAX_SUBFOLDERS = 8;
    const MAX_TOTAL_FILES = 60;
    for (const sub of subfolders.slice(0, MAX_SUBFOLDERS)) {
      if (allFiles.length >= MAX_TOTAL_FILES) break;
      try {
        const subHtml = await fetchFolderHtml(sub.id);
        const parsedSub = parseEmbeddedFolderHtml(subHtml, sub.rawName);
        for (const f of parsedSub.files) {
          if (allFiles.length >= MAX_TOTAL_FILES) break;
          allFiles.push(f);
        }
      } catch {
        // Ignore individual inaccessible subfolder errors
      }
    }

    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");
    return res.status(200).json({
      ok: true,
      folderId,
      folderName: folderName || "RAW Footage",
      totalFiles: allFiles.length,
      files: allFiles,
      hasSubfolders: subfolders.length > 0,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err?.message || "Gagal membaca isi folder Google Drive. Pastikan akses folder disetel 'Siapa saja yang memiliki link'.",
    });
  }
}
