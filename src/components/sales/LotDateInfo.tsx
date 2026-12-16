"use client";

import type { SalesStockRow } from "@/services/salesApi";
import { formatLotMonth, lotDateLines, shelfLife } from "@/utils/lotExpiry";
import { formatViNumber } from "@/utils/warehouseFormat";

// Date của lô hàng bán (HSD / NSX kho báo, lấy từ kiểm kê — BE lo_hang.han_dung): dùng chung cho Bán hàng › Hàng trong kho (chi tiết sản phẩm) và giỏ hàng
// (dưới ô chọn HĐ / lô) để hai nơi ghi giống nhau. "còn x tháng" in đậm (người dùng chốt 11/12/2026).

type T = (key: string, params?: Record<string, string | number>) => string;

/** "còn 5 tháng" / "còn 12 ngày" / "hết hạn" theo HSD; không có HSD → "". */
export function lifeText(expiry: string | null, today: string, t: T): string {
  const value = shelfLife(expiry, today);
  if (!value) return "";
  if (value.kind === "expired") return t("slShelfExpired");
  return t(value.kind === "days" ? "slShelfDays" : "slShelfMonths", { n: value.value });
}

/**
 * Date của một lô, mỗi HSD một dòng { prefix, life }: prefix = "N thùng : " (chỉ khi lô nhiều HSD — số theo hệ thống, lotDateLines) + "SX 06/2025"; life = "còn 5 tháng".
 * Không có date → [{ prefix: "chưa có date", life: "" }].
 */
export function lotDates(row: Pick<SalesStockRow, "han_dung" | "so_thung_kha_dung">, today: string, t: T): Array<{ prefix: string; life: string }> {
  const lines = lotDateLines(row.han_dung, row.so_thung_kha_dung);
  if (!lines.length) return [{ prefix: t("whLotNoDate"), life: "" }];
  return lines.map((line) => {
    const cartons = lines.length > 1 && line.cartons !== null ? `${formatViNumber(line.cartons, 0)} ${t("slCartonsShort")} : ` : "";
    if (line.noDate) return { prefix: `${cartons}${t("whLotNoDate")}`, life: "" };
    const mfg = line.ngay_san_xuat ? t("slLotMfg", { date: formatLotMonth(line.ngay_san_xuat) }) : "";
    const life = lifeText(line.han_su_dung, today, t);
    return { prefix: `${cartons}${mfg}${mfg && life ? " · " : ""}` || (life ? "" : t("whLotNoDate")), life };
  });
}

/** Các dòng date của lô (prefix thường, "còn x tháng" đậm). `className` cho từng dòng. */
export default function LotDateInfo({ row, today, t, className = "" }: {
  row: Pick<SalesStockRow, "han_dung" | "so_thung_kha_dung">;
  today: string;
  t: T;
  className?: string;
}) {
  return (
    <>
      {lotDates(row, today, t).map((line, index) => (
        <span key={`${line.prefix}-${index}`} className={`text-xs text-gray-600 dark:text-gray-300 ${className}`}>
          {line.prefix}{line.life && <b className="font-bold text-gray-900 dark:text-white">{line.life}</b>}
        </span>
      ))}
    </>
  );
}
