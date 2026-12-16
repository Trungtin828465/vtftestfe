"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import SupplierPicker from "@/components/shipment/SupplierPicker";
import { useLanguage } from "@/context/LanguageContext";
import { getNextDomesticNumber, type DomesticPurchaseOptions, type DomesticSupplierOption } from "@/services/domesticPurchaseApi";
import type { SupplierRecord } from "@/types/postgresShipment";
import {
  autoDomesticCode, emptyLine, formatNumber, lineAmount, parseNumberInput, supplierContractGaps, type DomesticDraft, type DomesticDraftError, type DomesticLineDraft,
} from "@/utils/domesticPurchase";

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const LABEL = "block min-w-0 text-sm font-medium text-gray-700 dark:text-gray-300";
const SECTION = "rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02] sm:p-5";
const PAPER = "rounded-2xl border border-gray-200 bg-white p-4 text-gray-800 dark:border-gray-800 dark:bg-white/[0.02] dark:text-gray-200 sm:p-6 lg:p-8";
const ARTICLE = "mt-6 text-sm font-bold uppercase text-gray-900 dark:text-white";
// Lưới dòng hàng từ xl (một dòng một hàng như bảng Điều II của hợp đồng): STT · tên · thùng (+ đơn vị) · kg · [đơn giá] · quy cách · xuất xứ · [thành tiền] · xoá.
const LINE_GRID_AMOUNTS = "xl:grid-cols-[2rem_minmax(0,2.2fr)_9rem_6rem_7rem_minmax(0,1fr)_minmax(0,0.9fr)_8rem_2.25rem]";
const LINE_GRID_PLAIN = "xl:grid-cols-[2rem_minmax(0,2.2fr)_9rem_6rem_minmax(0,1fr)_minmax(0,0.9fr)_2.25rem]";

/**
 * Form đơn mua trong nước (tạo / sửa) trình bày như HỢP ĐỒNG MUA BÁN của công ty (người dùng chốt 03/12/2026): người dùng điền dữ liệu vào đúng chỗ
 * trên mẫu (số, ngày, bên bán, bảng hàng Điều II); hệ thống lưu dữ liệu, rồi điền vào file Word (trang chi tiết › Hợp đồng mua) để người dùng sửa
 * điều khoản, ký và upload lại. Bên bán = nhà cung cấp loại Trong nước, thông tin pháp lý lấy từ danh mục (chỉ đọc ở đây); bên mua = Vạn Tín (cố
 * định trong mẫu). Hoá đơn VAT để riêng bên dưới (không thuộc hợp đồng).
 * contractLocked (đã có hợp đồng ký): khoá phần hợp đồng, chỉ sửa hoá đơn VAT. canSeeSupplier = quyền supplierContact (hiện thông tin bên bán).
 * Dòng hàng: dưới xl mỗi dòng một thẻ có nhãn từng ô; từ xl mỗi dòng một hàng ngang có tiêu đề cột như bảng trong hợp đồng.
 */
