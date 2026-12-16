"use client";

import { useEffect, useState } from "react";
import SalesCustomerDialog, { useCanEditCustomers } from "@/components/sales/SalesCustomerDialog";
import SalesCartTable from "@/components/sales/SalesCartTable";
import SeaStockPicker from "@/components/sales/SeaStockPicker";
import { CustomerPicker } from "@/components/warehouse/IssueSlipDrawer";
import { useLanguage } from "@/context/LanguageContext";
import { type SalesLine, listSalesStock, listSeaStock, type SalesCustomer, type SalesStockRow, type SeaStockRow } from "@/services/salesApi";
import { formatNumber } from "@/utils/domesticPurchase";
import { lineFromSea, parseNumberInput, type SalesDraft, type SalesDraftError, type SalesLineDraft } from "@/utils/salesOrder";

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const CARD = "@container rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02] sm:p-5";
const TITLE = "text-sm font-bold text-gray-900 dark:text-white";

/**
 * Node 0 · Giỏ hàng — form tạo / sửa đơn bán, GỌN (người dùng chốt 09/12/2026): chỉ Khách hàng (chọn / "+ Khách mới" — SalesCustomerDialog) + các dòng
 * hàng. Hàng trong kho là BẢNG chèn dòng như Word (SalesCartTable — người dùng duyệt bản vẽ 11/12/2026; từ 15/12/2026 chỉ danh sách hàng: STT · Loại sản phẩm ·
 * Kho - Hợp đồng - Cont · Tồn khả dụng — tổng thùng / đơn giá / kg nhập ở node 2);
 * hàng trên biển: Tên hàng · Tồn · Đơn giá. Không có số lượng (nhập ở node 2 khi Tạo YCX — BE DEPLOY.md 8.84), ngày (= hôm nay khi tạo, sửa ở node 1), số đơn (tự cấp), ghi chú
 * (node 1). Quy cách / xuất xứ của dòng giữ giá trị gợi ý từ nguồn (in lên giấy tờ), không hiện ở đây. locked (đã ký / còn YCX): chỉ xem.
 */
