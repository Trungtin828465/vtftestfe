"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import PaginationControls from "@/components/common/PaginationControls";
import DomesticPurchaseFilters, { EMPTY_DOMESTIC_FILTER, type DomesticPurchaseFilter } from "@/components/domestic/DomesticPurchaseFilters";
import DomesticStatusBadge from "@/components/domestic/DomesticStatusBadge";
import { hasTextSelection } from "@/components/shipment/TrackingCodeButton";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { listDomesticPurchases, type DomesticPurchaseSummary } from "@/services/domesticPurchaseApi";
import { domesticPurchasePath, formatDate, formatNumber } from "@/utils/domesticPurchase";
import { paginateItems } from "@/utils/pagination";

const DEFAULT_PAGE_SIZE = 20;

/**
 * Mua hàng trong nước — danh sách đơn (quyền domesticPurchases). Lọc / phân trang ở trình duyệt. Bộ lọc và cách mở đơn (bấm cả
 * dòng) giống danh sách đơn quốc tế. Điện thoại: thẻ; từ md: bảng.
 */
export default function DomesticPurchasesPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const router = useRouter();
  const canView = can("domesticPurchases");
  const canEdit = can("domesticPurchases", "edit");
  const canViewAmounts = can("purchaseAmounts");
  const [rows, setRows] = useState<DomesticPurchaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<DomesticPurchaseFilter>(EMPTY_DOMESTIC_FILTER);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRows(await listDomesticPurchases());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t("dpLoadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (canView) void load();
  }, [canView, load]);

  const suppliers = useMemo(() => [...new Map(rows.map((row) => [row.id_ncc, row.ten_ncc || row.id_ncc])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "vi")), [rows]);
  const searchSuggestions = useMemo(() => [...new Set(rows.flatMap((row) => [row.ma_hop_dong, row.ten_ncc || "", row.ten_hang_dau || ""]).filter(Boolean))], [rows]);
  const filtered = useMemo(() => {
    const text = filter.search.trim().toLocaleLowerCase("vi");
    return rows.filter((row) => {
      // Mặc định chỉ đơn chưa huỷ; chọn "Đã huỷ" để xem đơn huỷ.
      if (filter.status ? row.trang_thai !== filter.status : row.is_deleted) return false;
      if (filter.supplier && row.id_ncc !== filter.supplier) return false;
      if (filter.dateFrom && row.ngay_hop_dong < filter.dateFrom) return false;
      if (filter.dateTo && row.ngay_hop_dong > filter.dateTo) return false;
      if (!text) return true;
      return [row.ma_hop_dong, row.ten_ncc, row.ten_hang_dau, row.so_hoa_don_vat].some((value) => String(value || "").toLocaleLowerCase("vi").includes(text));
    });
  }, [filter, rows]);
  const paged = paginateItems(filtered, page, pageSize);
  const openOrder = (row: DomesticPurchaseSummary) => {
    if (!hasTextSelection()) router.push(domesticPurchasePath(row.ma_hop_dong));
  };

  if (!canView) {
    return <div className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">{t("dpNoPermission")}</div>;
  }

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-gray-800 dark:text-white/90 sm:text-xl md:text-2xl">{t("domesticPurchases")}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-sm:hidden">{t("dpDescription")}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => void load()} className="h-10 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300 max-sm:hidden">{t("refreshData")}</button>
          {canEdit && <Link href="/domestic-purchases/new" className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-600">{t("dpCreate")}</Link>}
        </div>
      </div>

      <DomesticPurchaseFilters
        filter={filter}
        onChange={(next) => { setFilter(next); setPage(1); }}
        supplierOptions={suppliers}
        searchSuggestions={searchSuggestions}
      />

      <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        {loading ? (
          <p className="p-6 text-sm text-gray-500">{t("dpLoading")}</p>
        ) : error ? (
          <div className="p-6 text-sm text-error-600">{error} <button type="button" onClick={() => void load()} className="ml-2 font-semibold underline">{t("dpRetry")}</button></div>
        ) : !filtered.length ? (
          <p className="p-6 text-sm text-gray-500">{rows.length ? t("dpNoMatch") : t("dpEmpty")}</p>
        ) : (
          <>
            <ul className="divide-y divide-gray-100 dark:divide-gray-800 md:hidden">
              {paged.items.map((row) => (
                <li key={row.ma_hop_dong}>
                  <Link href={domesticPurchasePath(row.ma_hop_dong)} className="block space-y-1.5 p-4 active:bg-gray-50 dark:active:bg-white/[0.03]">
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 break-all font-semibold text-gray-900 dark:text-white">{row.ma_hop_dong}</span>
                      <DomesticStatusBadge status={row.trang_thai} signed={row.da_ky_hop_dong} />
                    </div>
                    <p className="truncate text-sm text-gray-600 dark:text-gray-300">{row.ten_ncc || row.id_ncc}</p>
                    <p className="truncate text-xs text-gray-500">{formatDate(row.ngay_hop_dong)} · {row.ten_hang_dau || "—"}{row.so_dong > 1 ? ` +${row.so_dong - 1}` : ""}</p>
                    <p className="text-xs text-gray-500">
                      {formatNumber(row.tong_kg)} kg{canViewAmounts && row.tong_tien != null ? ` · ${formatNumber(row.tong_tien, 0)} đ` : ""} · {t("dpFileCount", { count: row.so_chung_tu })}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="custom-scrollbar hidden overflow-x-auto md:block">
              <table className="w-full min-w-[880px] table-fixed text-left">
                <thead className="bg-gray-50 text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:bg-gray-900/50 dark:text-gray-400">
                  <tr>
                    <th className="w-[16%] px-4 py-3">{t("dpContractNo")}</th>
                    <th className="w-[11%] px-4 py-3">{t("dpContractDate")}</th>
                    <th className="w-[20%] px-4 py-3">{t("supplier")}</th>
                    <th className="w-[21%] px-4 py-3">{t("productName")}</th>
                    <th className="w-[10%] px-4 py-3 text-right">{t("dpKg")}</th>
                    {canViewAmounts && <th className="w-[12%] px-4 py-3 text-right">{t("dpTotalAmount")}</th>}
                    <th className="w-[8%] px-4 py-3 text-center">{t("dpDocumentsShort")}</th>
                    <th className="w-[12%] px-4 py-3">{t("dpStatus")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
                  {paged.items.map((row) => (
                    // Bấm cả dòng để mở đơn như bảng đơn quốc tế (đang bôi đen chữ thì không mở); ô số HĐ vẫn là link cho bàn phím.
                    <tr key={row.ma_hop_dong} onClick={() => openOrder(row)} className="group cursor-pointer transition-colors duration-150 hover:bg-brand-50/40 dark:hover:bg-brand-500/5">
                      <td className="px-4 py-3"><Link href={domesticPurchasePath(row.ma_hop_dong)} onClick={(event) => event.stopPropagation()} className="block truncate font-semibold text-brand-600 group-hover:underline dark:text-brand-300" title={row.ma_hop_dong}>{row.ma_hop_dong}</Link></td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{formatDate(row.ngay_hop_dong)}</td>
                      <td className="truncate px-4 py-3 text-gray-700 dark:text-gray-300" title={row.ten_ncc || row.id_ncc}>{row.ten_ncc || row.id_ncc}</td>
                      <td className="truncate px-4 py-3 text-gray-700 dark:text-gray-300" title={row.ten_hang_dau || ""}>{row.ten_hang_dau || "—"}{row.so_dong > 1 ? ` +${row.so_dong - 1}` : ""}</td>
                      <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{formatNumber(row.tong_kg)}</td>
                      {canViewAmounts && <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{row.tong_tien != null ? formatNumber(row.tong_tien, 0) : "—"}</td>}
                      <td className="px-4 py-3 text-center text-gray-700 dark:text-gray-300">{row.so_chung_tu}</td>
                      <td className="px-4 py-3"><DomesticStatusBadge status={row.trang_thai} signed={row.da_ky_hop_dong} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-gray-100 p-4 dark:border-gray-800">
              <PaginationControls
                page={paged.safePage} totalPages={paged.totalPages} pageSize={pageSize} totalItems={paged.total} from={paged.from} to={paged.to}
                summaryKey="dpShowing" idPrefix="domestic-purchases" onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
