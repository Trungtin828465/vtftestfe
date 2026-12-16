"use client";

import { useMemo, useState } from "react";
import PaginationControls from "@/components/common/PaginationControls";
import { useLanguage } from "@/context/LanguageContext";
import type { SalesOrderSummary } from "@/services/salesApi";
import { formatDate, formatNumber } from "@/utils/domesticPurchase";
import { paginateItems } from "@/utils/pagination";
import { orderStepProgress } from "@/utils/salesOrder";

/**
 * Tab Bán hàng › Đơn bán theo bản vẽ P3 (người dùng chọn 12/12/2026 — thay bản V3 danh sách + xem nhanh): bảng trơn, mỗi đơn một dòng
 * Số đơn · Ngày · Khách hàng · Hàng hoá (tên các loại sản phẩm — BE `ten_hang`) · Số thùng · Giá trị · Trạng thái. Trạng thái ghi chữ
 * "Còn thiếu: Xuất kho, Giao hàng, VAT" + "Đã xong x/y bước" + thanh mỏng (node 0 giỏ hàng luôn xong nên không tính — `orderStepProgress`).
 * Trên bảng chỉ ô tìm + ô chọn Đang làm (mặc định) / Xong / Huỷ / Tất cả. Bấm dòng mở trang đơn. Điện thoại (dưới md) mỗi đơn một thẻ.
 */

type Group = "active" | "done" | "cancelled" | "all";
const GROUPS: Group[] = ["active", "done", "cancelled", "all"];
const fold = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().trim();
const groupOf = (row: SalesOrderSummary): Group => (row.is_deleted || row.trang_thai === "da_huy" ? "cancelled" : row.trang_thai === "hoan_thanh" ? "done" : "active");
const goodsOf = (row: SalesOrderSummary) => (row.ten_hang?.length ? row.ten_hang : row.ten_hang_dau ? [row.ten_hang_dau] : []).join(", ");

