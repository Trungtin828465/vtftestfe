"use client";

import { useLanguage } from "@/context/LanguageContext";
import type { FrameworkContract } from "@/services/salesApi";
import { formatDate } from "@/utils/domesticPurchase";
import { frameworkState } from "@/utils/salesOrder";
import { usePreviewClick } from "@/components/common/FilePreviewProvider";

const TONE = {
  valid: "text-success-700 dark:text-success-400",
  expired: "text-warning-700 dark:text-warning-400",
  not_started: "text-warning-700 dark:text-warning-400",
} as const;

/**
 * Hiển thị nhỏ hợp đồng nguyên tắc của khách (người dùng chốt 04/12/2026): "HĐNT <số> · đến <ngày>" + trạng thái tại ngày `date` + link file bản ký
 * (mở tab mới). Chưa có HĐNT: hiện `emptyText` nếu truyền, không thì không hiện gì. stopPropagation để bấm link trong dòng bảng không mở dòng.
 */
export default function FrameworkContractLink({ framework, date, emptyText, className = "" }: {
  framework: FrameworkContract | null | undefined;
  date: string;
  emptyText?: string;
  className?: string;
}) {
  const { t } = useLanguage();
  const previewClick = usePreviewClick();
  const state = frameworkState(framework, date);
  if (state === "none" || !framework) {
    return emptyText ? <span className={`text-xs text-gray-400 ${className}`}>{emptyText}</span> : null;
  }
  return (
    <span className={`inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs ${className}`}>
      <span className="min-w-0 break-all text-gray-600 dark:text-gray-300">{t("fcShort", { so: framework.so_hop_dong, date: formatDate(framework.ngay_ket_thuc) })}</span>
      <span className={`font-semibold ${TONE[state]}`}>· {t(`fcState_${state}`)}</span>
      <a
        href={framework.fileUrl}
        target="_blank"
        rel="noreferrer"
        title={framework.fileName || framework.fileUrl}
        onClick={(event) => { event.stopPropagation(); previewClick([framework], 0)(event); }}
        className="font-semibold text-brand-600 hover:underline dark:text-brand-300"
      >
        {t("fcViewFile")}
      </a>
    </span>
  );
}
