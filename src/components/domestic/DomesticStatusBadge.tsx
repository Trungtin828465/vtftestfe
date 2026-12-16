"use client";

import { useLanguage } from "@/context/LanguageContext";
import type { DomesticStatus } from "@/utils/domesticPurchase";

const TONE_CLASS: Record<DomesticStatus, string> = {
  dang_xu_ly: "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300",
  hoan_thanh: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
  da_huy: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300",
};

/** Nhãn trạng thái đơn mua trong nước; signed = đã upload hợp đồng ký → thêm nhãn "Đã ký HĐ". */
export default function DomesticStatusBadge({ status, signed = false }: { status: DomesticStatus; signed?: boolean }) {
  const { t } = useLanguage();
  const badge = <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${TONE_CLASS[status] || TONE_CLASS.dang_xu_ly}`}>{t(`dpStatus_${status}`)}</span>;
  if (!signed) return badge;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {badge}
      <span className="inline-flex whitespace-nowrap rounded-full bg-success-50 px-2.5 py-1 text-xs font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-400">{t("dpContractSignedShort")}</span>
    </span>
  );
}
