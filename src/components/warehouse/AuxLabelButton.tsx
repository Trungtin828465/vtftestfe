"use client";

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { fetchLabelsHtml, setLabelsPrinted } from "@/services/receivingApi";
import { openHtmlTab } from "@/utils/openHtmlTab";

/**
 * Nút nhỏ "Tem phụ" ở tab Nhập kho của đơn quốc tế (người dùng chốt 18/11/2026: không làm tab riêng). Tem lấy thẳng từ hàng trong container của
 * đơn — không cần tạo yêu cầu nhập kho (người dùng chốt 25/11/2026); đơn chưa có hàng trong container → BE báo câu hướng dẫn. Bấm → tab mới
 * trang tem cả đơn: mỗi dòng hàng trong container một tem 50 × 40 mm (in số lượng lớn
 * thì công ty mang ra nhà in); Tải SVG vector (cho tiệm in) từng tem / tất cả, In, Tải PDF. Đơn huỷ → 409.
 * Người có quyền In tem phụ (auxLabelPrint): lần đầu bấm In / Tải PDF / Tải SVG trên trang tem → đánh dấu hợp đồng đã in (trang tem gọi
 * window.XNK_ON_PRINT); người khác BE dựng trang chỉ xem (không nút in / tải).
 */
export default function AuxLabelButton({ contract }: { contract: string }) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const { can } = useAuth();
  const canPrint = can("auxLabelPrint", "edit");
  const [busy, setBusy] = useState(false);

  const markPrinted = () => {
    setLabelsPrinted([contract], true)
      .then(() => notify(t("rcvLabelMarked", { contract }), "success"))
      .catch((error) => notify(error instanceof Error ? error.message : String(error), "error"));
  };

  const open = async () => {
    if (busy || !contract) return;
    setBusy(true);
    try {
      const onOpened = canPrint ? (tab: Window) => { (tab as Window & { XNK_ON_PRINT?: () => void }).XNK_ON_PRINT = markPrinted; } : undefined;
      if ((await openHtmlTab(() => fetchLabelsHtml(contract), t("rcvLabelLoading"), onOpened)) === "blocked") notify(t("prPrintBlocked"), "error");
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void open()}
      disabled={busy || !contract}
      title={t("rcvLabelHint")}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-brand-200 bg-white px-3 text-xs font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-60 dark:border-brand-500/40 dark:bg-transparent dark:text-brand-300 dark:hover:bg-brand-500/10"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.6 13.4 12 22l-9-9V4h9z" /><circle cx="7.5" cy="8.5" r="1.5" />
      </svg>
      {busy ? t("rcvLabelLoading") : t("rcvLabelButton")}
    </button>
  );
}
