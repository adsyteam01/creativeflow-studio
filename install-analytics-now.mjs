import fs from "fs";

const filePath = "src/App.jsx";
let code = fs.readFileSync(filePath, "utf8");

// 1. Sisipkan state analisa akun tepat setelah deklarasi tiktokDrawerTab
const stateLine = `const [tiktokDrawerTab, setTiktokDrawerTab] = useState("monitoring"); // "monitoring" | "edit"`;
const stateBlock = `${stateLine}
  const [viewsDraftMap, setViewsDraftMap] = useState({});
  const [savingViewsOrderId, setSavingViewsOrderId] = useState(null);
  const [lastAnalyticsSyncAt, setLastAnalyticsSyncAt] = useState("");`;

if (!code.includes("const [viewsDraftMap, setViewsDraftMap] = useState")) {
  if (!code.includes(stateLine)) {
    throw new Error("Baris state tiktokDrawerTab tidak ditemukan.");
  }
  code = code.replace(stateLine, stateBlock);
}

// 2. Sisipkan tombol tab "Analisa Akun" tepat setelah penutup tombol "Daftar Konten Akun ({linkedOrders.length})"
const markerMonitoringLabel = `Daftar Konten Akun ({linkedOrders.length})`;
const idxLabel = code.indexOf(markerMonitoringLabel);
if (idxLabel === -1) {
  throw new Error("Label tab Daftar Konten Akun tidak ditemukan.");
}
const endMonitoringBtnIdx = code.indexOf("</button>", idxLabel);
if (endMonitoringBtnIdx === -1) {
  throw new Error("Penutup </button> tab Daftar Konten Akun tidak ditemukan.");
}

const analyticsButtonHtml = `</button>
                  <button
                    type="button"
                    onClick={() => {
                      setTiktokDrawerTab("analytics");
                      setLastAnalyticsSyncAt(
                        new Date().toLocaleTimeString("id-ID", {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })
                      );
                    }}
                    className={
                      "px-3.5 py-2 text-xs font-semibold border-b-2 transition cursor-pointer " +
                      (tiktokDrawerTab === "analytics"
                        ? "border-amber-500 text-amber-700"
                        : "border-transparent text-slate-500 hover:text-slate-800")
                    }
                  >
                    Analisa Akun
                  </button>`;

if (!code.includes(">\n                    Analisa Akun\n                  </button>")) {
  code =
    code.slice(0, endMonitoringBtnIdx) +
    analyticsButtonHtml +
    code.slice(endMonitoringBtnIdx + "</button>".length);
}

// 3. Sisipkan blok render tab "analytics" tepat sebelum <form onSubmit={handleSaveTiktokAccountEdit}
const editFormMarker = `<form onSubmit={handleSaveTiktokAccountEdit}`;
const editFormIdx = code.indexOf(editFormMarker);
if (editFormIdx === -1) {
  throw new Error("Marker <form onSubmit={handleSaveTiktokAccountEdit} tidak ditemukan.");
}

