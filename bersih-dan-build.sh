#!/usr/bin/env bash
set -e

node -e '
const fs = require("fs");
let src = fs.readFileSync("src/App.jsx", "utf8");
const lines = src.split("\n");

// Hapus baris "  };" yatim yang persis berada di baris 1065 (index 1064) atau dekat sana jika di luar blok yang pas
for (let i = Math.max(0, 1060); i < Math.min(lines.length, 1072); i++) {
  if (/^\s*\};\s*$/.test(lines[i])) {
    const prev = lines.slice(Math.max(0, i - 15), i).join("\n");
    if (!prev.includes("const ") && !prev.includes("function ") && !prev.includes("=>")) {
      console.log("Removing orphan closing at line:", i + 1);
      lines.splice(i, 1);
      break;
    }
  }
}

fs.writeFileSync("src/App.jsx", lines.join("\n"), "utf8");
'

npx oxlint src api
npm run build
echo "Selesai! Bersih, lint lolos, dan build sukses."
