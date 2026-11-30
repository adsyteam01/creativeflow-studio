import fs from "fs";

const lines = fs.readFileSync("src/App.jsx", "utf8").split("\n");

// 1. Add helper parseNumberedTitles right before handleCreateOrder
const createOrderFnIdx = lines.findIndex((l) => l.includes("const handleCreateOrder = async (e) => {"));
if (createOrderFnIdx === -1) {
  throw new Error("handleCreateOrder not found");
}

const parserHelperLines = `  const parseNumberedTitles = (rawText) => {
    const text = String(rawText || "").trim();
    if (!text) return [];
    const normalized = text.replace(/\\r\\n/g, "\\n");
    const matches = [...normalized.matchAll(/(?:^|[\\n,\\s]+)(\\d+)[.)]\\s+([\\s\\S]*?)(?=(?:[\\n,\\s]+\\d+[.)]\\s+)|$)/g)];
    if (matches.length >= 2) {
      return matches
        .map((m) => String(m[2] || "").replace(/[\\s,;]+$/g, "").trim())
        .filter(Boolean);
    }
    const lineItems = normalized
      .split("\\n")
      .map((line) => line.replace(/^\\s*\\d+[.)]\\s*/, "").trim())
      .filter(Boolean);
    if (lineItems.length >= 2) {
      return lineItems;
    }
    return [text.replace(/^\\d+[.)]\\s*/, "").trim()].filter(Boolean);
  };
`.split("\n");

lines.splice(createOrderFnIdx, 0, ...parserHelperLines);

// 2. Compute parsedTitles right after rawTitle inside handleCreateOrder
const rawTitleIdx = lines.findIndex(
  (l, i) => i >= createOrderFnIdx && l.includes("const rawTitle = String(typeof newTitle")
);
if (rawTitleIdx !== -1) {
  lines.splice(
    rawTitleIdx + 1,
    0,
    "    const parsedTitles = parseNumberedTitles(rawTitle);"
  );
}

// 3. Update title assignment inside batch loop
const newTitleAssignStart = lines.findIndex(
  (l, i) => i > createOrderFnIdx && l.includes("const itemTitle =")
);
const newItemOrderIdx = lines.findIndex(
  (l, i) => i > newTitleAssignStart && l.includes("const itemOrder = {")
);
if (newTitleAssignStart === -1 || newItemOrderIdx === -1) {
  throw new Error("Could not locate itemTitle / itemOrder inside handleCreateOrder");
}

const newItemTitleBlock = `          const hasNumberedList = parsedTitles.length > 1;
          const numberedTitleForItem = hasNumberedList
            ? parsedTitles[idx] || parsedTitles[parsedTitles.length - 1] || cleanTitle
            : "";
          const itemTitle = hasNumberedList
            ? numberedTitleForItem
            : totalBatch > 1
            ? \`[\${itemNumber}/\${totalBatch}] \${cleanTitle}\`
            : cleanTitle;
`.split("\n");

lines.splice(newTitleAssignStart, newItemOrderIdx - newTitleAssignStart, ...newItemTitleBlock);

// 4. Make same-category account chips span full row (sm:col-span-3) and flow horizontally with clean proportional buttons
const chipRowStart = lines.findIndex(
  (l, i) => i > 4800 && l.includes('<div className="mt-2 space-y-1.5">')
);
const chipRowEnd = lines.findIndex(
  (l, i) => i > chipRowStart && l.trim() === "</div>" && lines[i + 1]?.trim() === "})"
);
if (chipRowStart === -1 || chipRowEnd === -1) {
  throw new Error("Could not locate account chip container");
}

const newChipBlock = `                      <div className="mt-2.5 sm:col-span-3 w-full space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span className="whitespace-nowrap">
                            Jenis konten: <strong className="text-slate-800">{activeContentType || "-"}</strong>{" "}
                            <span className="text-slate-500">({currentSelected.length} akun dipilih)</span>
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
                              className="text-sky-700 font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0"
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
                                  className={\`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer whitespace-nowrap shrink-0 \${
                                    isChecked
                                      ? "bg-sky-600 text-white border-sky-600 shadow-xs"
                                      : "bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:bg-sky-50"
                                  }\`}
                                >
                                  <span>{isChecked ? "✓" : "+"}</span>
                                  <span>{accName}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>`;

lines.splice(chipRowStart, chipRowEnd - chipRowStart + 1, newChipBlock);

fs.writeFileSync("src/App.jsx", lines.join("\n"), "utf8");
console.log("Updated numbered title parsing & horizontal proportional account pills");