export default function SalesCartForm({ value, onChange, customers, onCustomersChange, isNew, disabled = false, locked = false, lockInfo, savedLines }: {
  value: SalesDraft;
  onChange: (next: SalesDraft) => void;
  customers: SalesCustomer[];
  /** Thêm khách mới xong: trang cập nhật danh sách khách (form chọn luôn khách đó). */
  onCustomersChange?: (next: SalesCustomer[]) => void;
  isNew: boolean;
  disabled?: boolean;
  locked?: boolean;
  /**
   * Giỏ đã khoá (bản vẽ C4): khoá vì bản ký / số YCX + nút tới chỗ gỡ khoá (node 2 "Huỷ YCX chờ", node 1 bản ký). Không truyền thì hiện câu báo dài như cũ.
   */
  lockInfo?: { signed: boolean; issues: number; onGo: (key: "ycx" | "hop_dong") => void };
  /** Đơn đã lưu: dòng đã lưu — giỏ đã khoá vẫn ghi đủ Kho - HĐ - Cont của lô. */
  savedLines?: SalesLine[];
}) {
  const { t } = useLanguage();
  const canAddCustomer = useCanEditCustomers() && Boolean(onCustomersChange);
  const frozen = disabled || locked;
  const [picking, setPicking] = useState(false);
  // Hộp thêm khách: null = đóng; chuỗi = tên đang gõ ở ô chọn khách (điền sẵn).
  const [newCustomer, setNewCustomer] = useState<string | null>(null);
  const set = (patch: Partial<SalesDraft>) => onChange({ ...value, ...patch });
  const setLine = (key: string, patch: Partial<SalesLineDraft>) => set({ lines: value.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) });
  const atSea = value.hinh_thuc_ban === "tren_bien";
  // Tồn khả dụng mọi lô — bảng hàng chọn loại / đổi lô. Hàng trên biển / chỉ xem thì không cần.
  const [stock, setStock] = useState<SalesStockRow[] | null>(null);
  useEffect(() => {
    if (atSea || frozen) return;
    let active = true;
    listSalesStock().then((rows) => { if (active) setStock(rows); }).catch(() => { if (active) setStock([]); });
    return () => { active = false; };
  }, [atSea, frozen]);
  return (
    <div className="space-y-4">
      {locked && (lockInfo ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-200 bg-warning-50 px-4 py-2 text-sm text-warning-800 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300">
          <span>🔒 {t("slLockedShort", { reasons: [lockInfo.signed ? t("slLockedSigned") : "", lockInfo.issues ? t("slLockedIssues", { count: lockInfo.issues }) : ""].filter(Boolean).join(" · ") })}</span>
          <span className="flex flex-wrap gap-2">
            {lockInfo.issues > 0 && <button type="button" onClick={() => lockInfo.onGo("ycx")} className="min-h-8 rounded-lg border border-warning-300 bg-white px-3 text-xs font-semibold text-warning-800 hover:bg-warning-100 dark:border-warning-500/40 dark:bg-transparent dark:text-warning-300">{t("slGoCancelIssues")}</button>}
            {lockInfo.signed && <button type="button" onClick={() => lockInfo.onGo("hop_dong")} className="min-h-8 rounded-lg border border-warning-300 bg-white px-3 text-xs font-semibold text-warning-800 hover:bg-warning-100 dark:border-warning-500/40 dark:bg-transparent dark:text-warning-300">{t("slGoSigned")}</button>}
          </span>
        </div>
      ) : <p className="rounded-xl border border-warning-200 bg-warning-50 px-4 py-2 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300">{t("slLockedEdit")}</p>)}

      <section className={CARD}>
        <h3 className={TITLE}>{t("slCartCustomer")} <span className="text-error-500">*</span></h3>
        <div className="mt-2 flex flex-col gap-2 @md:flex-row @md:items-start">
          <div className="min-w-0 flex-1">
            <CustomerPicker detailed customers={customers} value={value.id_khach_hang} disabled={frozen} onChange={(id) => set({ id_khach_hang: id })}
              onCreate={canAddCustomer ? async (name) => setNewCustomer(name) : undefined} />
          </div>
          {canAddCustomer && !frozen && (
            <button type="button" onClick={() => setNewCustomer("")} className="mt-1 min-h-10 shrink-0 rounded-lg border border-brand-200 px-3 text-sm font-semibold text-brand-600 hover:bg-brand-50 dark:border-brand-500/30 dark:text-brand-300">
              ＋ {t("slCustomerNew")}
            </button>
          )}
        </div>
      </section>

      <section className={CARD}>
        <h3 className={TITLE}>{t("slCartGoods", { count: value.lines.length })}</h3>
        {atSea && !value.lines.length && <p className="mt-3 rounded-xl border border-dashed border-gray-200 p-4 text-center text-sm text-gray-400 dark:border-gray-700">{t("slNoLines")}</p>}
        {atSea ? (
          <>
            {/* Hàng trên biển (bản vẽ A2): bảng kẻ ô như giỏ hàng trong kho — STT · Tên hàng · HĐ · cont · Số lượng (cả dòng theo PKL / NET, không sửa) · Đơn giá · × + Tổng. */}
            {value.lines.length > 0 && <SeaCartTable lines={value.lines} frozen={frozen} onPrice={(key, don_gia) => setLine(key, { don_gia })}
              onRemove={(key) => set({ lines: value.lines.filter((item) => item.key !== key) })} />}
          </>
        ) : (
          <SalesCartTable lines={value.lines} onChange={(lines) => set({ lines })} stock={stock} frozen={frozen}
            savedLines={savedLines} />
        )}
        {!frozen && atSea && (
          <button type="button" onClick={() => setPicking(true)} className="mt-3 min-h-9 rounded-lg border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 dark:border-brand-500/30 dark:text-brand-300">＋ {t("slAddFromSea")}</button>
        )}
      </section>

      {picking && atSea && (
        <AddFromSeaDialog
          existing={new Set(value.lines.map((line) => line.id_chi_tiet_container))}
          orderCode={isNew ? undefined : value.ma_hop_dong}
          onClose={() => setPicking(false)}
          onAdd={(rows) => { set({ lines: [...value.lines, ...rows.map(lineFromSea)] }); setPicking(false); }}
        />
      )}
      {newCustomer !== null && onCustomersChange && (
        <SalesCustomerDialog initialName={newCustomer} onClose={() => setNewCustomer(null)}
          onSaved={(added) => {
            onCustomersChange([...customers, added].sort((a, b) => a.ten_khach_hang.localeCompare(b.ten_khach_hang, "vi")));
            set({ id_khach_hang: added.id_khach_hang });
            setNewCustomer(null);
          }} />
      )}
    </div>
  );
}

