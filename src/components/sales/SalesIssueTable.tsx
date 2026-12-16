"use client";

import { useLanguage } from "@/context/LanguageContext";
import type { SalesLine } from "@/services/salesApi";
import { formatNumber } from "@/utils/domesticPurchase";
import { LINE_CELL, LINE_FIELD, LINE_GRID } from "@/components/sales/salesLineTable";
import { estimateKgFor, useWeighGroups, weighGroupKey, type WeighLine } from "@/components/sales/useWeighGroups";
import { parseNumberInput, stockTypeKey } from "@/utils/salesOrder";

/**
 * Node 2 · bảng HÀNG XUẤT dạng bảng như giỏ hàng (người dùng duyệt bản vẽ Node2 11/12/2026): STT · Loại sản phẩm · Hợp đồng / lô (kho · HĐ · cont) · Tồn lô ·
 * Số thùng · Kg cân · Thành tiền + dòng Tổng. Mỗi lô một dòng theo giỏ hàng (không thêm / xoá dòng ở đây); dòng liền sau cùng loại ghi "↳ cùng loại".
 * Số thùng: nhập ở đây (node 1 không còn nhập — người dùng chốt 11/12/2026), ≤ tồn lô; kho đã có YCX thì chỉ xem (số theo YCX).
 * Kg cân: MỘT ô cho mỗi loại hàng ở một kho (BE chia theo thùng — saveSalesWeights), lô sau của nhóm ghi "↳ cân chung dòng n". Nhập xong (rời ô / Enter) là TỰ LƯU —
 * không có nút Lưu kg cân (người dùng chốt 11/12/2026). Số thùng do khung node giữ (nút Tạo YCX nằm ngoài khung — issueQuantities).
 * Thành tiền từng dòng = phần kg cân của dòng (chia theo thùng) × đơn giá.
 * Khung hẹp (< @4xl của thẻ cha): mỗi dòng một thẻ.
 * Người dùng chốt 15/12/2026 — node 0 và node 2 NHẬP LIỆU NHƯ NHAU (cùng cột, cùng dòng đơn): thêm cột Đơn giá; số thùng + đơn giá là bản nháp của trang (lưu bằng thanh lưu /
 *   Ctrl+S; đơn đã ký / có YCX thì giá khoá, số thùng kho chưa có YCX đi theo nút Tạo YCX); kg cân dùng chung hook useWeighGroups (tự lưu).
 * Người dùng chốt 15/12/2026: nhãn cột Kho - Hợp đồng - Cont (dữ liệu ghi đúng dạng "Con Gấu - 26027 - MSGU1111111") · Tồn khả dụng · Tổng thùng · Tổng số kg;
 * bỏ dòng hướng dẫn trên bảng; ô kg hiện sẵn "≈ x kg" theo thùng đang nhập và kg hệ thống (kg của dòng đã lưu / tỉ lệ kg ÷ thùng của lô) tới khi nhập kg cân.
 */

type Line = WeighLine;

const GRID = LINE_GRID;
const CELL = LINE_CELL;
const FIELD = LINE_FIELD;

const typeName = (line: SalesLine) => line.loai_san_pham || line.ten_hang;
const lineRows = (lines: SalesLine[]) => lines.filter((line): line is Line => line.id_dong !== undefined && line.id_dong !== null);
const cartonOpen = (line: SalesLine, issuedKhos: Set<string>) => !issuedKhos.has(line.id_kho || "");
const badCartons = (line: Line, raw: string) => {
  const text = raw.trim();
  if (text === "") return false;
  const value = Number(text);
  return !Number.isInteger(value) || value < 0 || value > (line.so_thung_kha_dung ?? 0);
};
const priceOf = (raw: string | undefined) => { const value = parseNumberInput(raw ?? ""); return value !== null && !Number.isNaN(value) && value >= 0 ? value : null; };

/** Ô số thùng ban đầu: số đã lưu trên dòng đơn (0 = trống). */
export function initialCartons(lines: SalesLine[]): Record<number, string> {
  return Object.fromEntries(lineRows(lines).map((line) => [line.id_dong, line.so_thung > 0 ? String(line.so_thung) : ""]));
}

