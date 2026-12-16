"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import FrameworkContractLink from "@/components/sales/FrameworkContractLink";
import SalesCustomerDialog, { useCanEditCustomers } from "@/components/sales/SalesCustomerDialog";
import SalesFrameworkPicker from "@/components/sales/SalesFrameworkPicker";
import { useDocumentUploadQueue } from "@/context/DocumentUploadQueueContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { getSalesOptions, setSalesFramework, setSalesPaperKind, type SalesCustomer, type SalesOrderDetail, type SalesPaperKind } from "@/services/salesApi";
import type { ContractUpload } from "@/types/contract";
import { DOCUMENT_FILE_ACCEPT, isSupportedDocumentFile } from "@/utils/documentFile";
import { frameworkState, parseNumberInput, type SalesLineDraft } from "@/utils/salesOrder";
import { formatViDateTime } from "@/utils/warehouseFormat";
import { usePreviewClick } from "@/components/common/FilePreviewProvider";

const whenText = (iso: string) => formatViDateTime(iso);
const LABEL = "text-xs font-semibold text-gray-500 dark:text-gray-400";

/**
 * Node 1 · Đơn đặt hàng / hợp đồng mua bán — GỌN (người dùng chốt 09/12/2026):
 * - Khách hàng: chỉ tên; bấm để mở / đóng đủ thông tin + "Sửa thông tin khách" (SalesCustomerDialog, theo quyền).
 * - Một hàng: Ngày đơn (sửa chung thanh lưu của trang — `date` / `onDateChange`; đã ký / còn YCX thì khoá) · Giấy tờ: chọn Hợp đồng mua bán / Đơn đặt hàng → Soạn.
 *   Chọn Đơn đặt hàng khi khách chưa có HĐNT còn hạn tại ngày đơn → báo, không chọn. Thiếu thông tin → một dòng nhắc, Soạn tắt (BE cũng chặn).
 * - Một hàng: Bản đã ký (file) · Upload bản ký (chạy nền, loại hop_dong_ky).
 * - Loại giấy tờ LƯU VÀO ĐƠN khi bấm chọn (DEPLOY.md 8.89 — người dùng chốt 09/12/2026: hệ thống / nút upload / tên file phải biết hợp đồng mua bán hay đơn đặt hàng):
 *   nút upload ghi theo loại, BE chèn HDMB / DDH vào tên file bản ký và ghi giay_to; đã có bản ký thì khoá chọn loại (xoá bản ký mới đổi được).
 * - Đơn đặt hàng: chọn HĐNT (SalesFrameworkPicker — bản vẽ S4b người dùng duyệt 14/12/2026; lưu so_hdnt). Chưa chọn thì ① Soạn tắt + nhắc; đơn cũ đã ký mà chưa
 *   chọn giữ link HĐNT tự suy theo ngày như trước.
 */