/** Bảng hàng trên biển (bản vẽ A2): kẻ ô như giỏ hàng trong kho; khung < @3xl thành thẻ. Thành tiền = NET (kg) × đơn giá — bán cả dòng. */
function SeaCartTable({ lines, frozen, onPrice, onRemove }: {
  lines: SalesLineDraft[];
  frozen: boolean;
  onPrice: (key: string, value: string) => void;
  onRemove: (key: string) => void;
}) {
  const { t } = useLanguage();
  const GRID = "@3xl:grid-cols-[2.75rem_minmax(0,1fr)_11rem_9rem_10rem_2.75rem]";
  const CELL = "@3xl:border-r @3xl:border-gray-200 @3xl:dark:border-gray-800";
  const priceOf = (line: SalesLineDraft) => { const value = parseNumberInput(line.don_gia); return value !== null && !Number.isNaN(value) && value >= 0 ? value : null; };
  const totalCartons = lines.reduce((sum, line) => sum + line.avail_thung, 0);
  const totalKg = lines.reduce((sum, line) => sum + line.avail_kg, 0);
  const totalAmount = lines.reduce((sum, line) => sum + (priceOf(line) === null ? 0 : Math.round(line.avail_kg * (priceOf(line) as number))), 0);
  return (
    <div className="mt-3 rounded-[10px] border border-gray-300 dark:border-gray-700">
      <div className={`hidden rounded-t-[10px] border-b border-gray-300 bg-gray-100 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300 @3xl:grid ${GRID}`}>
        <span className={`${CELL} px-2 py-2.5 text-center`}>{t("slCartNo")}</span>
        <span className={`${CELL} px-3 py-2.5`}>{t("productName")}</span>
        <span className={`${CELL} px-3 py-2.5`}>{t("slSeaContractCont")}</span>
        <span className={`${CELL} px-3 py-2.5 text-right`}>{t("slQuantity")}</span>
        <span className={`${CELL} px-3 py-2.5 text-right`}>{t("dpUnitPricePerKg")}</span>
        <span />
      </div>
      {lines.map((line, index) => (
        <div key={line.key} className={`grid grid-cols-2 gap-2 p-3 @3xl:gap-0 @3xl:p-0 ${GRID} ${index ? "border-t border-gray-200 dark:border-gray-800" : ""}`}>
          <span className={`${CELL} flex items-center text-xs font-semibold text-gray-500 @3xl:justify-center @3xl:text-[13px] @3xl:font-normal`}>
            <span className="@3xl:hidden">{t("slCartRowNo", { number: index + 1 })}</span><span className="hidden @3xl:inline">{index + 1}</span>
          </span>
          <span className="flex items-center justify-end @3xl:hidden">
            {!frozen && <button type="button" onClick={() => onRemove(line.key)} aria-label={t("dpRemoveLine", { number: index + 1 })} className="flex h-8 w-8 items-center justify-center rounded-lg text-lg text-gray-400 hover:bg-error-50 hover:text-error-600">×</button>}
          </span>
          <span className={`${CELL} col-span-2 flex min-w-0 flex-col justify-center @3xl:col-span-1 @3xl:px-3 @3xl:py-2`}>
            <span className="break-words text-sm font-semibold text-gray-900 dark:text-white">{line.ten_hang || "—"}</span>
            <span className="break-all text-[11px] text-gray-400">{[line.vtf_itemcode, line.xuat_xu].filter(Boolean).join(" · ")}</span>
          </span>
          <span className={`${CELL} col-span-2 flex min-w-0 items-center break-all text-[13px] text-gray-700 dark:text-gray-300 @3xl:col-span-1 @3xl:px-3`}>{line.nguon || line.ten_kho || "—"}</span>
          <span className={`${CELL} flex flex-col items-start justify-center text-sm tabular-nums @3xl:items-end @3xl:px-3`}>
            <span>{formatNumber(line.avail_thung)} {t("slCartonsShort")}</span><span className="text-[11px] text-gray-400">{formatNumber(line.avail_kg)} kg</span>
          </span>
          <label className={`${CELL} block min-w-0 @3xl:px-2 @3xl:py-1.5`}>
            <span className="sr-only">{t("dpUnitPricePerKg")} {index + 1}</span>
            <input value={line.don_gia} inputMode="decimal" onChange={(event) => onPrice(line.key, event.target.value)} disabled={frozen} placeholder={t("dpUnitPricePerKg")}
              className={`${INPUT} h-[38px] text-right ${!frozen && !line.don_gia.trim() ? "border-error-300 bg-error-50 dark:border-error-500/40 dark:bg-error-500/10" : ""}`} />
          </label>
          <span className="hidden items-center justify-center @3xl:flex">
            {!frozen && <button type="button" onClick={() => onRemove(line.key)} aria-label={t("dpRemoveLine", { number: index + 1 })} title={t("dpRemoveLine", { number: index + 1 })} className="flex h-8 w-8 items-center justify-center rounded-lg text-lg text-gray-400 hover:bg-error-50 hover:text-error-600">×</button>}
          </span>
        </div>
      ))}
      <div className={`grid grid-cols-2 gap-2 rounded-b-[10px] border-t border-gray-300 bg-gray-50 p-3 text-sm font-semibold tabular-nums text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white @3xl:gap-0 @3xl:p-0 ${GRID}`}>
        <span className="@3xl:col-span-3 @3xl:px-3 @3xl:py-2.5 @3xl:text-right">{t("slIssueTotal")}</span>
        <span className="text-right @3xl:px-3 @3xl:py-2.5">{formatNumber(totalCartons)} {t("slCartonsShort")} · {formatNumber(totalKg)} kg</span>
        <span className="col-span-2 text-right @3xl:col-span-1 @3xl:px-3 @3xl:py-2.5">{totalAmount ? `${formatNumber(totalAmount)} đ` : "—"}</span>
        <span className="hidden @3xl:block" />
      </div>
    </div>
  );
}