/** Số thùng gửi Tạo YCX (các kho chưa có YCX) + có ô sai không. */
export function issueQuantities(lines: SalesLine[], issuedKhos: Set<string>, cartons: Record<number, string>) {
  const open = lineRows(lines).filter((line) => cartonOpen(line, issuedKhos));
  return {
    quantities: open.map((line) => ({ id_dong: line.id_dong, so_thung: Number((cartons[line.id_dong] ?? "").trim() || 0) })),
    error: open.some((line) => badCartons(line, cartons[line.id_dong] ?? "")),
  };
}

export default function SalesIssueTable({ lines, issuedKhos, editable, busy, canCreate, cartons, onCartonsChange, prices, onPriceChange, onSaveWeights }: {
  lines: SalesLine[];
  issuedKhos: Set<string>;
  editable: boolean;
  busy: boolean;
  /** Còn kho chưa có YCX và được tạo (dấu * ở cột số thùng). */
  canCreate: boolean;
  cartons: Record<number, string>;
  onCartonsChange: (id: number, value: string) => void;
  /** Đơn giá đang hiện (bản nháp của trang) theo id dòng. */
  prices: Record<number, string>;
  /** Không có = giá chỉ xem (đơn đã ký / có YCX — BE khoá dòng hàng). */
  onPriceChange?: (id: number, value: string) => void;
  onSaveWeights: (groups: Array<{ ids: number[]; so_kg_can: number | null }>) => void;
}) {
  const { t } = useLanguage();
  const rows = lineRows(lines);
  const open = (line: SalesLine) => cartonOpen(line, issuedKhos);
  const cartonBad = (line: Line) => open(line) && editable && badCartons(line, cartons[line.id_dong] ?? "");
  const cartonsOf = (line: Line) => (open(line) && editable ? Number((cartons[line.id_dong] ?? "").trim()) || 0 : Number(line.so_thung) || 0);
  const weigh = useWeighGroups({ lines: rows, cartonsOf, busy, onSaveWeights: editable ? onSaveWeights : undefined });
  const cartonError = rows.some(cartonBad);
  const estimateOf = (line: Line) => estimateKgFor(cartonsOf(line), { cartons: line.so_thung, kg: line.so_kg }, { cartons: line.so_thung_kha_dung, kg: line.so_kg_kha_dung });
  /** Kg tính tiền của dòng: kg cân (phần chia theo thùng) nếu đã cân, không thì kg ước tính (exact = false). */
  const kgOfLine = (line: Line) => { const weighed = weigh.lineKg(line); return weighed !== null ? { kg: weighed, exact: true } : { kg: estimateOf(line), exact: false }; };

  let totalCartons = 0;
  let totalKg = 0;
  let totalAmount = 0;
  let totalExact = true;
  for (const line of rows) {
    totalCartons += cartonsOf(line);
    const { kg, exact } = kgOfLine(line);
    if (kg !== null) totalKg += kg;
    if (!exact) totalExact = false;
    const price = priceOf(prices[line.id_dong]);
    if (kg !== null && price !== null) totalAmount += Math.round(kg * price);
  }
  const firstRowNo = new Map<string, number>();
  rows.forEach((line, index) => { if (!firstRowNo.has(weighGroupKey(line))) firstRowNo.set(weighGroupKey(line), index + 1); });
  const approx = (exact: boolean) => (exact ? "" : "≈ ");

  return (
    <div className="@container space-y-2">
      <h4 className="text-sm font-bold text-gray-900 dark:text-white">{t("slIssueTableTitle", { count: rows.length })}</h4>
      <div className="rounded-[10px] border border-gray-300 dark:border-gray-700">
        <div className={`hidden rounded-t-[10px] border-b border-gray-300 bg-gray-100 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300 @4xl:grid ${GRID}`}>
          <span className={`${CELL} px-2 py-2.5 text-center`}>{t("slCartNo")}</span>
          <span className={`${CELL} px-3 py-2.5`}>{t("slColProductType")}</span>
          <span className={`${CELL} px-3 py-2.5`}>{t("slIssueColLot")}</span>
          <span className={`${CELL} px-3 py-2.5 text-right`}>{t("slIssueColAvail")}</span>
          <span className={`${CELL} px-3 py-2.5 text-right`}>{t("slIssueColCartons")} {canCreate && <span className="text-error-500">*</span>}</span>
          <span className={`${CELL} px-3 py-2.5 text-right`}>{t("dpUnitPricePerKg")}</span>
          <span className={`${CELL} px-3 py-2.5 text-right`}>{t("slIssueColKg")}</span>
          <span className="px-3 py-2.5 text-right">{t("slIssueColAmount")}</span>
        </div>

        {rows.map((line, index) => {
          const no = index + 1;
          const prev = rows[index - 1];
          const sameType = Boolean(prev && stockTypeKey(typeName(prev)) === stockTypeKey(typeName(line)));
          const key = weighGroupKey(line);
          const bad = cartonBad(line);
          const { kg, exact } = kgOfLine(line);
          const price = priceOf(prices[line.id_dong]);
          const lotText = [line.ten_kho || line.id_kho, line.ma_hop_dong_lo, line.ma_container_lo].filter(Boolean).join(" - ");
          // Gợi ý kg cả nhóm cân (dòng đầu nhóm) theo thùng đang nhập + kg hệ thống.
          const groupEstimate = rows.filter((item) => weighGroupKey(item) === key).reduce((sum, item) => sum + (estimateOf(item) ?? 0), 0);
          return (
            <div key={line.id_dong} className={`grid grid-cols-2 gap-2 p-3 @4xl:gap-0 @4xl:p-0 ${GRID} ${index ? `border-t ${sameType ? "border-gray-100 dark:border-gray-800/60" : "border-gray-200 dark:border-gray-800"}` : ""}`}>
              <span className={`${CELL} col-span-2 flex items-center text-xs font-semibold text-gray-500 @4xl:col-span-1 @4xl:justify-center @4xl:text-[13px] @4xl:font-normal`}>
                <span className="@4xl:hidden">{t("slCartRowNo", { number: no })}</span><span className="hidden @4xl:inline">{no}</span>
              </span>
              <span className={`${CELL} col-span-2 flex min-w-0 items-center break-words text-sm @4xl:col-span-1 @4xl:px-3 ${sameType ? "text-[13px] text-gray-400" : "font-semibold text-gray-900 dark:text-white"}`}>
                {sameType ? t("slCartSameType") : typeName(line) || "—"}
              </span>
              <span className={`${CELL} col-span-2 flex min-w-0 items-center text-sm text-gray-700 dark:text-gray-300 @4xl:col-span-1 @4xl:px-3`} title={line.sku || undefined}>
                <span className="min-w-0 break-words @4xl:truncate">{lotText || "—"}</span>
              </span>
              <span className={`${CELL} col-span-2 flex items-center whitespace-nowrap text-sm tabular-nums text-gray-700 dark:text-gray-300 @4xl:col-span-1 @4xl:justify-end @4xl:px-3`}>
                <span className="mr-1 text-xs text-gray-400 @4xl:hidden">{t("slIssueColAvail")}:</span>{formatNumber(line.so_thung_kha_dung ?? 0)} {t("slCartonsShort")}
              </span>

              <label className={`${CELL} block min-w-0 @4xl:px-2 @4xl:py-1.5`}>
                <span className="mb-0.5 block text-[11px] font-semibold text-gray-500 @4xl:sr-only">{t("slIssueColCartons")} {no}</span>
                {open(line) && editable
                  ? <input value={cartons[line.id_dong] ?? ""} inputMode="numeric" disabled={busy} placeholder={`≤ ${formatNumber(line.so_thung_kha_dung ?? 0)}`} aria-invalid={bad}
                      onChange={(event) => onCartonsChange(line.id_dong, event.target.value)}
                      className={`${FIELD} ${bad ? "border-error-400 bg-error-50 dark:bg-error-500/10" : "border-gray-200 dark:border-gray-700"}`} />
                  : <span className="flex h-[38px] items-center justify-end px-2.5 text-sm font-semibold tabular-nums text-gray-900 dark:text-white">{formatNumber(line.so_thung)}</span>}
              </label>

              <label className={`${CELL} block min-w-0 @4xl:px-2 @4xl:py-1.5`}>
                <span className="mb-0.5 block text-[11px] font-semibold text-gray-500 @4xl:sr-only">{t("dpUnitPricePerKg")} {no}</span>
                {onPriceChange && editable
                  ? <input value={prices[line.id_dong] ?? ""} inputMode="decimal" disabled={busy} placeholder={t("dpUnitPricePerKg")} aria-invalid={price === null}
                      onChange={(event) => onPriceChange(line.id_dong, event.target.value)}
                      className={`${FIELD} ${price === null ? "border-error-300 bg-error-50 dark:border-error-500/40 dark:bg-error-500/10" : "border-gray-200 dark:border-gray-700"}`} />
                  : <span className="flex h-[38px] items-center justify-end px-2.5 text-sm tabular-nums text-gray-900 dark:text-white">{price === null ? "—" : formatNumber(price)}</span>}
              </label>

              <label className={`${CELL} block min-w-0 @4xl:px-2 @4xl:py-1.5`}>
                <span className="mb-0.5 block text-[11px] font-semibold text-gray-500 @4xl:sr-only">{t("slWeightInput", { name: typeName(line) })}</span>
                {weigh.isFirst(line)
                  ? <input value={weigh.value(key)} inputMode="decimal" disabled={!weigh.canSave || busy}
                      placeholder={groupEstimate > 0 ? t("slIssueKgEstimate", { kg: formatNumber(Math.round(groupEstimate)) }) : "kg"}
                      onChange={(event) => weigh.change(key, event.target.value)}
                      onBlur={() => weigh.commit(key)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                      className={`${FIELD} border-gray-200 dark:border-gray-700`} />
                  : <span className="flex h-[38px] items-center px-1 text-xs text-gray-400">{t("slIssueWeighShared", { number: firstRowNo.get(key) ?? 1 })}</span>}
              </label>

              <span className="col-span-2 flex flex-col items-end justify-center text-right @4xl:col-span-1 @4xl:px-3 @4xl:py-1">
                <span className={`text-sm tabular-nums ${exact ? "text-gray-800 dark:text-gray-200" : "text-gray-500 dark:text-gray-400"}`}>
                  <span className="mr-1 text-xs text-gray-400 @4xl:hidden">{t("slIssueColAmount")}:</span>
                  {kg !== null && price !== null ? `${approx(exact)}${formatNumber(Math.round(kg * price))}` : "—"}
                </span>
                <span className="text-[11px] text-gray-400">
                  {price === null ? t("slNoPrice") : kg === null ? t("slIssueNotWeighed") : exact ? t("slIssueAmountNote", { kg: formatNumber(Math.round(kg * 10) / 10), price: formatNumber(price) }) : t("slIssueNotWeighed")}
                </span>
              </span>
            </div>
          );
        })}

        <div className={`grid grid-cols-2 gap-2 rounded-b-[10px] border-t border-gray-300 bg-gray-50 p-3 text-sm font-semibold tabular-nums text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white @4xl:gap-0 @4xl:p-0 ${GRID}`}>
          <span className={`${CELL} col-span-2 @4xl:col-span-4 @4xl:px-3 @4xl:py-2.5 @4xl:text-right`}>{t("slIssueTotal")}</span>
          <span className={`${CELL} @4xl:px-4 @4xl:py-2.5 @4xl:text-right`}><span className="mr-1 text-xs font-normal text-gray-400 @4xl:hidden">{t("slIssueColCartons")}:</span>{formatNumber(totalCartons)}</span>
          <span className={`${CELL} hidden @4xl:block`} />
          <span className={`${CELL} text-right @4xl:px-4 @4xl:py-2.5`}><span className="mr-1 text-xs font-normal text-gray-400 @4xl:hidden">{t("slIssueColKg")}:</span>{totalKg ? `${approx(totalExact)}${formatNumber(Math.round(totalKg))}` : "—"}</span>
          <span className="col-span-2 text-right @4xl:col-span-1 @4xl:px-3 @4xl:py-2.5">{totalAmount ? `${approx(totalExact)}${formatNumber(totalAmount)} đ` : "—"}</span>
        </div>
      </div>

      {(cartonError || weigh.invalid) && <p className="text-xs text-error-600">{t(cartonError ? "slCartonsInvalid" : "slWeightInvalid")}</p>}
    </div>
  );
}
