import fs from "fs";

let code = fs.readFileSync("src/App.jsx", "utf8");

const target = `          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Produktivitas Tim
                  </h2>`;

const replacement = `          <>
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Produktivitas Tim
                  </h2>`;

if (!code.includes(target)) {
  console.error("Blok target tidak ditemukan.");
  process.exit(1);
}

code = code.replace(target, replacement);

const closingTarget = `            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5 min-w-0">
                <h2 className="text-base font-bold text-slate-900 truncate">
                  {showContentHistory ? "Riwayat Konten" : "Daftar Order Video"}
                </h2>
                <span className="text-xs font-medium text-slate-500 shrink-0">
                  {(displayedBrandOrders?.length ?? 0)} order
                </span>
              </div>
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

            {(displayedBrandOrders?.length ?? 0) === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-700">Belum ada order video yang tampil</p>
                <p className="text-xs text-slate-500">
                  {showContentHistory
                    ? "Belum ada konten yang sudah selesai atau diposting."
                    : "Klik tombol \\"Order Baru\\" untuk membuat order konten video."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {(displayedBrandOrders || []).map((ord) => {
                  const stCfg = STATUS_CONFIG[ord.status] || {
                    label: ord.status || "Antrean",
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                    dotClass: "bg-slate-400",
                  };
                  return (
                    <div
                      key={ord.docId || ord.id}
                      onClick={() => setSelectedOrderId(ord.docId || ord.id)}
                      className="bg-white rounded-2xl border border-slate-200/90 hover:border-sky-300 p-4 shadow-sm hover:shadow transition cursor-pointer space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-sky-700 truncate">
                            {ord.brand || ord.accountName || "Akun TikTok"}
                          </div>
                          <h3 className="font-bold text-sm text-slate-900 truncate mt-0.5">
                            {ord.title}
                          </h3>
                        </div>
                        <span className={"inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 " + stCfg.badgeClass}>
                          <span className={"w-1.5 h-1.5 rounded-full " + stCfg.dotClass} />
                          {stCfg.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {ord.brief || "Tanpa catatan brief."}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                        <span>{ord.contentType || ord.type || "Konten"}</span>
                        <span className="font-semibold text-sky-700">Detail →</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>);`;

const closingReplacement = `            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5 min-w-0">
                <h2 className="text-base font-bold text-slate-900 truncate">
                  {showContentHistory ? "Riwayat Konten" : "Daftar Order Video"}
                </h2>
                <span className="text-xs font-medium text-slate-500 shrink-0">
                  {(displayedBrandOrders?.length ?? 0)} order
                </span>
              </div>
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

            {(displayedBrandOrders?.length ?? 0) === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-700">Belum ada order video yang tampil</p>
                <p className="text-xs text-slate-500">
                  {showContentHistory
                    ? "Belum ada konten yang sudah selesai atau diposting."
                    : "Klik tombol \\"Order Baru\\" untuk membuat order konten video."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {(displayedBrandOrders || []).map((ord) => {
                  const stCfg = STATUS_CONFIG[ord.status] || {
                    label: ord.status || "Antrean",
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                    dotClass: "bg-slate-400",
                  };
                  return (
                    <div
                      key={ord.docId || ord.id}
                      onClick={() => setSelectedOrderId(ord.docId || ord.id)}
                      className="bg-white rounded-2xl border border-slate-200/90 hover:border-sky-300 p-4 shadow-sm hover:shadow transition cursor-pointer space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-sky-700 truncate">
                            {ord.brand || ord.accountName || "Akun TikTok"}
                          </div>
                          <h3 className="font-bold text-sm text-slate-900 truncate mt-0.5">
                            {ord.title}
                          </h3>
                        </div>
                        <span className={"inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 " + stCfg.badgeClass}>
                          <span className={"w-1.5 h-1.5 rounded-full " + stCfg.dotClass} />
                          {stCfg.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {ord.brief || "Tanpa catatan brief."}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                        <span>{ord.contentType || ord.type || "Konten"}</span>
                        <span className="font-semibold text-sky-700">Detail →</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          </>);`;

if (code.includes(closingTarget)) {
  code = code.replace(closingTarget, closingReplacement);
} else {
  // Fallback penutupan tepat setelah </section> daftar order video di dalam IIFE tersebut
  const marker = `<span className="font-semibold text-sky-700">Detail →</span>`;
  const markerIdx = code.indexOf(marker);
  if (markerIdx === -1) {
    console.error("Marker penutup section tidak ditemukan.");
    process.exit(1);
  }
  const afterMarker = code.slice(markerIdx);
  const firstClose = afterMarker.indexOf("</section>");
  const secondClose = afterMarker.indexOf("</section>", firstClose + 1);
  if (firstClose === -1 || secondClose === -1) {
    console.error("Penutup </section> tidak ditemukan.");
    process.exit(1);
  }
  const absSecondClose = markerIdx + secondClose + "</section>".length;
  code = code.slice(0, absSecondClose) + "\n          </>" + code.slice(absSecondClose);
}

fs.writeFileSync("src/App.jsx", code, "utf8");
console.log("Fragment JSX berhasil dipasang.");
