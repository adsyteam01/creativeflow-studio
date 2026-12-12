function sanitizePdfText(raw = "") {
  return String(raw || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "");
}

function escapePdfLiteral(str = "") {
  return String(str)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapLine(text, maxChars) {
  const clean = sanitizePdfText(text);
  if (!clean) return [""];
  const paragraphs = clean.split("\n");
  const result = [];
  for (const para of paragraphs) {
    const trimmedRight = para.replace(/\s+$/, "");
    if (!trimmedRight) {
      result.push("");
      continue;
    }
    const words = trimmedRight.split(/\s+/);
    let current = "";
    for (const word of words) {
      if (!current) {
        if (word.length <= maxChars) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += maxChars) {
            result.push(word.slice(i, i + maxChars));
          }
        }
      } else if (current.length + 1 + word.length <= maxChars) {
        current += " " + word;
      } else {
        result.push(current);
        if (word.length <= maxChars) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += maxChars) {
            const slice = word.slice(i, i + maxChars);
            if (i + maxChars < word.length) result.push(slice);
            else current = slice;
          }
        }
      }
    }
    if (current) result.push(current);
  }
  return result;
}

function asciiToBytes(str) {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    bytes[i] = str.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function concatUint8Arrays(chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function loadImageAsJpegBytes(url) {
  return new Promise((resolve) => {
    const cleanUrl = String(url || "").trim();
    if (!cleanUrl) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!cleanUrl.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      try {
        const maxSide = 720;
        let { width, height } = img;
        if (!width || !height) {
          resolve(null);
          return;
        }
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        const base64 = dataUrl.split(",")[1] || "";
        const binStr = atob(base64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i += 1) {
          bytes[i] = binStr.charCodeAt(i) & 0xff;
        }
        resolve({ bytes, width, height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = cleanUrl;
  });
}

function buildPdfBytes(pagesData, imageObjects) {
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
  // 5..(5 + imageObjects.length - 1): Image XObjects
  // Then for each page: Page obj + Content obj
  const imgStartId = 5;
  const pageObjStart = imgStartId + imageObjects.length;
  const pageCount = pagesData.length;
  const pageIds = [];
  for (let i = 0; i < pageCount; i += 1) {
    pageIds.push(pageObjStart + i * 2);
  }

  const objChunks = [];

  objChunks.push(asciiToBytes("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"));
  objChunks.push(
    asciiToBytes(
      `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>\nendobj\n`
    )
  );
  objChunks.push(
    asciiToBytes(
      "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n"
    )
  );
  objChunks.push(
    asciiToBytes(
      "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n"
    )
  );

  imageObjects.forEach((imgObj, idx) => {
    const objId = imgStartId + idx;
    const header = asciiToBytes(
      `${objId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgObj.width} /Height ${imgObj.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgObj.bytes.length} >>\nstream\n`
    );
    const footer = asciiToBytes("\nendstream\nendobj\n");
    objChunks.push(concatUint8Arrays([header, imgObj.bytes, footer]));
  });

  for (let i = 0; i < pageCount; i += 1) {
    const pageId = pageObjStart + i * 2;
    const contentId = pageId + 1;
    const { stream, usedImages } = pagesData[i];
    const xObjectDict =
      usedImages.length > 0
        ? ` /XObject << ${usedImages.map((u) => `/${u.name} ${u.objId} 0 R`).join(" ")} >>`
        : "";
    objChunks.push(
      asciiToBytes(
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xObjectDict} >> /Contents ${contentId} 0 R >>\nendobj\n`
      )
    );
    objChunks.push(
      asciiToBytes(`${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`)
    );
  }

  const headerBytes = asciiToBytes("%PDF-1.4\n");
  const allParts = [headerBytes];
  const offsets = [0];
  let currentOffset = headerBytes.length;

  for (const chunk of objChunks) {
    offsets.push(currentOffset);
    allParts.push(chunk);
    currentOffset += chunk.length;
  }

  const xrefOffset = currentOffset;
  let xrefStr = `xref\n0 ${objChunks.length + 1}\n`;
  xrefStr += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    xrefStr += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  xrefStr += `trailer\n<< /Size ${objChunks.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  allParts.push(asciiToBytes(xrefStr));

  return concatUint8Arrays(allParts);
}

export async function downloadShootScriptsPdf({ dateLabel = "", shoots = [] }) {
  const list = Array.isArray(shoots) ? shoots : [];
  if (list.length === 0) return;

  // Preload storyboard images in parallel
  const loadedImages = await Promise.all(
    list.map((item) => loadImageAsJpegBytes(item?.storyboardUrl))
  );
  const imageObjects = [];
  const itemImageRefMap = new Map();
  const imgStartId = 5;

  loadedImages.forEach((imgData, idx) => {
    if (!imgData) return;
    const objId = imgStartId + imageObjects.length;
    const name = `Im${imageObjects.length + 1}`;
    imageObjects.push(imgData);
    itemImageRefMap.set(idx, { objId, name, width: imgData.width, height: imgData.height });
  });

  // Group shoots by normalized location (preserving original index for image lookup)
  const groupsMap = new Map();
  list.forEach((item, originalIdx) => {
    const rawLoc = String(item?.location || "").trim();
    const locLabel = rawLoc || "Lokasi Belum Diisi";
    const key = locLabel.toLowerCase();
    if (!groupsMap.has(key)) {
      groupsMap.set(key, { label: locLabel, entries: [] });
    }
    groupsMap.get(key).entries.push({ item, originalIdx });
  });
  const locationGroups = Array.from(groupsMap.values());

  const pagesData = [];
  let cmds = [];
  let usedImages = [];
  let y = 795;
  const leftX = 44;
  const rightX = 551;

  const pushPage = () => {
    pagesData.push({ stream: cmds.join("\n"), usedImages });
    cmds = [];
    usedImages = [];
    y = 795;
  };

  const ensureSpace = (neededHeight) => {
    if (y - neededHeight < 52) {
      pushPage();
    }
  };

  const drawTextLine = (
    text,
    { font = "F1", size = 10, x = leftX, lineHeight = 14, color = "0.1 0.12 0.16" } = {}
  ) => {
    ensureSpace(lineHeight);
    cmds.push(`BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${escapePdfLiteral(text)}) Tj ET`);
    y -= lineHeight;
  };

  const drawDivider = (color = "0.82 0.85 0.9") => {
    ensureSpace(10);
    cmds.push(`${color} RG 0.7 w ${leftX} ${y + 4} m ${rightX} ${y + 4} l S`);
    y -= 8;
  };

  // Document Header
  drawTextLine("JADWAL & NASKAH SHOOT - CREATIVEFLOW STUDIO", {
    font: "F2",
    size: 14,
    lineHeight: 20,
    color: "0.05 0.25 0.55",
  });
  drawTextLine(
    `Tanggal Shoot: ${dateLabel || "-"}   |   Total Konsep: ${list.length}   |   Total Lokasi: ${locationGroups.length}`,
    { font: "F1", size: 10, lineHeight: 16, color: "0.3 0.35 0.42" }
  );
  drawDivider("0.1 0.45 0.85");
  y -= 4;

  locationGroups.forEach((group, gIdx) => {
    ensureSpace(40);
    drawTextLine(
      `${gIdx + 1}. LOKASI: ${group.label.toUpperCase()} (${group.entries.length} Konsep)`,
      { font: "F2", size: 12, lineHeight: 18, color: "0.06 0.35 0.28" }
    );
    drawDivider("0.75 0.88 0.84");

    group.entries.forEach(({ item, originalIdx }, idx) => {
      const brands = Array.isArray(item.selectedBrands) ? item.selectedBrands : [];
      const takeMap = item.takeStatusByBrand || {};

      ensureSpace(48);
      const titleLines = wrapLine(`${idx + 1}) [${item.category || "Konten"}] ${item.title || "Tanpa Judul"}`, 78);
      titleLines.forEach((line) => {
        drawTextLine(line, { font: "F2", size: 11, lineHeight: 15, color: "0.07 0.09 0.13" });
      });

      const metaText = `Penulis: ${item.authorName || "-"}  |  Talent: ${item.talentCount || 1} orang  |  Status: ${item.status || "-"}`;
      wrapLine(metaText, 88).forEach((line) => {
        drawTextLine(line, { font: "F1", size: 9, lineHeight: 13, color: "0.35 0.4 0.48" });
      });

      if (item.referenceUrl) {
        wrapLine(`Referensi: ${item.referenceUrl}`, 88).forEach((line) => {
          drawTextLine(line, { font: "F1", size: 9, lineHeight: 13, color: "0.1 0.38 0.72" });
        });
      }

      const imgRef = itemImageRefMap.get(originalIdx);
      if (imgRef) {
        const maxDrawW = 240;
        const maxDrawH = 150;
        const scale = Math.min(maxDrawW / imgRef.width, maxDrawH / imgRef.height, 1);
        const drawW = Math.round(imgRef.width * scale);
        const drawH = Math.round(imgRef.height * scale);

        ensureSpace(drawH + 22);
        drawTextLine("Storyboard:", {
          font: "F2",
          size: 9,
          x: leftX + 10,
          lineHeight: 13,
          color: "0.25 0.3 0.38",
        });
        const imgY = y - drawH + 4;
        cmds.push(`q ${drawW} 0 0 ${drawH} ${leftX + 10} ${imgY} cm /${imgRef.name} Do Q`);
        if (!usedImages.some((u) => u.name === imgRef.name)) {
          usedImages.push(imgRef);
        }
        y = imgY - 10;
      }

      brands.forEach((brand) => {
        const takenText = takeMap[brand] ? "Sudah Take" : "Belum Take";
        ensureSpace(28);
        drawTextLine(`-- Script ${brand} (${takenText}) --`, {
          font: "F2",
          size: 9.5,
          x: leftX + 10,
          lineHeight: 14,
          color: "0.12 0.2 0.35",
        });

        const rawScript = String(item.scriptsByBrand?.[brand] || "").trim() || "(Belum ada naskah script)";
        wrapLine(rawScript, 84).forEach((line) => {
          drawTextLine(line || " ", {
            font: "F1",
            size: 9.5,
            x: leftX + 14,
            lineHeight: 13,
            color: "0.15 0.18 0.22",
          });
        });
        y -= 4;
      });

      y -= 6;
    });

    y -= 6;
  });

  if (cmds.length > 0 || pagesData.length === 0) {
    pagesData.push({ stream: cmds.join("\n"), usedImages });
  }

  const pdfBytes = buildPdfBytes(pagesData, imageObjects);
  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeDate = String(dateLabel || "jadwal").replace(/[^0-9A-Za-z_-]+/g, "-");
  a.href = url;
  a.download = `Script-Shoot-${safeDate}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