const analyticsPanelCode = `tiktokDrawerTab === "analytics" ? (
                  (() => {
                    const getOrderViewsValue = (ord) => {
                      const raw = ord?.views ?? ord?.viewCount ?? ord?.plays ?? 0;
                      const num = Number(raw);
                      return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
                    };

                    const listOrders = Array.isArray(linkedOrders) ? linkedOrders : [];
                    const totalLinkedCount = listOrders.length;
                    const completedCount = listOrders.filter((o) => {
                      const st = String(o?.status || "").toLowerCase();
                      return st.includes("selesai") || st.includes("post");
                    }).length;

                    const totalViews = listOrders.reduce((acc, ord) => acc + getOrderViewsValue(ord), 0);
                    const avgViews = totalLinkedCount > 0 ? Math.round(totalViews / totalLinkedCount) : 0;
                    const sortedByViews = [...listOrders].sort(
                      (a, b) => getOrderViewsValue(b) - getOrderViewsValue(a)
                    );

                    const handleSaveOrderViews = async (ord) => {
                      if (!ord?.id) return;
                      const rawInput =
                        viewsDraftMap[ord.id] !== undefined
                          ? viewsDraftMap[ord.id]
                          : String(getOrderViewsValue(ord));
                      const parsedViews = Math.max(
                        0,
                        Math.floor(Number(String(rawInput).replace(/[^0-9.]/g, "")) || 0)
                      );

                      try {
                        setSavingViewsOrderId(ord.id);
                        await updateDoc(doc(db, "orders", ord.id), {
                          views: parsedViews,
                          viewsUpdatedAt: serverTimestamp(),
                        });
                        setLastAnalyticsSyncAt(
                          new Date().toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })
                        );
                      } catch (err) {
                        console.error("Gagal menyimpan views order:", err);
                      } finally {
                        setSavingViewsOrderId(null);
                      }
                    };

                    return (
                      <div className="space-y-4">
                        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div>
                            <div className="text-xs font-bold text-slate-800">
                              Analisa Performa & Views Akun TikTok
                            </div>
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              Angka dihitung dari konten terhubung di Firestore. Pembaruan views TikTok mengikuti sinkronisasi API/snapshot.
                              {lastAnalyticsSyncAt ? \` • Terakhir dicek: \${lastAnalyticsSyncAt}\` : ""}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setLastAnalyticsSyncAt(
                                new Date().toLocaleTimeString("id-ID", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  second: "2-digit",
                                })
                              )
                            }
                            className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100/70 text-amber-800 border border-amber-300 text-xs font-semibold transition cursor-pointer shrink-0"
                          >
                            Refresh Analisa
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                            <div className="text-[11px] font-semibold text-slate-600 uppercase">
                              Total Views
                            </div>
                            <div className="text-2xl font-bold text-slate-900 mt-0.5">
                              {totalViews.toLocaleString("id-ID")}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Akumulasi views konten terhubung
                            </div>
                          </div>

                          <div className="rounded-xl border border-sky-200 bg-white p-3.5">
                            <div className="text-[11px] font-semibold text-sky-700 uppercase">
                              Rata-rata Views
                            </div>
                            <div className="text-2xl font-bold text-slate-900 mt-0.5">
                              {avgViews.toLocaleString("id-ID")}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Per konten dari {totalLinkedCount} konten
                            </div>
                          </div>

                          <div className="rounded-xl border border-emerald-200 bg-white p-3.5">
                            <div className="text-[11px] font-semibold text-emerald-700 uppercase">
                              Konten Selesai / Terposting
                            </div>
                            <div className="text-2xl font-bold text-slate-900 mt-0.5">
                              {completedCount} / {totalLinkedCount}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Status selesai atau sudah diposting
                            </div>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                            <div className="text-xs font-bold text-slate-800">
                              Rincian Views per Konten ({sortedByViews.length})
                            </div>
                            <span className="text-[11px] text-slate-500">
                              Diurutkan dari views tertinggi
                            </span>
                          </div>

                          {sortedByViews.length === 0 ? (
                            <div className="p-6 text-center text-xs text-slate-500">
                              Belum ada konten yang terhubung dengan akun ini.
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100">
                              {sortedByViews.map((ord) => {
                                const currentViews = getOrderViewsValue(ord);
                                const draftVal =
                                  viewsDraftMap[ord.id] !== undefined
                                    ? viewsDraftMap[ord.id]
                                    : String(currentViews);

                                return (
                                  <div
                                    key={ord.id}
                                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-slate-900 truncate">
                                        {ord.title || ord.judul || ord.contentTitle || ord.id}
                                      </div>
                                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                                        <span>Status: {ord.status || "-"}</span>
                                        <span>•</span>
                                        <span>Views saat ini: {currentViews.toLocaleString("id-ID")}</span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                      <input
                                        type="number"
                                        min="0"
                                        value={draftVal}
                                        onChange={(e) =>
                                          setViewsDraftMap((prev) => ({
                                            ...prev,
                                            [ord.id]: e.target.value,
                                          }))
                                        }
                                        className="w-28 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800"
                                        aria-label="Jumlah views konten"
                                      />
                                      <button
                                        type="button"
                                        disabled={savingViewsOrderId === ord.id}
                                        onClick={() => handleSaveOrderViews(ord)}
                                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                                      >
                                        {savingViewsOrderId === ord.id ? "Menyimpan..." : "Simpan Views"}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  `;

const beforeEditSlice = code.slice(0, editFormIdx);
const lastTernaryColonIdx = beforeEditSlice.lastIndexOf(") : (");
if (lastTernaryColonIdx === -1) {
  throw new Error("Pemisah cabang ) : ( sebelum form edit tidak ditemukan.");
}

if (!code.includes('tiktokDrawerTab === "analytics" ? (')) {
  code =
    code.slice(0, lastTernaryColonIdx) +
    analyticsPanelCode +
    code.slice(lastTernaryColonIdx + ") : (".length);
}

fs.writeFileSync(filePath, code, "utf8");
console.log("Berhasil memasang tab & panel Analisa Akun ke src/App.jsx");
