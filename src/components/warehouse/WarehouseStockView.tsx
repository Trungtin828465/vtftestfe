"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { getCachedStock, listStock, type StockRow } from "@/services/warehouseApi";
import { formatViNumber } from "@/utils/warehouseFormat";
import { exportStockExcel } from "@/services/stockExcelExport";
import PaginationControls from "@/components/common/PaginationControls";
import MobileFilterToggle from "@/components/common/MobileFilterToggle";
import { paginateItems } from "@/utils/pagination";
import ReceiptSlipDrawer from "@/components/warehouse/ReceiptSlipDrawer";
import { groupByProduct, lotInsight, matchesKeyword, todayIso, type LotInsight, type ProductGroup } from "@/utils/stockInsights";
import { formatLotDay, lotDateLines } from "@/utils/lotExpiry";

// Tab "Tồn kho" (thứ 3) của Kho › Yêu cầu nhập xuất — CHỈ XEM (người dùng chốt 21/11/2026: không sửa gì ở tab này, không gợi ý hàng cần ưu tiên bán).
// Nút "Xem theo" — hai cách cùng một kiểu bảng (người dùng chốt: Kho làm giống Sản phẩm):
// - Sản phẩm (mặc định): mỗi dòng một sản phẩm — hàng trong kho (từng kho), tồn kho (đã trừ YCX), chờ xuất (mã YCX bấm mở). Bấm dòng mở lô.
// - Kho: mỗi dòng một kho — số mặt hàng, tồn kho (đã trừ YCX), chờ xuất. Bấm dòng mở bảng sản phẩm của kho (cùng kiểu bảng Sản phẩm, bấm
//   tiếp mở lô).
// HSD / NSX ở danh sách lô (người dùng chốt 10/12/2026 — kho báo, lấy từ kiểm kê `han_dung`; app không nhập ngày): mỗi HSD một dòng "số thùng : NSX · HSD"
// (LotDates). Mọi số thùng kèm số kg cùng một dòng (QtyCell). Lọc: tìm kiếm ·
// kho (kho có hàng) · hàng hoá (mã công ty — tên tiếng Việt). Excel: services/stockExcelExport.ts.

type T = (key: string, params?: Record<string, string | number>) => string;
type ViewMode = "product" | "warehouse";
type ViewState = { mode: ViewMode; warehouse: string; product: string; keyword: string };
type Qty = { cartons: number; kg: number };
type WarehouseRow = { id: string; name: string; lots: LotInsight[]; products: ProductGroup[]; stock: Qty; held: Qty };
type OpenSlip = (code: string) => void;

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-[15px] text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const num = (value: number, digits = 0) => formatViNumber(Number(value || 0), digits);
const VIEW_STORAGE_KEY = "warehouse-stock-view";
const DEFAULT_VIEW: ViewState = { mode: "product", warehouse: "", product: "", keyword: "" };
const productKey = (row: StockRow) => row.vtf_itemcode || row.sku;
const byCode = (a: ProductGroup, b: ProductGroup) => a.code.localeCompare(b.code, "vi") || a.specs.join().localeCompare(b.specs.join(), "vi");
/** Tồn kho đã trừ YCX của lô = tồn − hàng trên yêu cầu xuất chưa xác nhận (người dùng chốt 21/11/2026: một cột tồn; tính cả lô hết hạn). */
const lotStock = (lot: LotInsight): Qty => ({ cartons: Math.max(0, lot.row.so_thung_kha_dung), kg: Math.max(0, lot.row.so_kg_kha_dung) });
/** Chờ xuất của lô = tồn − khả dụng (hàng trên yêu cầu xuất chưa xác nhận). */
const lotHeld = (lot: LotInsight): Qty => ({ cartons: lot.held, kg: Math.max(0, lot.row.so_kg - lot.row.so_kg_kha_dung) });
const sum = (lots: LotInsight[], pick: (lot: LotInsight) => Qty): Qty => lots.reduce((acc, lot) => {
  const value = pick(lot);
  return { cartons: acc.cartons + value.cartons, kg: acc.kg + value.kg };
}, { cartons: 0, kg: 0 });

