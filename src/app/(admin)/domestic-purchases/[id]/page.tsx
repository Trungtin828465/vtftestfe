"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import DomesticContractPanel from "@/components/domestic/DomesticContractPanel";
import DomesticDocuments from "@/components/domestic/DomesticDocuments";
import DomesticPaymentsSection from "@/components/domestic/DomesticPaymentsSection";
import DomesticPurchaseForm, { draftErrorMessage } from "@/components/domestic/DomesticPurchaseForm";
import DomesticStatusBadge from "@/components/domestic/DomesticStatusBadge";
import ProductCodeControl from "@/components/product/ProductCodeControl";
import ReceiptSlipButton from "@/components/warehouse/ReceiptSlipButton";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import {
  cancelDomesticPurchase, getDomesticPurchase, getDomesticPurchaseOptions, updateDomesticPurchase,
  type DomesticPurchaseDetail, type DomesticPurchaseOptions,
} from "@/services/domesticPurchaseApi";
import { confirmDomesticProductCode } from "@/services/productApi";
import { draftFromDetail, draftToInput, formatDate, formatNumber, validateDraft, type DomesticDraft } from "@/utils/domesticPurchase";

/** Chi tiết đơn mua trong nước (URL = số hợp đồng mã hoá): thông tin, dòng hàng (kèm mã sản phẩm công ty, xác nhận ngay trên dòng),
 *  hợp đồng mua (tải Word / upload bản ký — DomesticContractPanel), chứng từ (một thư mục Drive); sửa / huỷ theo domesticPurchases:edit.
 *  Đã có hợp đồng ký: form sửa khoá phần hợp đồng, chỉ sửa hoá đơn VAT. Một trang, không chia tab. */
export default function DomesticPurchaseDetailPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { notify } = useSystemNotification();
  const { confirm } = useSystemConfirm();
  const params = useParams<{ id: string }>();
  const code = useMemo(() => {
    const raw = String(params?.id || "");
    try { return decodeURIComponent(raw); } catch { return raw; }
  }, [params]);
  const canView = can("domesticPurchases");
  const canEdit = can("domesticPurchases", "edit");
  const showAmounts = can("purchaseAmounts");
  const canSeeSupplier = can("supplierContact");
  const [detail, setDetail] = useState<DomesticPurchaseDetail | null>(null);
  const [options, setOptions] = useState<DomesticPurchaseOptions | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DomesticDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    try {
      setDetail(await getDomesticPurchase(code));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t("dpLoadError"));
    }
  }, [code, t]);

  useEffect(() => {
    if (canView && code) void load();
  }, [canView, code, load]);

  const original = useMemo(() => (detail ? draftFromDetail(detail) : null), [detail]);
  const dirty = editing && draft !== null && JSON.stringify(draft) !== JSON.stringify(original);
  const confirmLeave = useCallback(() => confirm({ title: t("dpLeaveTitle"), message: t("dpLeaveMessage"), confirmText: t("dpLeaveConfirm"), tone: "danger" }), [confirm, t]);
  useLeaveGuard(dirty && !saving, confirmLeave);

  const startEdit = async () => {
    if (!detail) return;
    try {
      if (!options) setOptions(await getDomesticPurchaseOptions());
      setDraft(draftFromDetail(detail));
      setEditing(true);
    } catch (optionsError) {
      notify(optionsError instanceof Error ? optionsError.message : t("dpLoadError"), "error");
    }
  };

  const stopEdit = async () => {
    if (dirty && !(await confirmLeave())) return;
    setEditing(false);
    setDraft(null);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail || !draft || saving) return;
    const locked = Boolean(detail.hop_dong?.da_ky ?? detail.da_ky_hop_dong);
    const draftError = validateDraft(draft, showAmounts, locked);
    if (draftError) {
      notify(draftErrorMessage(draftError, t), "warning");
      return;
    }
    setSaving(true);
    try {
      setDetail(await updateDomesticPurchase(detail.ma_hop_dong, draftToInput(draft, showAmounts, false, locked)));
      notify(t("dpSaved"), "success");
      setEditing(false);
      setDraft(null);
    } catch (saveError) {
      notify(saveError instanceof Error ? saveError.message : t("dpSaveError"), "error");
    } finally {
      setSaving(false);
    }
  };

  const cancelOrder = async () => {
    if (!detail || cancelling) return;
    const approved = await confirm({ title: t("dpCancelTitle"), message: t("dpCancelMessage", { contract: detail.ma_hop_dong }), confirmText: t("dpCancelConfirm"), tone: "danger" });
    if (!approved) return;
    setCancelling(true);
    try {
      await cancelDomesticPurchase(detail.ma_hop_dong);
      notify(t("dpCancelled"), "success");
      await load();
    } catch (cancelError) {
      notify(cancelError instanceof Error ? cancelError.message : t("dpSaveError"), "error");
    } finally {
      setCancelling(false);
    }
  };

  if (!canView) {
    return <div className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">{t("dpNoPermission")}</div>;
  }
  if (error && !detail) {
    return (
      <div className="space-y-3">
        <Link href="/domestic-purchases" className="text-sm text-brand-600 hover:underline dark:text-brand-300">← {t("domesticPurchases")}</Link>
        <p className="rounded-2xl border border-error-200 bg-error-50 p-4 text-sm text-error-700">{error} <button type="button" onClick={() => void load()} className="ml-2 font-semibold underline">{t("dpRetry")}</button></p>
      </div>
    );
  }
  if (!detail) return <p className="text-sm text-gray-500">{t("dpLoading")}</p>;

  const editable = canEdit && !detail.is_deleted;
  const contractSigned = Boolean(detail.hop_dong?.da_ky ?? detail.da_ky_hop_dong);
  const info: Array<[string, string]> = [
    [t("dpContractDate"), formatDate(detail.ngay_hop_dong)],
    [t("supplier"), detail.ten_ncc || detail.id_ncc],
    [t("dpInvoiceNo"), detail.so_hoa_don_vat || "—"],
    [t("dpInvoiceDate"), formatDate(detail.ngay_hoa_don_vat) || "—"],
  ];
  const totalKg = detail.lines.reduce((sum, line) => sum + (line.so_kg || 0), 0);
  const productCodeOf = (line: (typeof detail.lines)[number]) => (
    <ProductCodeControl
      value={line}
      lineName={line.ten_hang}
      canEdit={editable && line.id_chi_tiet !== null}
      onConfirm={(choice) => confirmDomesticProductCode(line.id_chi_tiet as number, choice)}
      onSaved={load}
    />
  );

  return (
    <form onSubmit={(event) => void save(event)} className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href="/domestic-purchases" className="text-sm text-brand-600 hover:underline dark:text-brand-300">← {t("domesticPurchases")}</Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 break-all text-lg font-semibold text-gray-800 dark:text-white/90 sm:text-xl md:text-2xl">{detail.ma_hop_dong}</h1>
            <DomesticStatusBadge status={detail.trang_thai} signed={contractSigned} />
            {/* Phiếu nhập kho của đơn (mỗi đơn một phiếu): tạo → xác nhận. */}
            {!detail.is_deleted && !editing && <ReceiptSlipButton target={{ contract: detail.ma_hop_dong, label: `${t("whSlipContract")} ${detail.ma_hop_dong}` }} />}
          </div>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            {editing ? (
              <>
                <button type="button" onClick={() => void stopEdit()} disabled={saving} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
                <button type="submit" disabled={saving} className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60">{saving ? t("dpSaving") : t("save")}</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => void cancelOrder()} disabled={cancelling} className="rounded-xl border border-error-200 px-4 py-2.5 text-sm font-semibold text-error-600 hover:bg-error-50 disabled:opacity-60">{t("dpCancelOrder")}</button>
                <button type="button" onClick={() => void startEdit()} className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600">{t("edit")}</button>
              </>
            )}
          </div>
        )}
      </div>

      {editing && draft && options ? (
        <DomesticPurchaseForm value={draft} onChange={setDraft} options={options} showAmounts={showAmounts} canSeeSupplier={canSeeSupplier} isNew={false} disabled={saving} contractLocked={contractSigned} />
      ) : (
        <>
          <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02] sm:p-5">
            <h2 className="mb-3 text-sm font-bold text-gray-900 dark:text-white">{t("dpOrderInfo")}</h2>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
              {info.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-gray-500">{label}</dt>
                  <dd className="break-words text-sm font-medium text-gray-800 dark:text-gray-200">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.02]">
            <h2 className="px-4 pt-4 text-sm font-bold text-gray-900 dark:text-white sm:px-5">{t("dpLines")}</h2>
            <ul className="divide-y divide-gray-100 dark:divide-gray-800 md:hidden">
              {detail.lines.map((line, index) => (
                <li key={line.id_chi_tiet ?? index} className="space-y-1 p-4">
                  <p className="break-words text-sm font-semibold text-gray-900 dark:text-white">{index + 1}. {line.ten_hang}</p>
                  <p className="text-xs text-gray-500">
                    {[line.so_kien != null ? `${formatNumber(line.so_kien)} ${line.don_vi_kien || ""}`.trim() : "", line.so_kg != null ? `${formatNumber(line.so_kg)} kg` : ""].filter(Boolean).join(" · ") || "—"}
                    {showAmounts && line.thanh_tien != null ? ` · ${formatNumber(line.thanh_tien, 0)} đ` : ""}
                  </p>
                  {(line.quy_cach_dong_goi || line.xuat_xu) && (
                    <p className="break-words text-xs text-gray-500">{[line.quy_cach_dong_goi, line.xuat_xu].filter(Boolean).join(" · ")}</p>
                  )}
                  <div className="pt-1">{productCodeOf(line)}</div>
                </li>
              ))}
            </ul>
            <div className="custom-scrollbar mt-3 hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1100px] table-fixed text-left">
                <thead className="bg-gray-50 text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:bg-gray-900/50 dark:text-gray-400">
                  <tr>
                    <th className="w-10 px-4 py-3">#</th>
                    <th className="px-4 py-3">{t("productName")}</th>
                    <th className="w-[20%] px-4 py-3">{t("productCodeLabel")}</th>
                    <th className="w-[10%] px-4 py-3 text-right">{t("dpCartons")}</th>
                    <th className="w-[9%] px-4 py-3 text-right">{t("dpKg")}</th>
                    {showAmounts && <th className="w-[10%] px-4 py-3 text-right">{t("dpUnitPricePerKg")}</th>}
                    <th className="w-[11%] px-4 py-3">{t("dpPacking")}</th>
                    <th className="w-[9%] px-4 py-3">{t("dpOrigin")}</th>
                    {showAmounts && <th className="w-[12%] px-4 py-3 text-right">{t("dpAmount")}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
                  {detail.lines.map((line, index) => (
                    <tr key={line.id_chi_tiet ?? index} className="align-top">
                      <td className="px-4 py-3 text-xs font-bold text-gray-500">{index + 1}</td>
                      <td className="break-words px-4 py-3 text-gray-800 dark:text-gray-200">{line.ten_hang}</td>
                      <td className="px-4 py-3">{productCodeOf(line)}</td>
                      <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{line.so_kien != null ? `${formatNumber(line.so_kien)} ${line.don_vi_kien || ""}` : "—"}</td>
                      <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{line.so_kg != null ? formatNumber(line.so_kg) : "—"}</td>
                      {showAmounts && <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{line.don_gia != null ? formatNumber(line.don_gia, 2) : "—"}</td>}
                      <td className="break-words px-4 py-3 text-gray-700 dark:text-gray-300">{line.quy_cach_dong_goi || "—"}</td>
                      <td className="break-words px-4 py-3 text-gray-700 dark:text-gray-300">{line.xuat_xu || "—"}</td>
                      {showAmounts && <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{line.thanh_tien != null ? formatNumber(line.thanh_tien, 0) : "—"}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-gray-100 px-4 py-3 text-right text-sm text-gray-600 dark:border-gray-800 dark:text-gray-300 sm:px-5">
              {t("dpTotalKg")}: <b>{formatNumber(totalKg)}</b>
              {showAmounts && detail.tong_tien != null && <> · {t("dpTotalAmount")}: <b>{formatNumber(detail.tong_tien, 0)} đ</b></>}
            </p>
          </section>
        </>
      )}

      {!editing && <DomesticContractPanel detail={detail} canEdit={editable} onChanged={load} />}

      {!editing && <DomesticPaymentsSection detail={detail} showAmounts={showAmounts} />}

      <DomesticDocuments orderCode={detail.ma_hop_dong} files={detail.chung_tu} folderUrl={detail.link_drive} canEdit={editable && !editing} onChanged={load} />
    </form>
  );
}
