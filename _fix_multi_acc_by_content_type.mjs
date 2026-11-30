import fs from "fs";

let code = fs.readFileSync("src/App.jsx", "utf8");

// 1. Update handleCreateOrder validation & loop to group/match by contentType
const oldCreateLogicRegex = /const rawSelected = Array\.isArray\(selectedOrderAccounts\)[\s\S]*?const anchorBrand = targetAccounts\.length > 0 \? getAccountBrand\(targetAccounts\[0\]\) : "";[\s\S]*?if \(hasMismatch\) \{[\s\S]*?alert\("Pilih akun TikTok yang memiliki kategori\/brand sama\."\);[\s\S]*?releaseOrderLock\(\);[\s\S]*?return;[\s\S]*?\}[\s\S]*?\}[\s\S]*?const rawTitle = String\(typeof newTitle !== "undefined" \? newTitle : ""\)\.trim\(\);[\s\S]*?const cleanType = String\([\s\S]*?\)\.trim\(\);[\s\S]*?if \(targetAccounts\.length === 0 \|\| !rawTitle\) \{[\s\S]*?alert\("Pilih minimal 1 akun TikTok terdaftar dan isi judul order terlebih dahulu\."\);[\s\S]*?releaseOrderLock\(\);[\s\S]*?return;[\s\S]*?\}[\s\S]*?const rawCount = Number\(typeof batchCount !== "undefined" \? batchCount : 1\);[\s\S]*?const totalBatch = Number\.isFinite\(rawCount\)[\s\S]*?: 1;[\s\S]*?const batchGroupId = totalBatch > 1 \|\| targetAccounts\.length > 1 \? "BATCH-" \+ Date\.now\(\) : "";[\s\S]*?const createdOrders = \[\];[\s\S]*?try \{[\s\S]*?for \(let accIdx = 0; accIdx < targetAccounts\.length; accIdx \+= 1\) \{[\s\S]*?const accName = targetAccounts\[accIdx\];[\s\S]*?const accBrand = getAccountBrand\(accName\) \|\| fallbackSingle \|\| accName;[\s\S]*?const cleanTitle = rawTitle \|\| \(accBrand \? accBrand \+ " - " \+ cleanType : ""\);[\s\S]*?const perAccountBatchId = totalBatch > 1 \? `BATCH-\$\{Date\.now\(\)\}-\$\{accIdx \+ 1\}` : "";[\s\S]*?const baseOrderId = `ORD-\$\{Date\.now\(\)\}-\$\{accIdx \+ 1\}`;[\s\S]*?for \(let idx = 0; idx < totalBatch; idx \+= 1\) \{[\s\S]*?const itemNumber = idx \+ 1;[\s\S]*?const itemTitle =[\s\S]*?totalBatch > 1 \? `\[\$\{itemNumber\}/\$\{totalBatch\}\] \$\{cleanTitle\}` : cleanTitle;[\s\S]*?const itemOrder = \{[\s\S]*?brand: accName,[\s\S]*?brandCategory: accBrand,[\s\S]*?accountName: accName,[\s\S]*?contentType: cleanType,[\s\S]*?type: cleanType,[\s\S]*?\};[\s\S]*?if \(typeof db !== "undefined" && typeof addDoc === "function" && typeof collection === "function"\) \{[\s\S]*?const docRef = await addDoc\(collection\(db, "orders"\), itemOrder\);[\s\S]*?itemOrder\.docId = docRef\.id;[\s\S]*?if \(import\.meta\.env.DEV\) console\.info\("\[CF_ORDER_SAVED\] tersimpan ke Firestore orders:", docRef\.id, itemOrder\.id\);[\s\S]*?\}[\s\S]*?createdOrders\.push\(itemOrder\);[\s\S]*?\}[\s\S]*?\}[\s\S]*?\} catch/;

const newCreateLogic = `const rawSelected = Array.isArray(selectedOrderAccounts)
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
        const perAccountBatchId = totalBatch > 1 ? \`BATCH-\${Date.now()}-\${accIdx + 1}\` : "";
        const baseOrderId = \`ORD-\${Date.now()}-\${accIdx + 1}\`;

        for (let idx = 0; idx < totalBatch; idx += 1) {
          const itemNumber = idx + 1;
          const itemTitle =
            totalBatch > 1 ? \`[\${itemNumber}/\${totalBatch}] \${cleanTitle}\` : cleanTitle;

          const itemOrder = {
            id: totalBatch > 1 ? \`\${baseOrderId}-\${itemNumber}\` : baseOrderId,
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
            brief: String(typeof newBrief !== "undefined" ? newBrief : "").trim(),
            rawFootageUrl: String(typeof newRawFootageUrl !== "undefined" ? newRawFootageUrl : "").trim(),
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

          if (typeof db !== "undefined" && typeof addDoc === "function" && typeof collection === "function") {
            const docRef = await addDoc(collection(db, "orders"), itemOrder);
            itemOrder.docId = docRef.id;
            if (import.meta.env.DEV) console.info("[CF_ORDER_SAVED] tersimpan ke Firestore orders:", docRef.id, itemOrder.id);
          }
          createdOrders.push(itemOrder);
        }
      }
    } catch`;

if (!oldCreateLogicRegex.test(code)) {
  throw new Error("Blok handleCreateOrder lama tidak cocok");
}
code = code.replace(oldCreateLogicRegex, newCreateLogic);

// 2. Replace helper UI below account field so it filters same contentType accounts
const helperUiRegex = /\{(() => \{[\s\S]*?const activeCategory = String\(primaryObj\?\.brandName \|\| ""\)\.trim\(\);[\s\S]*?const sameCategoryAccounts = activeCategory[\s\S]*?\}\)\(\)\}/;

const newHelperUi = `{(() => {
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
                      newContentType || primaryTypes[0] || ""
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
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            Jenis konten:{" "}
                            <strong className="text-slate-700">
                              {activeContentType || "-"}
                            </strong>{" "}
                            ({currentSelected.length} akun dipilih)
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
                              className="text-sky-700 font-semibold hover:underline cursor-pointer"
                            >
                              Pilih semua ({sameCategoryAccounts.length})
                            </button>
                          )}
                        </div>
                        {sameCategoryAccounts.length > 1 && (
                          <div className="flex flex-wrap gap-1.5">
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
                                  className={\`px-2 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer \${
                                    isChecked
                                      ? "bg-sky-600 text-white border-sky-600"
                                      : "bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:bg-sky-50"
                                  }\`}
                                >
                                  {isChecked ? "✓ " : "+ "}
                                  {accName}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}`;

if (!helperUiRegex.test(code)) {
  throw new Error("Blok UI helper akun di src/App.jsx tidak cocok");
}
code = code.replace(helperUiRegex, newHelperUi);

fs.writeFileSync("src/App.jsx", code, "utf8");
console.log("Successfully updated multi-account order by contentType");