export default function DomesticPurchaseForm({ value, onChange, options, showAmounts, canSeeSupplier, isNew, disabled = false, contractLocked = false }: {
  value: DomesticDraft;
  onChange: (next: DomesticDraft) => void;
  options: DomesticPurchaseOptions;
  showAmounts: boolean;
  canSeeSupplier: boolean;
  isNew: boolean;
  disabled?: boolean;
  contractLocked?: boolean;
}) {
  const { t } = useLanguage();
  const locked = disabled || contractLocked;
  const set = (patch: Partial<DomesticDraft>) => onChange({ ...value, ...patch });
  const setLine = (key: string, patch: Partial<DomesticLineDraft>) => set({ lines: value.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) });
  const removeLine = (key: string) => {
    const lines = value.lines.filter((line) => line.key !== key);
    set({ lines: lines.length ? lines : [emptyLine()] });
  };
  const total = value.lines.reduce((sum, line) => sum + (lineAmount(line) || 0), 0);
  const sumOf = (field: "so_kg" | "so_kien") => value.lines.reduce((sum, line) => {
    const number = parseNumberInput(line[field]);
    return sum + (number !== null && !Number.isNaN(number) ? number : 0);
  }, 0);
  const lineGrid = showAmounts ? LINE_GRID_AMOUNTS : LINE_GRID_PLAIN;
  const supplier = options.suppliers.find((item) => item.id_ncc === value.id_ncc) || null;
  // Tạo đơn: số tự cấp NNN/HĐMH-VTF (người dùng chốt 07/12/2026) — ô để trống thì BE cấp số tiếp theo lúc lưu; ô hiện số dự kiến, gõ số NCC gửi vẫn được.
  const [nextNumber, setNextNumber] = useState<number | null>(null);
  useEffect(() => {
    if (!isNew) return;
    let alive = true;
    getNextDomesticNumber().then((data) => { if (alive) setNextNumber(data.so); }).catch(() => {});
    return () => { alive = false; };
  }, [isNew]);
  const autoCode = nextNumber ? autoDomesticCode(nextNumber) : "";

  return (
    <div className="space-y-5">
      {contractLocked && (
        <p className="rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300">{t("dpContractLockedEdit")}</p>
      )}

      <section className={PAPER}>
        <div className="text-center">
          <p className="text-xs font-bold uppercase sm:text-sm">{t("dpContractNation")}</p>
          <p className="text-xs font-semibold sm:text-sm">{t("dpContractMotto")}</p>
          <h2 className="mt-4 text-lg font-bold uppercase text-gray-900 dark:text-white sm:text-xl">{t("dpContractTitle")}</h2>
          <p className="text-sm italic text-gray-500 dark:text-gray-400">{t("dpContractSubject")}</p>
          <label className="mx-auto mt-3 flex w-full max-w-sm flex-col gap-1 text-left text-sm font-semibold sm:flex-row sm:items-center sm:gap-2">
            <span className="shrink-0">{t("dpContractNoLabel")}{!isNew && <span className="text-error-500"> *</span>}</span>
            <input value={value.ma_hop_dong} onChange={(event) => set({ ma_hop_dong: event.target.value.toUpperCase() })} disabled={disabled || !isNew} maxLength={100} placeholder={isNew && autoCode ? t("dpAutoCodePlaceholder", { code: autoCode }) : t("dpContractNoPlaceholder")} aria-label={t("dpContractNo")} className={INPUT} />
          </label>
          {isNew && <p className="mt-1 text-xs text-gray-400">{t("dpContractNoHint")}</p>}
        </div>

        <div className="mt-5 flex flex-col gap-2 text-sm font-semibold sm:flex-row sm:flex-wrap sm:items-center">
          <span>{t("dpContractTodayPrefix")} <span className="text-error-500">*</span></span>
          <input type="date" value={value.ngay_hop_dong} onChange={(event) => set({ ngay_hop_dong: event.target.value })} disabled={locked} aria-label={t("dpContractDate")} className={`${INPUT} sm:w-44`} />
          <span className="min-w-0 font-normal">{t("dpContractTodaySuffix")}</span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-gray-100 p-3 dark:border-gray-800 sm:p-4">
            <h3 className="text-sm font-bold uppercase text-gray-900 dark:text-white">{t("dpSellerParty")} <span className="text-error-500">*</span></h3>
            <div className="mt-2">
              <SupplierPicker
                id="domestic-supplier"
                suppliers={options.suppliers as SupplierRecord[]}
                selectedId={value.id_ncc}
                disabled={locked}
                onSelect={(picked) => set({ id_ncc: picked.id_ncc })}
              />
            </div>
            {!options.suppliers.length && <p className="mt-1 text-xs text-gray-400">{t("dpNoDomesticSuppliers")}</p>}
            {supplier && (canSeeSupplier ? <SellerInfo supplier={supplier} /> : <p className="mt-2 text-xs text-gray-400">{t("dpSellerInfoHidden")}</p>)}
            {!supplier && options.suppliers.length > 0 && <p className="mt-1 text-xs text-gray-400">{t("dpDomesticSupplierHint")}</p>}
          </div>
          <div className="min-w-0 rounded-xl border border-gray-100 p-3 dark:border-gray-800 sm:p-4">
            <h3 className="text-sm font-bold uppercase text-gray-900 dark:text-white">{t("dpBuyerParty")}</h3>
            <p className="mt-2 break-words text-sm font-semibold">{t("dpBuyerName")}</p>
            <p className="mt-1 text-xs text-gray-400">{t("dpBuyerHint")}</p>
          </div>
        </div>

        <h3 className={ARTICLE}>{t("dpContractGoodsTitle")}</h3>
        <p className="mt-1 text-sm">{t("dpContractGoodsIntro")}</p>
        <p className="mt-1 text-xs text-gray-400">{t("dpLinesHint")}</p>
        <div className={`mt-3 hidden gap-2 border-b border-gray-200 px-1 pb-2 text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:border-gray-700 xl:grid ${lineGrid}`}>
          <span>#</span><span>{t("productName")}</span><span>{t("dpCartons")}</span><span>{t("dpKg")}</span>
          {showAmounts && <span>{t("dpUnitPricePerKg")}</span>}
          <span>{t("dpPacking")}</span><span>{t("dpOrigin")}</span>
          {showAmounts && <span>{t("dpAmount")}</span>}
          <span />
        </div>
        <div className="mt-3 space-y-3 xl:mt-2 xl:space-y-2">
          {value.lines.map((line, index) => {
            const amount = lineAmount(line);
            return (
              <div key={line.key} className={`grid grid-cols-2 gap-2 rounded-xl border border-gray-100 p-3 dark:border-gray-800 sm:grid-cols-4 xl:items-start xl:rounded-none xl:border-0 xl:p-0 ${lineGrid}`}>
                <span className="col-span-2 text-xs font-bold text-gray-500 sm:col-span-4 xl:col-span-1 xl:pt-2.5">
                  <span className="xl:hidden">{t("dpLineNo", { number: index + 1 })}</span><span className="hidden xl:inline">{index + 1}</span>
                </span>
                <label className="col-span-2 min-w-0 sm:col-span-4 xl:col-span-1">
                  <span className="mb-1 block text-xs text-gray-500 xl:sr-only">{t("productName")} {index + 1}</span>
                  <input value={line.ten_hang} onChange={(event) => setLine(line.key, { ten_hang: event.target.value })} disabled={locked} maxLength={255} placeholder={t("dpProductNamePlaceholder")} className={INPUT} />
                </label>
                <div className="col-span-2 min-w-0 sm:col-span-2 xl:col-span-1">
                  <span className="mb-1 block text-xs text-gray-500 xl:sr-only">{t("dpCartons")}</span>
                  <div className="flex gap-1">
                    <input value={line.so_kien} inputMode="decimal" onChange={(event) => setLine(line.key, { so_kien: event.target.value })} disabled={locked} aria-label={t("dpCartons")} className={`${INPUT} flex-1 text-right`} />
                    <input value={line.don_vi_kien} onChange={(event) => setLine(line.key, { don_vi_kien: event.target.value })} disabled={locked} maxLength={30} placeholder={t("dpPackageUnitShort")} aria-label={t("dpPackageUnit")} title={t("dpPackageUnit")} className={`${INPUT} w-16 shrink-0 px-2`} />
                  </div>
                </div>
                <NumberCell label={t("dpKg")} value={line.so_kg} disabled={locked} onChange={(next) => setLine(line.key, { so_kg: next })} />
                {showAmounts && <NumberCell label={t("dpUnitPricePerKg")} value={line.don_gia} disabled={locked} onChange={(next) => setLine(line.key, { don_gia: next })} />}
                <TextCell label={t("dpPacking")} value={line.quy_cach_dong_goi} disabled={locked} placeholder={t("dpPackingPlaceholder")} onChange={(next) => setLine(line.key, { quy_cach_dong_goi: next })} />
                <TextCell label={t("dpOrigin")} value={line.xuat_xu} disabled={locked} placeholder={t("dpOriginPlaceholder")} onChange={(next) => setLine(line.key, { xuat_xu: next })} />
                {showAmounts && <NumberCell label={t("dpAmount")} value={line.thanh_tien} disabled={locked} placeholder={amount !== null && !line.thanh_tien ? formatNumber(amount, 0) : ""} onChange={(next) => setLine(line.key, { thanh_tien: next })} />}
                <div className="col-span-2 flex justify-end sm:col-span-4 xl:col-span-1 xl:pt-0.5">
                  <button type="button" onClick={() => removeLine(line.key)} disabled={locked} aria-label={t("dpRemoveLine", { number: index + 1 })} title={t("dpRemoveLine", { number: index + 1 })} className="flex h-9 min-w-9 items-center justify-center rounded-lg border border-gray-200 px-2 text-sm text-gray-500 hover:border-error-300 hover:text-error-600 disabled:opacity-50 dark:border-gray-700">
                    <span aria-hidden="true">×</span><span className="ml-1 xl:hidden">{t("dpRemoveLineShort")}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-col gap-2 border-t border-gray-100 pt-3 dark:border-gray-800 sm:flex-row sm:items-start sm:justify-between">
          <button type="button" onClick={() => set({ lines: [...value.lines, emptyLine()] })} disabled={locked} className="min-h-9 self-start rounded-lg border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/30 dark:text-brand-300">{t("addRow")}</button>
          <p className="text-sm text-gray-600 dark:text-gray-300 sm:text-right">
            {t("dpTotalCartons")}: <b>{formatNumber(sumOf("so_kien"))}</b> · {t("dpTotalKg")}: <b>{formatNumber(sumOf("so_kg"))}</b>
          </p>
        </div>

        <h3 className={ARTICLE}>{t("dpContractValueTitle")}</h3>
        {showAmounts && <p className="mt-1 text-sm">{t("dpContractValue")}: <b>{formatNumber(total, 0)} VND</b></p>}
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t("dpContractOtherTerms")}</p>
      </section>

      <section className={SECTION}>
        <h2 className="mb-3 text-sm font-bold text-gray-900 dark:text-white">{t("dpInvoiceSection")}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className={LABEL}>
            {t("dpInvoiceNo")}
            <input value={value.so_hoa_don_vat} onChange={(event) => set({ so_hoa_don_vat: event.target.value })} disabled={disabled} maxLength={100} className={`mt-1.5 ${INPUT}`} />
          </label>
          <label className={LABEL}>
            {t("dpInvoiceDate")}
            <input type="date" value={value.ngay_hoa_don_vat} onChange={(event) => set({ ngay_hoa_don_vat: event.target.value })} disabled={disabled} className={`mt-1.5 ${INPUT}`} />
          </label>
        </div>
      </section>
    </div>
  );
}

/** Thông tin bên bán lấy từ danh mục nhà cung cấp (chỉ đọc); ô thiếu mà hợp đồng bắt buộc thì báo + đường sang danh mục để bổ sung. */
function SellerInfo({ supplier }: { supplier: DomesticSupplierOption }) {
  const { t } = useLanguage();
  const gaps = new Set(supplierContractGaps(supplier));
  const rows: Array<[string, string | null | undefined, boolean]> = [
    [t("address"), supplier.dia_chi, gaps.has("ncc_dia_chi")],
    [t("supplierTaxCode"), supplier.ma_so_thue, gaps.has("ncc_ma_so_thue")],
    [t("supplierCompanyPhone"), supplier.so_dien_thoai, false],
    [t("supplierRepresentative"), supplier.nguoi_dai_dien, gaps.has("ncc_nguoi_dai_dien")],
    [t("supplierRepresentativeTitle"), supplier.chuc_vu, false],
    [t("supplierBankAccount"), supplier.so_tai_khoan, gaps.has("ncc_tai_khoan") && !String(supplier.so_tai_khoan ?? "").trim()],
    [t("supplierBankName"), supplier.ngan_hang, gaps.has("ncc_tai_khoan") && !String(supplier.ngan_hang ?? "").trim()],
  ];
  return (
    <div className="mt-3">
      <dl className="space-y-1 text-sm">
        {rows.map(([label, text, missing]) => (
          <div key={label} className="flex min-w-0 flex-col sm:flex-row sm:gap-2">
            <dt className="shrink-0 text-gray-500 sm:w-36">{label}:</dt>
            <dd className={`min-w-0 break-words ${missing ? "font-medium text-warning-600 dark:text-warning-400" : ""}`}>{String(text ?? "").trim() || (missing ? t("dpSellerMissingValue") : "—")}</dd>
          </div>
        ))}
      </dl>
      {gaps.size > 0 && <p className="mt-2 text-xs text-gray-400">{t("dpSellerContractOnly")}</p>}
      <Link href="/master-data?catalog=suppliers" target="_blank" className="mt-2 inline-block text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">
        {gaps.size ? t("dpSellerFix") : t("dpSellerEdit")}
      </Link>
    </div>
  );
}

function NumberCell({ label, value, onChange, disabled, placeholder }: { label: string; value: string; onChange: (value: string) => void; disabled: boolean; placeholder?: string }) {
  return (
    <label className="min-w-0">
      <span className="mb-1 block text-xs text-gray-500 xl:sr-only">{label}</span>
      <input value={value} inputMode="decimal" onChange={(event) => onChange(event.target.value)} disabled={disabled} placeholder={placeholder} className={`${INPUT} text-right`} />
    </label>
  );
}

function TextCell({ label, value, onChange, disabled, placeholder }: { label: string; value: string; onChange: (value: string) => void; disabled: boolean; placeholder?: string }) {
  return (
    <label className="min-w-0 sm:col-span-2 xl:col-span-1">
      <span className="mb-1 block text-xs text-gray-500 xl:sr-only">{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} maxLength={100} placeholder={placeholder} className={INPUT} />
    </label>
  );
}

const DRAFT_COLUMN_LABEL = { so_kien: "dpCartons", so_kg: "dpKg", don_gia: "dpUnitPricePerKg", thanh_tien: "dpAmount" } as const;

/** Câu báo lỗi cho lỗi đầu tiên của form (validateDraft). */
export function draftErrorMessage(error: DomesticDraftError, t: (key: string, values?: Record<string, string | number>) => string): string {
  switch (error.field) {
    case "ma_hop_dong": return t("dpErrContractNo");
    case "ngay_hop_dong": return t("dpErrContractDate");
    case "id_ncc": return t("dpErrSupplier");
    case "lines": return t("dpErrLines");
    case "line_name": return t("dpErrLineName", { line: error.line });
    case "line_number": return t("dpErrLineNumber", { line: error.line, column: t(DRAFT_COLUMN_LABEL[error.column]) });
    default: return t("dpErrGeneric");
  }
}
