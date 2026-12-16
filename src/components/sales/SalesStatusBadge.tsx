"use client";

import { useLanguage } from "@/context/LanguageContext";
import type { SalesStatus } from "@/services/salesApi";

const TONE_CLASS: Record<SalesStatus, string> = {
  chua_ycx: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  thieu_yeu_cau_xuat: "bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300",
  dang_xuat: "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300",
  dang_giao: "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300",
  cho_bien_ban: "bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300",
  cho_hoa_don: "bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300",
  cho_thanh_toan: "bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300",
  hoan_thanh: "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400",
  da_huy: "bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400",
};

/** Nhãn trạng thái đơn bán (suy ra ở BE orderStatus: chưa YCX / thiếu YCX / đang xuất / đang giao / chờ biên bản / chờ hoá đơn VAT / hoàn thành / đã huỷ). */
export default function SalesStatusBadge({ status }: { status: SalesStatus }) {
  const { t } = useLanguage();
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${TONE_CLASS[status] || TONE_CLASS.chua_ycx}`}>{t(`slStatus_${status}`)}</span>;
}