/** Hộp chọn thêm hàng trên biển (dòng container đã có trong đơn bị khoá). */
function AddFromSeaDialog({ existing, orderCode, onClose, onAdd }: { existing: Set<string>; orderCode?: string; onClose: () => void; onAdd: (rows: SeaStockRow[]) => void }) {
  const { t } = useLanguage();
  const [rows, setRows] = useState<SeaStockRow[] | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    let active = true;
    listSeaStock(orderCode)
      .then((data) => { if (active) setRows(data); })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : t("slLoadError")); });
    return () => { active = false; };
  }, [orderCode, t]);
  return (
    <div className="fixed inset-0 z-[99999] flex items-end justify-center bg-gray-900/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={t("slAddFromSea")}>
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-t-2xl bg-white dark:bg-gray-900 sm:rounded-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 dark:border-gray-800">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">{t("slAddFromSea")}</h3>
          <button type="button" onClick={onClose} aria-label={t("cancel")} className="flex h-9 w-9 items-center justify-center rounded-lg text-xl text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">×</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {error ? <p className="text-sm text-error-600">{error}</p>
            : !rows ? <p className="text-sm text-gray-500">{t("dpLoading")}</p>
              : <SeaStockPicker rows={rows} selected={selected} onChange={setSelected} excluded={existing} />}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800">
          <button type="button" onClick={onClose} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
          <button type="button" disabled={!selected.size} onClick={() => onAdd((rows || []).filter((row) => selected.has(row.id_chi_tiet_container)))} className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">
            {t("slAddSelected", { count: selected.size })}
          </button>
        </div>
      </div>
    </div>
  );
}

const LINE_FIELD = { line_cartons: "slErrLineCartons", line_name: "dpErrLineName", line_price: "slErrLinePrice", line_kg: "slErrLineKg", line_kg_cartons: "slErrLineKgCartons" } as const;

/** Câu báo lỗi cho lỗi đầu tiên của form (validateDraft). */
export function salesDraftErrorMessage(error: SalesDraftError, t: (key: string, values?: Record<string, string | number>) => string): string {
  switch (error.field) {
    case "ma_hop_dong": return t("dpErrContractNo");
    case "ngay_hop_dong": return t("dpErrContractDate");
    case "id_khach_hang": return t("slErrCustomer");
    case "lines": return t("slErrLines");
    case "line_over": return t("slErrLineOver", { line: error.line, max: error.max });
    default: return t(LINE_FIELD[error.field], { line: error.line });
  }
}