export default function SalesPaperworkInfo({ detail, editable, locked, date, onDateChange, upload, onChanged, onCompose, onEmailCustomer, lines }: {
  detail: SalesOrderDetail;
  /** Dòng hàng đang nhập (bản nháp chung node 0 / 2) — kiểm đủ 3 ô trước khi Soạn (Soạn lưu bản nháp trước). Không có thì theo dòng đã lưu. */
  lines?: SalesLineDraft[];
  editable: boolean;
  /** Đã ký / còn YCX: BE khoá ngày. */
  locked: boolean;
  date: string;
  onDateChange: (value: string) => void;
  upload: ContractUpload;
  onChanged: () => Promise<void> | void;
  onCompose: (kind: SalesPaperKind) => void;
  /** Bước ② "Gửi khách ký" — mở hộp Gửi email khách (chuyển từ thanh công cụ vào node 1, bản vẽ S4 người dùng duyệt 12/12/2026). */
  onEmailCustomer?: () => void;
}) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const { enqueueUploadTask } = useDocumentUploadQueue();
  const previewClick = usePreviewClick();
  const canEditCustomer = useCanEditCustomers();
  const inputRef = useRef<HTMLInputElement>(null);
  const [customer, setCustomer] = useState<SalesCustomer | null>(null);
  const [showCustomer, setShowCustomer] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const kind: SalesPaperKind = detail.loai;
  const [savingKind, setSavingKind] = useState(false);
  const signed = detail.da_ky_hop_dong;

  // Khách đọc qua danh sách khách của màn Bán hàng (quyền salesOrders). Lỗi thì chỉ không hiện chi tiết khách.
  useEffect(() => {
    let alive = true;
    getSalesOptions()
      .then(({ customers }) => { if (alive) setCustomer(customers.find((item) => item.id_khach_hang === detail.id_khach_hang) || null); })
      .catch(() => {});
    return () => { alive = false; };
  }, [detail.id_khach_hang]);

  // Chọn loại = lưu vào đơn ngay. Đơn đặt hàng chỉ làm được khi khách có HĐNT còn hạn tại ngày đơn (BE cũng chặn); đã có bản ký thì không đổi.
  const pickKind = async (value: SalesPaperKind) => {
    if (savingKind || (value === kind && detail.loai_giay_to)) return;
    if (signed) { notify(t("slPaperKindSigned"), "warning"); return; }
    const anyValid = detail.hdnt_cua_khach
      ? detail.hdnt_cua_khach.some((item) => frameworkState(item, date) === "valid")
      : frameworkState(detail.hop_dong_nguyen_tac, date) === "valid";
    if (value === "don_hang" && !anyValid) {
      notify(t("slPaperNoFramework"), "warning");
      return;
    }
    setSavingKind(true);
    try {
      await setSalesPaperKind(detail.ma_hop_dong, value);
      await onChanged();
    } catch (error) {
      notify(error instanceof Error ? error.message : t("slSaveError"), "error");
    } finally {
      setSavingKind(false);
    }
  };

  // Chọn HĐNT cho đơn đặt hàng (BE so_hdnt; mã đơn có thể đổi đuôi -DDH — trang tự chuyển theo mã mới khi tải lại).
  const pickFramework = async (number: string) => {
    try {
      await setSalesFramework(detail.ma_hop_dong, number);
      await onChanged();
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : t("slSaveError"), "error");
      return false;
    }
  };
  const canChangeFramework = editable && !signed && !detail.is_deleted;

  const lineChecks = lines
    ? lines.map((line) => {
      const price = parseNumberInput(line.don_gia);
      return { sea: Boolean(line.id_chi_tiet_container), cartons: Number(parseNumberInput(line.so_thung) ?? 0), price: price === null || Number.isNaN(price) ? null : price, weighed: line.kg_can !== null && line.kg_can !== undefined };
    })
    : detail.lines.map((line) => ({ sea: Boolean(line.id_chi_tiet_container), cartons: Number(line.so_thung) || 0, price: line.don_gia ?? null, weighed: line.so_kg_can !== null && line.so_kg_can !== undefined }));
  // Thiếu thông tin để soạn loại đã chọn (cùng quy tắc BE contractMissing; đơn đặt hàng chưa ký phải chọn HĐNT — BE SALES_FRAMEWORK_REQUIRED).
  const blank = (value: string | null | undefined) => !String(value ?? "").trim();
  const missing = [
    ...(kind === "hop_dong" && customer && blank(customer.dia_chi) ? [t("address")] : []),
    ...(kind === "hop_dong" && customer && blank(customer.nguoi_dai_dien) ? [t("supplierRepresentative")] : []),
    // Mỗi dòng đủ 3 ô (người dùng chốt 15/12/2026; BE contractMissing dong_thung / dong_gia / dong_kg): tổng thùng · đơn giá · tổng số kg (kg cân).
    // Hàng trên biển bán nguyên dòng (thùng PKL, kg NET) → chỉ đơn giá.
    ...(lineChecks.some((line) => !line.sea && !(line.cartons > 0)) ? [t("slIssueColCartons")] : []),
    ...(lineChecks.some((line) => line.price === null) ? [t("dpUnitPricePerKg")] : []),
    ...(lineChecks.some((line) => !line.sea && !line.weighed) ? [t("slIssueColKg")] : []),
    ...(kind === "don_hang" && !signed && !detail.so_hdnt ? [t("slFwRequired")] : []),
  ];
  const signedFiles = detail.chung_tu.filter((file) => file.loai === "hop_dong_ky");
  const progress = detail.tien_trinh || {};

  const uploadSigned = (list: FileList | null) => {
    const selected = Array.from(list || []);
    if (inputRef.current) inputRef.current.value = "";
    if (!selected.length) return;
    const unsupported = selected.filter((file) => !isSupportedDocumentFile(file));
    if (unsupported.length) { notify(t("dpUnsupportedFiles", { files: unsupported.map((file) => file.name).join(", ") }), "warning"); return; }
    enqueueUploadTask({
      title: `${detail.ma_hop_dong} · ${t(`slPaperKind_${kind}`)}`,
      items: selected.map((file) => ({ name: file.name, size: file.size })),
      successMessage: t("slContractSignedUploaded"),
      run: async (indexes, report) => {
        await upload(
          indexes.map((index) => selected[index]),
          (position, progress) => report.progress(indexes[position], progress.loaded),
          { kind: "hop_dong_ky", onFileDone: (position) => report.done(indexes[position]), onFileFailed: (position, message) => report.fail(indexes[position], new Error(message)) },
        );
      },
      onSettled: async ({ done }) => { if (done.length) await onChanged(); },
    });
    notify(t("uploadQueuedBackground", { count: selected.length }), "info");
  };

  const rows: Array<[string, string | null | undefined]> = customer ? [
    [t("customerCompanyName"), customer.ten_cong_ty],
    [t("address"), customer.dia_chi],
    [t("supplierTaxCode"), customer.ma_so_thue],
    [t("supplierCompanyPhone"), customer.so_dien_thoai],
    [t("supplierRepresentative"), customer.nguoi_dai_dien],
    [t("supplierRepresentativeTitle"), customer.chuc_vu],
    [t("supplierBankAccount"), customer.so_tai_khoan],
    [t("supplierBankName"), customer.ngan_hang],
  ] : [];

  return (
    <div className="@container space-y-3">
      {/* Một hàng: Khách hàng (bấm xem đủ) · Ngày đơn · loại giấy tờ (bản vẽ S4). */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-x-1">
          <span className={LABEL}>{t("slCartCustomer")}:</span>
          <button type="button" onClick={() => setShowCustomer((open) => !open)} aria-expanded={showCustomer}
            className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg px-1.5 text-left text-sm font-semibold text-gray-900 hover:bg-gray-50 dark:text-white dark:hover:bg-white/[0.04]">
            <span className="min-w-0 break-words">{detail.ten_khach_hang || detail.id_khach_hang}</span>
            <span aria-hidden="true" className="shrink-0 text-gray-400">{showCustomer ? "▴" : "▾"}</span>
          </button>
        </div>
        <label className="flex items-center gap-2">
          <span className={LABEL}>{t("slCartDate")}</span>
          <input type="date" value={date} disabled={!editable || locked} onChange={(event) => onDateChange(event.target.value)}
            className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800 outline-none focus:border-brand-400 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
        </label>
        {!detail.is_deleted && (
          <div className="inline-flex rounded-lg border border-gray-200 p-0.5 dark:border-gray-700" role="radiogroup" aria-label={t("slPaperTitle")}>
            {(["hop_dong", "don_hang"] as const).map((value) => (
              <button key={value} type="button" role="radio" aria-checked={kind === value} onClick={() => void pickKind(value)}
                disabled={!editable || savingKind || (signed && kind !== value)} title={signed ? t("slPaperKindSigned") : undefined}
                className={`min-h-8 rounded-md px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${kind === value ? "bg-brand-500 text-white" : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/[0.04]"}`}>
                {t(`slPaperKind_${value}`)}
              </button>
            ))}
          </div>
        )}
      </div>
      {showCustomer && (
        <div className="rounded-lg bg-gray-50 p-3 dark:bg-white/[0.03]">
          {customer ? (
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm @xl:grid-cols-2">
              {rows.map(([label, text]) => (
                <div key={label} className="flex min-w-0 gap-2">
                  <dt className="w-28 shrink-0 text-gray-500">{label}</dt>
                  <dd className="min-w-0 break-words text-gray-800 dark:text-gray-200">{String(text ?? "").trim() || "—"}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="text-sm text-gray-400">{t("dpLoading")}</p>}
          {canEditCustomer
            ? <button type="button" onClick={() => setEditingCustomer(true)} disabled={!customer} className="mt-2 text-xs font-semibold text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-300">{t("slCustomerEdit")}</button>
            : <Link href="/master-data?catalog=customers" target="_blank" className="mt-2 inline-block text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("slCustomerEdit")}</Link>}
        </div>
      )}

      {!detail.loai_giay_to && !detail.is_deleted && <p className="text-xs text-gray-500 dark:text-gray-400">{t("slPaperKindAuto")}</p>}
      {kind === "don_hang" && (detail.so_hdnt || canChangeFramework ? (
        <SalesFrameworkPicker frameworks={detail.hdnt_cua_khach || []} chosen={detail.so_hdnt} date={date} canChange={canChangeFramework} onPick={pickFramework} />
      ) : <FrameworkContractLink framework={detail.hop_dong_nguyen_tac} date={date} emptyText={t("fcNone")} />)}
      {missing.length > 0 && <p className="text-xs font-medium text-warning-700 dark:text-warning-300">{t("slPaperMissing", { fields: missing.join(", ") })}</p>}

      {/* 3 bước làm thật (bản vẽ S4): ① Soạn → ② Gửi email khách → ③ Upload bản ký; bước chưa có bản ký viền đỏ. */}
      <div className="grid grid-cols-1 gap-2 @xl:grid-cols-3">
        <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <p className="text-[13px] font-semibold text-gray-900 dark:text-white">{t("slPaperStep1", { kind: t(`slPaperKind_${kind}`) })}</p>
          {editable && !detail.is_deleted && (
            <button type="button" onClick={() => onCompose(kind)} disabled={missing.length > 0} title={missing.length ? t("slPaperMissing", { fields: missing.join(", ") }) : undefined}
              className="mt-auto min-h-9 w-full rounded-lg border border-brand-300 px-4 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-brand-500/40 dark:text-brand-300">
              {t("slPaperCompose")}
            </button>
          )}
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <p className="text-[13px] font-semibold text-gray-900 dark:text-white">{t("slPaperStep2")}</p>
          {progress.gui_email_khach?.luc && <p className="text-xs text-gray-500 dark:text-gray-400">{t("slPaperEmailedAt", { time: whenText(progress.gui_email_khach.luc), by: progress.gui_email_khach.nguoi || "—" })}</p>}
          {editable && !detail.is_deleted && onEmailCustomer && (
            <button type="button" onClick={onEmailCustomer} className="mt-auto min-h-9 w-full rounded-lg border border-gray-200 px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]">
              ✉ {t("slEmailCustomer")}
            </button>
          )}
        </div>
        <div className={`flex min-w-0 flex-col gap-2 rounded-lg border p-3 ${signedFiles.length ? "border-gray-200 dark:border-gray-700" : "border-error-300 bg-error-50/40 dark:border-error-500/40 dark:bg-error-500/5"}`}>
          <p className="text-[13px] font-semibold text-gray-900 dark:text-white">{t("slPaperStep3")}{!signedFiles.length && <span className="font-normal text-gray-400"> — {t("slPaperSignedNone")}</span>}</p>
          {signedFiles.map((file) => (
            <span key={file.fileId} className="inline-flex min-w-0 max-w-full items-center gap-1.5">
              {/* Loại giấy tờ của bản ký (BE ghi lúc upload; file cũ chưa có thì theo loại của đơn). */}
              <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">{t(`slPaperKindShort_${file.giay_to || kind}`)}</span>
              <a href={file.fileUrl} onClick={previewClick(signedFiles, signedFiles.indexOf(file))} target="_blank" rel="noreferrer" title={file.fileName} className="min-w-0 truncate text-sm font-medium text-brand-600 hover:underline dark:text-brand-300">{file.fileName}</a>
            </span>
          ))}
          {editable && !detail.is_deleted && (
            <>
              <input ref={inputRef} type="file" multiple accept={DOCUMENT_FILE_ACCEPT} className="hidden" onChange={(event) => uploadSigned(event.target.files)} />
              {/* Bản ký đơn đặt hàng phải biết căn cứ HĐNT nào → chưa chọn HĐNT thì chưa upload (BE cũng chặn SALES_FRAMEWORK_REQUIRED). */}
              <button type="button" onClick={() => inputRef.current?.click()} disabled={kind === "don_hang" && !signed && !detail.so_hdnt}
                title={kind === "don_hang" && !signed && !detail.so_hdnt ? t("slPaperMissing", { fields: t("slFwRequired") }) : undefined}
                className="mt-auto min-h-9 w-full rounded-lg bg-brand-500 px-3 text-sm font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">⤒ {t(`slUploadSigned_${kind}`)}</button>
            </>
          )}
        </div>
      </div>

      {editingCustomer && customer && (
        <SalesCustomerDialog customerId={customer.id_khach_hang} onClose={() => setEditingCustomer(false)}
          onSaved={(saved) => { setCustomer(saved); setEditingCustomer(false); void onChanged(); }} />
      )}
    </div>
  );
}