/** Cột Trạng thái: còn thiếu bước nào (chữ đỏ) + đã xong x/y + thanh tiến độ. */
function OrderSteps({ row }: { row: SalesOrderSummary }) {
  const { t } = useLanguage();
  if (groupOf(row) === "cancelled") return <span className="text-sm text-gray-400">{t("slStatus_da_huy")}</span>;
  const { done, total, missing } = orderStepProgress(row.quy_trinh);
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <span className="block min-w-0">
      {missing.length ? (
        <span className="block text-sm text-gray-700 dark:text-gray-300">
          {t("slListMissing")} <span className="text-error-600 dark:text-error-400">{missing.map((key) => t(`slListStep_${key}`)).join(", ")}</span>
        </span>
      ) : (
        <span className="block text-sm text-success-600 dark:text-success-400">{t("slListAllDone")}</span>
      )}
      <span className="block text-xs text-gray-400">{t("slListDoneOf", { done, total })}</span>
      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700" aria-hidden="true">
        <span className="block h-1 rounded-full bg-success-500" style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

export default function SalesOrderList({ orders, onOpen }: { orders: SalesOrderSummary[] | null; onOpen: (code: string) => void }) {
  const { t } = useLanguage();
  const [keyword, setKeyword] = useState("");
  const [group, setGroup] = useState<Group>("active");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const searched = useMemo(() => {
    const key = fold(keyword);
    return (orders || []).filter((row) => !key || [row.ma_hop_dong, row.ten_khach_hang, goodsOf(row)].some((value) => fold(value).includes(key)));
  }, [orders, keyword]);
  const counts = useMemo(() => {
    const result: Record<Group, number> = { all: searched.length, active: 0, done: 0, cancelled: 0 };
    for (const row of searched) result[groupOf(row)] += 1;
    return result;
  }, [searched]);

  if (!orders) return <p className="text-sm text-gray-500">{t("dpLoading")}</p>;

  const filtered = group === "all" ? searched : searched.filter((row) => groupOf(row) === group);
  const paged = paginateItems(filtered, page, pageSize);
  const value = (row: SalesOrderSummary) => (row.tong_tien != null ? formatNumber(row.tong_tien, 0) : "—");
  const customer = (row: SalesOrderSummary) => row.ten_khach_hang || row.id_khach_hang;
  const codeClass = (row: SalesOrderSummary) => `break-all text-left text-sm font-semibold text-brand-600 hover:underline dark:text-brand-300 ${row.is_deleted ? "line-through" : ""}`;

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={keyword} onChange={(event) => { setKeyword(event.target.value); setPage(1); }} placeholder={t("slOrderSearch")} aria-label={t("slOrderSearch")}
          className="h-10 w-full min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
        <select value={group} onChange={(event) => { setGroup(event.target.value as Group); setPage(1); }} aria-label={t("slStatus")}
          className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white sm:w-44">
          {GROUPS.map((key) => <option key={key} value={key}>{t(`slOrderGroup_${key}`)} ({counts[key]})</option>)}
        </select>
      </div>

      {!filtered.length ? (
        <p className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400 dark:border-gray-700">{orders.length ? t("slOrderNoMatch") : t("slOrderEmpty")}</p>
      ) : (
        <>
          {/* Điện thoại: mỗi đơn một thẻ */}
          <ul className="space-y-2 md:hidden">
            {paged.items.map((row) => (
              <li key={row.ma_hop_dong}>
                <button type="button" onClick={() => onOpen(row.ma_hop_dong)}
                  className={`block w-full min-w-0 space-y-1.5 rounded-xl border border-gray-200 bg-white p-3 text-left hover:bg-gray-50 dark:border-gray-800 dark:bg-white/[0.02] dark:hover:bg-white/[0.04] ${row.is_deleted ? "opacity-60" : ""}`}>
                  <span className="flex min-w-0 items-start justify-between gap-2">
                    <span className={codeClass(row)}>{row.ma_hop_dong}</span>
                    <span className="shrink-0 text-xs text-gray-400">{formatDate(row.ngay_hop_dong)}</span>
                  </span>
                  <span className="block break-words text-sm text-gray-800 dark:text-gray-200">{customer(row)}</span>
                  <span className="block break-words text-sm text-gray-600 dark:text-gray-400">{goodsOf(row) || "—"}</span>
                  <span className="block text-sm tabular-nums text-gray-700 dark:text-gray-300">{formatNumber(row.tong_thung || 0)} {t("slCartonsShort")} · {value(row)} đ</span>
                  <OrderSteps row={row} />
                </button>
              </li>
            ))}
          </ul>

          {/* Từ tablet: bảng */}
          <div className="hidden overflow-x-auto rounded-xl border border-gray-200 bg-white custom-scrollbar dark:border-gray-800 dark:bg-white/[0.02] md:block">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-600 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-300">
                <tr>
                  <th className="px-3 py-2.5">{t("slListColCode")}</th>
                  <th className="px-3 py-2.5">{t("slListColDate")}</th>
                  <th className="px-3 py-2.5">{t("slListColCustomer")}</th>
                  <th className="px-3 py-2.5">{t("slListColGoods")}</th>
                  <th className="px-3 py-2.5 text-right">{t("slListColCartons")}</th>
                  <th className="px-3 py-2.5 text-right">{t("slListColValue")}</th>
                  <th className="w-[17rem] px-3 py-2.5">{t("slStatus")}</th>
                </tr>
              </thead>
              <tbody>
                {paged.items.map((row) => (
                  <tr key={row.ma_hop_dong} onClick={() => onOpen(row.ma_hop_dong)}
                    className={`cursor-pointer border-t border-gray-100 align-top first:border-t-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-white/[0.03] ${row.is_deleted ? "opacity-60" : ""}`}>
                    <td className="px-3 py-2.5">
                      <button type="button" onClick={(event) => { event.stopPropagation(); onOpen(row.ma_hop_dong); }} className={codeClass(row)}>{row.ma_hop_dong}</button>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-gray-700 dark:text-gray-300">{formatDate(row.ngay_hop_dong)}</td>
                    <td className="break-words px-3 py-2.5 text-gray-800 dark:text-gray-200">{customer(row)}</td>
                    <td className="break-words px-3 py-2.5 text-gray-700 dark:text-gray-300">{goodsOf(row) || "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(row.tong_thung || 0)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{value(row)}</td>
                    <td className="px-3 py-2.5"><OrderSteps row={row} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <PaginationControls page={paged.safePage} totalPages={paged.totalPages} pageSize={pageSize} totalItems={paged.total} from={paged.from} to={paged.to}
            summaryKey="slOrderShowing" idPrefix="sales-orders" onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
        </>
      )}
    </section>
  );
}