function readView(): ViewState {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(VIEW_STORAGE_KEY) || "null");
    if (!saved || typeof saved !== "object") return DEFAULT_VIEW;
    return {
      mode: saved.mode === "warehouse" ? "warehouse" : "product",
      warehouse: typeof saved.warehouse === "string" ? saved.warehouse : "",
      product: typeof saved.product === "string" ? saved.product : "",
      keyword: typeof saved.keyword === "string" ? saved.keyword : "",
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

/**
 * Số thùng (đậm khi `strong`) + số kg CÙNG MỘT DÒNG ("920 thùng · 21.883 kg", người dùng chốt 30/11/2026 cho gọn); ô hẹp thì phần kg tự xuống
 * dòng. `dash` = hiện "—" khi 0.
 */
function QtyCell({ qty, t, strong = false, dash = false }: { qty: Qty; t: T; strong?: boolean; dash?: boolean }) {
  if (dash && qty.cartons === 0 && qty.kg === 0) return <span className="text-gray-400">—</span>;
  return (
    <span className="inline-flex flex-wrap items-baseline justify-end gap-x-1.5 text-right tabular-nums">
      <span className={`whitespace-nowrap ${strong ? "font-semibold text-gray-900 dark:text-white" : "text-gray-800 dark:text-gray-200"}`}>{num(qty.cartons)} <span className="text-[13px] font-normal text-gray-400">{t("whSlipCartonsUnit")}</span></span>
      <span className="whitespace-nowrap text-[13px] text-gray-500"><span className="text-gray-300 dark:text-gray-600" aria-hidden="true">· </span>{num(qty.kg)} kg</span>
    </span>
  );
}

/** Yêu cầu xuất đang giữ hàng của các lô (gộp theo mã yêu cầu, cộng số lượng). */
function heldSlipsOf(lots: LotInsight[]) {
  const map = new Map<string, { so_phieu: string; ten_khach_hang: string | null; so_thung: number; so_kg: number }>();
  for (const lot of lots) for (const slip of lot.row.phieu_cho_xuat || []) {
    const item = map.get(slip.so_phieu) || { ...slip, so_thung: 0, so_kg: 0 };
    item.so_thung += Number(slip.so_thung) || 0;
    item.so_kg += Number(slip.so_kg) || 0;
    map.set(slip.so_phieu, item);
  }
  return [...map.values()];
}

/** Nhãn mã yêu cầu xuất (bấm mở yêu cầu; không làm mở / đóng dòng chứa nó). */
function HeldSlips({ lots, onOpenSlip, t, align = "end" }: { lots: LotInsight[]; onOpenSlip: OpenSlip; t: T; align?: "start" | "end" }) {
  const slips = heldSlipsOf(lots);
  if (!slips.length) return null;
  return (
    <span className={`mt-1 flex flex-col gap-0.5 ${align === "end" ? "items-end" : "items-start"}`}>
      {slips.map((slip) => (
        <button
          key={slip.so_phieu}
          type="button"
          onClick={(event) => { event.stopPropagation(); onOpenSlip(slip.so_phieu); }}
          onKeyDown={(event) => event.stopPropagation()}
          title={t("whStockHeldSlipTitle", { customer: slip.ten_khach_hang || "—", cartons: num(slip.so_thung), kg: num(slip.so_kg) })}
          className="max-w-full truncate text-[13px] font-medium text-brand-600 hover:underline dark:text-brand-400"
        >
          {slip.so_phieu}
        </button>
      ))}
    </span>
  );
}

/** Cột "Chờ xuất": số thùng · kg + mã các yêu cầu xuất đang giữ. */
function HeldCell({ lots, onOpenSlip, t }: { lots: LotInsight[]; onOpenSlip: OpenSlip; t: T }) {
  return (
    <span className="inline-flex flex-col items-end">
      <QtyCell qty={sum(lots, lotHeld)} t={t} dash />
      <HeldSlips lots={lots} onOpenSlip={onOpenSlip} t={t} />
    </span>
  );
}

/** Mã SP + tên + quy cách. */
function ProductCell({ group }: { group: ProductGroup }) {
  return (
    <div className="min-w-0">
      <p className="font-mono text-[13px] font-semibold text-gray-900 break-all dark:text-white">{group.code}</p>
      {group.name && <p className="text-[15px] font-medium text-gray-900 break-words dark:text-gray-100">{group.name}</p>}
      {group.specs.length > 0 && <p className="text-[13px] text-gray-500 break-words">{group.specs.join(", ")}</p>}
    </div>
  );
}

/** "Hàng trong kho": có thể bán của sản phẩm ở từng kho (thùng · kg cùng dòng), nhiều hàng trước. */
function WarehouseSplit({ group, t }: { group: ProductGroup; t: T }) {
  const shares = [...new Set(group.lots.map((lot) => lot.row.id_kho))].map((id) => {
    const lots = group.lots.filter((lot) => lot.row.id_kho === id);
    return { id, name: lots[0].row.ten_kho || id, qty: sum(lots, lotStock) };
  }).sort((a, b) => b.qty.cartons - a.qty.cartons);
  return (
    // Chữ thường, không khung (người dùng chốt 21/11/2026): mỗi kho một dòng "Tên kho  920 thùng · 21.883 kg".
    <ul className="space-y-0.5 text-[13px]">
      {shares.map((item) => (
        <li key={item.id} className="text-gray-600 dark:text-gray-300">
          {item.name}{" "}
          <b className="font-semibold tabular-nums text-gray-900 dark:text-white">{num(item.qty.cartons)} {t("whSlipCartonsUnit")}</b>
          <span className="tabular-nums text-gray-500"> · {num(item.qty.kg)} kg</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * HSD / NSX kho báo của lô (kiểm kê — `han_dung`): mỗi HSD một dòng "600 thùng : NSX 01/06/2025 · HSD 31/05/2027". Số thùng luôn theo hệ thống (tồn đã trừ YCX),
 * kho chỉ cho date — nhiều HSD thì chia theo `lotDateLines` (phần nhập thêm sau kiểm kê: "chưa có date"). Chưa có → "—".
 */
function LotDates({ lot, t }: { lot: LotInsight; t: T }) {
  const lines = lotDateLines(lot.row.han_dung, lotStock(lot).cartons);
  if (!lines.length) return <span className="text-gray-400">—</span>;
  const source = lot.row.han_dung;
  const title = source ? t("whLotDatesFrom", { code: source.so_kiem_ke, date: formatLotDay(String(source.luc || "").slice(0, 10)) }) : undefined;
  return (
    <ul className="space-y-0.5" title={title}>
      {lines.map((line, index) => (
        <li key={`${line.han_su_dung}-${line.ngay_san_xuat}-${index}`} className={line.can_xem_lai ? "text-amber-700 dark:text-amber-400" : "text-gray-700 dark:text-gray-300"} title={line.can_xem_lai ? t("whLotDateCheck") : undefined}>
          {line.cartons !== null && <><b className="font-semibold tabular-nums text-gray-900 dark:text-white">{num(line.cartons)} {t("whSlipCartonsUnit")}</b> : </>}
          {line.noDate ? t("whLotNoDate") : [line.ngay_san_xuat && t("whLotMfg", { date: formatLotDay(line.ngay_san_xuat) }), line.han_su_dung && t("whLotExp", { date: formatLotDay(line.han_su_dung) })].filter(Boolean).join(" · ")}
        </li>
      ))}
    </ul>
  );
}

/** Danh sách lô của một sản phẩm (mở ngay dưới dòng). Chỉ xem. */
function LotList({ group, onOpenSlip, t }: { group: ProductGroup; onOpenSlip: OpenSlip; t: T }) {
  return (
    <>
      {/* Điện thoại: thẻ lô */}
      <div className="space-y-2 md:hidden">
        {group.lots.map((lot) => (
          <div key={`${lot.row.id_kho}-${lot.row.id_lo}`} className="rounded-lg border border-gray-200 bg-white p-2.5 text-[13px] dark:border-gray-700 dark:bg-gray-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-gray-800 dark:text-gray-100">{lot.row.ten_kho || lot.row.id_kho}</p>
              </div>
              <QtyCell qty={lotStock(lot)} t={t} strong />
            </div>
            {lot.held > 0 && <p className="mt-1 text-gray-500">{t("whStockHeld")}: {t("whStockQtyLine", { cartons: num(lot.held), kg: num(lotHeld(lot).kg) })}</p>}
            <HeldSlips lots={[lot]} onOpenSlip={onOpenSlip} t={t} align="start" />
            <p className="mt-0.5 break-all text-gray-400">{[lot.row.ma_hop_dong, lot.row.ma_container].filter(Boolean).join(" · ")}</p>
            {lot.row.han_dung && <div className="mt-1.5 border-t border-gray-100 pt-1.5 dark:border-gray-800"><LotDates lot={lot} t={t} /></div>}
          </div>
        ))}
      </div>
      {/* Từ tablet: bảng lô */}
      <div className="hidden overflow-x-auto custom-scrollbar rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 md:block">
        <table className="w-full min-w-[820px] text-[13px]">
          <thead className="bg-gray-50 text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
            <tr>
              <th className="px-3 py-2 text-left font-medium">{t("whStockColWarehouse")}</th>
              <th className="px-3 py-2 text-left font-medium">{t("whStockColSource")}</th>
              <th className="px-3 py-2 text-left font-medium">{t("whLotDates")}</th>
              <th className="px-3 py-2 text-right font-medium">{t("whStockColStock")}</th>
              <th className="px-3 py-2 text-right font-medium">{t("whStockHeld")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {group.lots.map((lot) => (
              <tr key={`${lot.row.id_kho}-${lot.row.id_lo}`} className="align-top">
                <td className="px-3 py-2 font-medium text-gray-800 dark:text-gray-100">{lot.row.ten_kho || lot.row.id_kho}</td>
                <td className="max-w-[220px] px-3 py-2 text-gray-600 break-all dark:text-gray-300">{[lot.row.ma_hop_dong, lot.row.ma_container].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-3 py-2"><LotDates lot={lot} t={t} /></td>
                <td className="px-3 py-2 text-right"><QtyCell qty={lotStock(lot)} t={t} strong /></td>
                <td className="px-3 py-2 text-right"><HeldCell lots={[lot]} onOpenSlip={onOpenSlip} t={t} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/**
 * Bảng sản phẩm dùng chung cho hai cách xem (Sản phẩm: có cột "Hàng trong kho"; trong một kho: không có). Bấm dòng mở danh sách lô.
 * `prefix` phân biệt dòng đang mở giữa các kho.
 */
function ProductTable({ groups, showSplit, prefix, expanded, onToggle, onOpenSlip, t, nested = false, startIndex = 0 }: {
  groups: ProductGroup[];
  showSplit: boolean;
  prefix: string;
  expanded: Set<string>;
  onToggle: (key: string) => void;
  onOpenSlip: OpenSlip;
  t: T;
  nested?: boolean;
  /** STT bắt đầu (bảng có phân trang). */
  startIndex?: number;
}) {
  const TH = "px-3 py-2.5 font-medium";
  const columns = showSplit ? 5 : 4;
  return (
    <>
      {/* Điện thoại: thẻ */}
      <div className="space-y-2 md:hidden">
        {groups.map((group) => {
          const key = `${prefix}${group.key}`;
          const open = expanded.has(key);
          return (
            <article key={key} className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
              <div role="button" tabIndex={0} onClick={() => onToggle(key)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onToggle(key); } }} aria-expanded={open} className="w-full cursor-pointer p-3 text-left outline-none focus-visible:bg-brand-50/60 dark:focus-visible:bg-white/[0.06]">
                <div className="flex items-start justify-between gap-3">
                  <ProductCell group={group} />
                  <QtyCell qty={sum(group.lots, lotStock)} t={t} strong />
                </div>
              </div>
              {/* Chi tiết ngoài vùng bấm mở / đóng (có link mã YCX — không lồng phần tử bấm). */}
              <div className="space-y-1.5 border-t border-gray-100 px-3 py-2 text-[13px] dark:border-gray-800">
                  {showSplit && <WarehouseSplit group={group} t={t} />}
                  {group.held > 0 && (
                    <div className="text-gray-500">
                      {t("whStockHeld")}: <span className="text-gray-800 dark:text-gray-200">{t("whStockQtyLine", { cartons: num(group.held), kg: num(sum(group.lots, lotHeld).kg) })}</span>
                      <HeldSlips lots={group.lots} onOpenSlip={onOpenSlip} t={t} align="start" />
                    </div>
                  )}
              </div>
              {open && <div className="border-t border-gray-100 bg-gray-50/60 p-3 dark:border-gray-800 dark:bg-white/[0.02]"><LotList group={group} onOpenSlip={onOpenSlip} t={t} /></div>}
            </article>
          );
        })}
      </div>

      {/* Từ tablet: bảng */}
      <div className={`hidden overflow-x-auto custom-scrollbar md:block ${nested ? "rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900" : "rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"}`}>
        <table className={`w-full text-[15px] ${showSplit ? "min-w-[940px]" : "min-w-[680px]"}`}>
          <thead className="bg-gray-50 text-[13px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
            <tr>
              <th className={`${TH} w-12 pl-4 text-left`}>{t("whStockColIndex")}</th>
              <th className={`${TH} text-left`}>{t("whStockItem")}</th>
              {showSplit && <th className={`${TH} w-[22%] text-left`}>{t("whStockColInWarehouses")}</th>}
              <th className={`${TH} w-40 text-right`}>{t("whStockColStock")}</th>
              <th className={`${TH} w-44 text-right`}>{t("whStockHeld")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {groups.map((group, index) => {
              const key = `${prefix}${group.key}`;
              const open = expanded.has(key);
              return (
                <Fragment key={key}>
                  <tr
                    onClick={() => onToggle(key)}
                    tabIndex={0}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onToggle(key); } }}
                    className={`cursor-pointer align-top outline-none hover:bg-gray-50 focus-visible:bg-brand-50/60 dark:focus-visible:bg-white/[0.06] dark:hover:bg-white/[0.03] ${open ? "bg-gray-50/80 dark:bg-white/[0.03]" : ""}`}
                  >
                    <td className="py-2.5 pl-4 pr-2 tabular-nums text-gray-500">{startIndex + index + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-start gap-2">
                        <span className={`mt-0.5 shrink-0 text-gray-400 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true">›</span>
                        <ProductCell group={group} />
                      </div>
                    </td>
                    {showSplit && <td className="px-3 py-2.5"><WarehouseSplit group={group} t={t} /></td>}
                    <td className="px-3 py-2.5 text-right"><QtyCell qty={sum(group.lots, lotStock)} t={t} strong /></td>
                    <td className="px-3 py-2.5 text-right"><HeldCell lots={group.lots} onOpenSlip={onOpenSlip} t={t} /></td>
                  </tr>
                  {open && (
                    <tr className="bg-gray-50/60 dark:bg-white/[0.02]">
                      <td colSpan={columns} className="px-4 py-3"><LotList group={group} onOpenSlip={onOpenSlip} t={t} /></td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function WarehouseStockView() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { notify } = useSystemNotification();
  const canView = can("warehouse");
  // Lần tải tồn kho gần nhất (chuyển tab qua lại / mở lại trang): hiện ngay, tải lại nền. Có thao tác ghi kho thì bộ nhớ này bị xoá.
  const [rows, setRows] = useState<StockRow[]>(() => getCachedStock() || []);
  const [view, setView] = useState<ViewState>(DEFAULT_VIEW);
  const [keywordInput, setKeywordInput] = useState("");
  const [loading, setLoading] = useState(() => !getCachedStock());
  const [error, setError] = useState("");
  // Dòng đang mở: sản phẩm ("p:key" / "kho|key") và kho ("w:id").
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  // Yêu cầu xuất đang mở từ ô "Chờ xuất" (xem / xác nhận / huỷ ở bảng trượt; đóng xong đọc lại tồn nếu có thay đổi).
  const [openSlip, setOpenSlip] = useState<string | null>(null);
  const slipChanged = useRef(false);
  const today = todayIso();

  // Giữ cách xem / bộ lọc trong phiên. Chỉ ghi sau khi đã đọc bản đã lưu (`restored`), không ghi đè bằng mặc định.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const saved = readView();
    setView(saved);
    setKeywordInput(saved.keyword);
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try { window.sessionStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify(view)); } catch { /* bỏ qua: trình duyệt chặn lưu */ }
  }, [view, restored]);
  const update = (patch: Partial<ViewState>) => { setView((current) => ({ ...current, ...patch })); setPage(1); };
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setView((current) => (current.keyword === keywordInput.trim() ? current : { ...current, keyword: keywordInput.trim() }));
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [keywordInput]);

  /** `background`: tải lại nền (đã có bảng) — không hiện "Đang tải…", giữ dòng đang mở / vị trí cuộn. */
  const load = useCallback(async (background = false) => {
    if (!background) setLoading(true);
    setError("");
    try {
      setRows(await listStock());
      setLoadedAt(new Date());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  }, []);
  // Đã có bản tải trước (bộ nhớ) thì đọc lại nền, không thay bảng bằng "Đang tải…".
  const hadCache = useRef(!loading);
  useEffect(() => { if (canView) void load(hadCache.current); }, [canView, load]);

  const insights = useMemo(() => rows.map((row) => lotInsight(row, today)), [rows, today]);
  // Bộ lọc đang áp = giá trị còn có trong danh sách tồn (giá trị lưu trong phiên đã hết hàng thì bỏ qua).
  const productInStock = !view.product || insights.some((lot) => productKey(lot.row) === view.product);
  const productFilter = productInStock ? view.product : "";
  // Ô Kho: chỉ kho đang có hàng trong danh sách tồn (đã chọn hàng hoá thì chỉ kho có hàng đó), A → Z.
  const warehouseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const lot of insights) {
      if (productFilter && productKey(lot.row) !== productFilter) continue;
      if (!map.has(lot.row.id_kho)) map.set(lot.row.id_kho, lot.row.ten_kho || lot.row.id_kho);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }, [insights, productFilter]);
  const warehouseFilter = view.warehouse && warehouseOptions.some((item) => item.id === view.warehouse) ? view.warehouse : "";
  // Ô Hàng hoá: sản phẩm còn tồn ở kho đang chọn (mã công ty — tên tiếng Việt, A → Z).
  const productOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const lot of insights) {
      if (warehouseFilter && lot.row.id_kho !== warehouseFilter) continue;
      const key = productKey(lot.row);
      if (!map.has(key)) map.set(key, lot.row.name_vn ? `${key} — ${lot.row.name_vn}` : key);
    }
    return [...map.entries()].map(([key, label]) => ({ key, label })).sort((a, b) => a.key.localeCompare(b.key, "vi"));
  }, [insights, warehouseFilter]);
  const productFilterActive = productFilter && productOptions.some((item) => item.key === productFilter) ? productFilter : "";
  const filtered = useMemo(() => insights.filter((lot) => (!warehouseFilter || lot.row.id_kho === warehouseFilter)
    && (!productFilterActive || productKey(lot.row) === productFilterActive) && matchesKeyword(lot.row, view.keyword)), [insights, warehouseFilter, productFilterActive, view.keyword]);
  const groups = useMemo(() => groupByProduct(filtered).sort(byCode), [filtered]);
  const totals = useMemo(() => ({ stock: sum(filtered, lotStock), held: sum(filtered, lotHeld) }), [filtered]);
  // Theo kho: mỗi dòng một kho (kho nhiều hàng có thể bán trước), bên trong là sản phẩm của kho.
  const warehouseRows = useMemo<WarehouseRow[]>(() => {
    if (view.mode !== "warehouse") return [];
    const byWarehouse = new Map<string, LotInsight[]>();
    for (const lot of filtered) {
      const lots = byWarehouse.get(lot.row.id_kho);
      if (lots) lots.push(lot); else byWarehouse.set(lot.row.id_kho, [lot]);
    }
    return [...byWarehouse.entries()].map(([id, lots]) => ({
      id,
      name: lots[0].row.ten_kho || id,
      lots,
      products: groupByProduct(lots).sort(byCode),
      stock: sum(lots, lotStock),
      held: sum(lots, lotHeld),
    })).sort((a, b) => b.stock.cartons - a.stock.cartons || a.name.localeCompare(b.name, "vi"));
  }, [filtered, view.mode]);
  const pagination = paginateItems(groups, page, pageSize);
  const activeFilters = [warehouseFilter, productFilterActive].filter(Boolean).length;
  const anyFilter = activeFilters > 0 || Boolean(view.keyword);

  if (!canView) {
    return <div className="flex min-h-[55vh] items-center justify-center text-[15px] font-medium text-error-600">{t("adminAllOnly")}</div>;
  }

  const exportExcel = async () => {
    setExporting(true);
    try {
      const fileName = await exportStockExcel({ groups, t, today });
      notify(t("whStockExported", { file: fileName }), "success");
    } catch (exportError) {
      notify(exportError instanceof Error ? exportError.message : String(exportError), "error");
    } finally {
      setExporting(false);
    }
  };
  const toggle = (key: string) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const clearFilters = () => { setKeywordInput(""); setView((current) => ({ ...DEFAULT_VIEW, mode: current.mode })); setPage(1); };
  const TH = "px-3 py-2.5 font-medium";
  const stats: Array<{ label: string; qty?: Qty; value?: string }> = [
    { label: t("whStockColStock"), qty: totals.stock },
    { label: t("whStockHeld"), qty: totals.held },
    { label: t("whStockProductCount"), value: num(groups.length) },
  ];

  return (
    <section className="space-y-4">
      {/* Số tổng (theo bộ lọc đang xem) */}
      <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0 border-b border-r border-gray-100 px-3 py-2.5 dark:border-gray-800">
            <p className="truncate text-[13px] text-gray-500 dark:text-gray-400">{stat.label}</p>
            {stat.qty ? (
              // Thùng + kg cùng một dòng ("920 thùng · 21.883 kg") cho gọn; ô hẹp (điện thoại) thì phần kg tự xuống dòng.
              <p className="flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
                <span className="whitespace-nowrap text-base font-semibold text-gray-900 dark:text-white">{num(stat.qty.cartons)} <span className="text-[13px] font-normal text-gray-400">{t("whSlipCartonsUnit")}</span></span>
                <span className="whitespace-nowrap text-[13px] text-gray-500"><span className="text-gray-300 dark:text-gray-600" aria-hidden="true">· </span>{num(stat.qty.kg)} kg</span>
              </p>
            ) : <p className="text-base font-semibold tabular-nums text-gray-900 dark:text-white">{stat.value}</p>}
          </div>
        ))}
      </div>

      {/* Xem theo + tìm + lọc kho / hàng hoá + thao tác */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        {/* Điện thoại: nút Xem theo một hàng, tìm kiếm + Bộ lọc hàng dưới; từ sm cùng một hàng. */}
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center lg:flex-1">
          <div role="radiogroup" aria-label={t("whStockViewBy")} className="flex shrink-0 rounded-lg border border-gray-200 p-0.5 dark:border-gray-700">
            {(["product", "warehouse"] as const).map((mode) => (
              <button key={mode} type="button" role="radio" aria-checked={view.mode === mode} onClick={() => update({ mode })} className={`h-9 flex-1 rounded-md px-3 text-[15px] font-medium sm:flex-none ${view.mode === mode ? "bg-brand-500 text-white" : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/[0.04]"}`}>
                {t(mode === "product" ? "whStockByProduct" : "whStockByWarehouse")}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <input type="search" value={keywordInput} onChange={(event) => setKeywordInput(event.target.value)} placeholder={t("whStockSearch")} aria-label={t("whStockSearch")} className={INPUT} />
            <MobileFilterToggle open={filtersOpen} onToggle={() => setFiltersOpen((open) => !open)} activeCount={activeFilters} controls="warehouse-stock-filters" />
          </div>
        </div>
        <div id="warehouse-stock-filters" className={`grid grid-cols-1 gap-2 sm:grid-cols-2 md:flex md:items-center ${filtersOpen ? "" : "max-md:hidden"}`}>
          <select value={warehouseFilter} onChange={(event) => {
            const next = event.target.value;
            // Hàng hoá đang chọn không có ở kho mới → bỏ chọn hàng hoá.
            const keep = !view.product || !next || insights.some((lot) => lot.row.id_kho === next && productKey(lot.row) === view.product);
            update({ warehouse: next, ...(keep ? {} : { product: "" }) });
          }} aria-label={t("whSlipWarehouse")} className={`${INPUT} md:w-48`}>
            <option value="">{t("whAllWarehouses")}</option>
            {warehouseOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select value={productFilterActive} onChange={(event) => update({ product: event.target.value })} aria-label={t("whStockProductFilter")} className={`${INPUT} md:w-72`}>
            <option value="">{t("whStockAllProducts")}</option>
            {productOptions.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void load()} disabled={loading} title={loadedAt ? t("whStockUpdatedAt", { time: loadedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) }) : undefined} className="h-10 shrink-0 rounded-lg border border-gray-200 px-3 text-[15px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.03]">{t("whStockRefresh")}</button>
          <button type="button" onClick={() => void exportExcel()} disabled={exporting || loading || groups.length === 0} className="h-10 shrink-0 rounded-lg bg-brand-500 px-3 text-[15px] font-semibold text-white hover:bg-brand-600 disabled:opacity-50">{exporting ? t("whStockExporting") : t("whStockExport")}</button>
        </div>
      </div>
      {anyFilter && <button type="button" onClick={clearFilters} className="text-[13px] font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("whStockClearFilters")}</button>}

      {error && <p className="rounded-lg bg-error-50 px-3 py-2 text-[15px] text-error-700 dark:bg-error-500/10 dark:text-error-300">{error}</p>}

      {loading ? (
        <p className="py-10 text-center text-[15px] text-gray-400">{t("whSlipLoading")}</p>
      ) : rows.length === 0 ? (
        error ? null : <p className="rounded-2xl border border-dashed border-gray-200 py-10 text-center text-[15px] text-gray-400 dark:border-gray-700">{t("whStockEmpty")}</p>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 py-10 text-center text-[15px] text-gray-400 dark:border-gray-700">
          <p>{t("whStockNoMatch")}</p>
          {anyFilter && <button type="button" onClick={clearFilters} className="mt-2 font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("whStockClearFilters")}</button>}
        </div>
      ) : view.mode === "product" ? (
        <>
          <ProductTable groups={pagination.items} showSplit startIndex={pagination.from > 0 ? pagination.from - 1 : 0} prefix="p:" expanded={expanded} onToggle={toggle} onOpenSlip={setOpenSlip} t={t} />
          <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <PaginationControls
              page={pagination.safePage}
              totalPages={pagination.totalPages}
              pageSize={pageSize}
              totalItems={pagination.total}
              from={pagination.from}
              to={pagination.to}
              summaryKey="showingRecords"
              idPrefix="warehouse-stock"
              onPageChange={setPage}
              onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
            />
          </div>
        </>
      ) : (
        <>
          {/* THEO KHO — điện thoại: thẻ kho, bấm mở sản phẩm của kho */}
          <div className="space-y-2 md:hidden">
            {warehouseRows.map((row) => {
              const key = `w:${row.id}`;
              const open = expanded.has(key);
              return (
                <article key={key} className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                  <div role="button" tabIndex={0} onClick={() => toggle(key)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(key); } }} aria-expanded={open} className="w-full cursor-pointer p-3 text-left outline-none focus-visible:bg-brand-50/60 dark:focus-visible:bg-white/[0.06]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-gray-900 dark:text-white">{row.name}</p>
                        <p className="text-[13px] text-gray-500">{t("whStockProductsInWarehouse", { count: row.products.length })}</p>
                      </div>
                      <QtyCell qty={row.stock} t={t} strong />
                    </div>
                  </div>
                  {/* Chi tiết ngoài vùng bấm mở / đóng (có link mã YCX — không lồng phần tử bấm). */}
                  <div className="space-y-1 border-t border-gray-100 px-3 py-2 text-[13px] dark:border-gray-800">
                      {row.held.cartons > 0 && (
                        <div className="text-gray-500">
                          {t("whStockHeld")}: <span className="text-gray-800 dark:text-gray-200">{t("whStockQtyLine", { cartons: num(row.held.cartons), kg: num(row.held.kg) })}</span>
                          <HeldSlips lots={row.lots} onOpenSlip={setOpenSlip} t={t} align="start" />
                        </div>
                      )}
                  </div>
                  {open && <div className="border-t border-gray-100 bg-gray-50/60 p-3 dark:border-gray-800 dark:bg-white/[0.02]"><ProductTable groups={row.products} showSplit={false} prefix={`${row.id}|`} expanded={expanded} onToggle={toggle} onOpenSlip={setOpenSlip} t={t} nested /></div>}
                </article>
              );
            })}
          </div>

          {/* THEO KHO — từ tablet: bảng kho (cùng kiểu bảng sản phẩm) */}
          <div className="hidden overflow-x-auto custom-scrollbar rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 md:block">
            <table className="w-full min-w-[760px] text-[15px]">
              <thead className="bg-gray-50 text-[13px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                <tr>
                  <th className={`${TH} w-12 pl-4 text-left`}>{t("whStockColIndex")}</th>
                  <th className={`${TH} text-left`}>{t("whStockColWarehouse")}</th>
                  <th className={`${TH} w-28 text-right`}>{t("whStockProductCount")}</th>
                  <th className={`${TH} w-40 text-right`}>{t("whStockColStock")}</th>
                  <th className={`${TH} w-44 text-right`}>{t("whStockHeld")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {warehouseRows.map((row, index) => {
                  const key = `w:${row.id}`;
                  const open = expanded.has(key);
                  return (
                    <Fragment key={key}>
                      <tr
                        onClick={() => toggle(key)}
                        tabIndex={0}
                        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(key); } }}
                        className={`cursor-pointer align-top outline-none hover:bg-gray-50 focus-visible:bg-brand-50/60 dark:focus-visible:bg-white/[0.06] dark:hover:bg-white/[0.03] ${open ? "bg-gray-50/80 dark:bg-white/[0.03]" : ""}`}
                      >
                        <td className="py-2.5 pl-4 pr-2 tabular-nums text-gray-500">{index + 1}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-start gap-2">
                            <span className={`mt-0.5 shrink-0 text-gray-400 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true">›</span>
                            <span className="font-semibold text-gray-900 dark:text-white">{row.name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-gray-800 dark:text-gray-200">{num(row.products.length)}</td>
                        <td className="px-3 py-2.5 text-right"><QtyCell qty={row.stock} t={t} strong /></td>
                        <td className="px-3 py-2.5 text-right"><HeldCell lots={row.lots} onOpenSlip={setOpenSlip} t={t} /></td>
                      </tr>
                      {open && (
                        <tr className="bg-gray-50/60 dark:bg-white/[0.02]">
                          <td colSpan={5} className="px-4 py-3">
                            <ProductTable groups={row.products} showSplit={false} prefix={`${row.id}|`} expanded={expanded} onToggle={toggle} onOpenSlip={setOpenSlip} t={t} nested />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!loading && groups.length > 0 && <p className="text-[13px] text-gray-400">{t("whStockLegend")}</p>}
      {openSlip && (
        <ReceiptSlipDrawer
          slipCode={openSlip}
          onChanged={() => { slipChanged.current = true; }}
          onClose={() => {
            setOpenSlip(null);
            // Chỉ xem rồi đóng: không tải lại; có xác nhận / huỷ / sửa thì đọc lại tồn (nền).
            if (slipChanged.current) { slipChanged.current = false; void load(true); }
          }}
        />
      )}
    </section>
  );
}
