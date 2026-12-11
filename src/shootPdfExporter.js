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

function buildPdfBytes(pagesContent) {
  const objects = [];
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
  const pageObjStart = 5;
  const pageCount = pagesContent.length;
  const pageIds = [];
  for (let i = 0; i < pageCount; i += 1) {
    pageIds.push(pageObjStart + i * 2);
  }

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>\nendobj\n`
  );
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n"
  );
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n"
  );

  for (let i = 0; i < pageCount; i += 1) {
    const pageId = pageObjStart + i * 2;
    const contentId = pageId + 1;
    const stream = pagesContent[i];
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export function downloadShootScriptsPdf({ dateLabel = "", shoots = [] }) {
  const list = Array.isArray(shoots) ? shoots : [];
  if (list.length === 0) return;

  // Group shoots by normalized location
  const groupsMap = new Map();
  for (const item of list) {
    const rawLoc = String(item?.location || "").trim();
    const locLabel = rawLoc || "Lokasi Belum Diisi";
    const key = locLabel.toLowerCase();
    if (!groupsMap.has(key)) {
      groupsMap.set(key, { label: locLabel, items: [] });
    }
    groupsMap.get(key).items.push(item);
  }
  const locationGroups = Array.from(groupsMap.values());

  const pages = [];
  let cmds = [];
  let y = 795;
  const leftX = 44;
  const rightX = 551;

  const pushPage = () => {
    pages.push(cmds.join("\n"));
    cmds = [];
    y = 795;
  };

  const ensureSpace = (neededHeight) => {
    if (y - neededHeight < 52) {
      pushPage();
    }
  };

  const drawTextLine = (text, { font = "F1", size = 10, x = leftX, lineHeight = 14, color = "0.1 0.12 0.16" } = {}) => {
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
      `${gIdx + 1}. LOKASI: ${group.label.toUpperCase()} (${group.items.length} Konsep)`,
      { font: "F2", size: 12, lineHeight: 18, color: "0.06 0.35 0.28" }
    );
    drawDivider("0.75 0.88 0.84");

    group.items.forEach((item, idx) => {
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

  if (cmds.length > 0) {
    pages.push(cmds.join("\n"));
  }

  const pdfBytes = buildPdfBytes(pages);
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
