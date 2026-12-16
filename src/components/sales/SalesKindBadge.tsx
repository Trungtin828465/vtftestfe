"use client";

import { useLanguage } from "@/context/LanguageContext";
import type { SalesOrderKind } from "@/services/salesApi";

/** Nhãn loại đơn bán: "Đơn hàng · HĐNT" (khách có hợp đồng nguyên tắc còn hiệu lực tại ngày đơn) / "Hợp đồng" (người dùng chốt 04/12/2026). */
export default function SalesKindBadge({ kind }: { kind: SalesOrderKind }) {
  const { t } = useLanguage();
  const order = kind === "don_hang";
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${order ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400" : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"}`}>
      {order ? t("slKindOrder") : t("slKindContract")}
    </span>
  );
}
