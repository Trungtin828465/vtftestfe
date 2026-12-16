"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import SalesOrderList from "@/components/sales/SalesOrderList";
import SalesStockBrowser from "@/components/sales/SalesStockBrowser";
import SeaStockPicker from "@/components/sales/SeaStockPicker";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSidebar } from "@/context/SidebarContext";
import { listSalesOrders, listSalesStock, listSeaStock, type SalesOrderSummary, type SalesStockRow, type SeaStockRow } from "@/services/salesApi";
import { formatNumber } from "@/utils/domesticPurchase";
import { lotKey, salesOrderPath, stockTypeName } from "@/utils/salesOrder";

type Tab = "stock" | "sea" | "orders";
/**
 * Bán hàng (quyền salesOrders). Thứ tự tab (người dùng chốt 14/12/2026): HÀNG TRÊN BIỂN là tab đầu, mở /sales là vào tab này (BE phần I — dòng hàng trong container
 * chưa nhập kho, tick → "Tạo đơn bán"; bán trên biển: không nhập kho / không YCX) · HÀNG TRONG KHO (?tab=kho — tồn khả dụng theo loại + lô, tick lô → "Tạo đơn bán")
 * · ĐƠN BÁN (?tab=don — danh sách đơn). Tab nằm trên URL để quay lại đúng tab; link cũ ?tab=bien vẫn mở tab trên biển.
 */
export default function SalesPage() {
  return <Suspense fallback={null}><SalesPageContent /></Suspense>;
}

function SalesPageContent() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { isExpanded } = useSidebar();
  const router = useRouter();
  const canView = can("salesOrders");
  const canEdit = can("salesOrders", "edit");
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: Tab = tabParam === "don" ? "orders" : tabParam === "kho" ? "stock" : "sea";
  const setTab = (next: Tab) => router.replace(next === "orders" ? "/sales?tab=don" : next === "stock" ? "/sales?tab=kho" : "/sales", { scroll: false });
  const [sea, setSea] = useState<SeaStockRow[] | null>(null);
  const [seaSelected, setSeaSelected] = useState<Set<string>>(new Set());
  const [stock, setStock] = useState<SalesStockRow[] | null>(null);
  const [orders, setOrders] = useState<SalesOrderSummary[] | null>(null);
  const [error, setError] = useState("");
  // Tab Hàng trong kho: tick LÔ trong bảng chi tiết của từng loại (khoá lotKey "kho|lô" — người dùng chốt 11/12/2026), nhiều loại được; thanh đáy tạo đơn.
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const load = useCallback(async (which: Tab) => {
    try {
      if (which === "stock") setStock(await listSalesStock());
      else if (which === "sea") setSea(await listSeaStock());
      else setOrders(await listSalesOrders());
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t("slLoadError"));
    }
  }, [t]);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    (tab === "stock" ? listSalesStock() : tab === "sea" ? listSeaStock() : listSalesOrders())
      .then((data) => {
        if (!active) return;
        if (tab === "stock") setStock(data as SalesStockRow[]);
        else if (tab === "sea") setSea(data as SeaStockRow[]);
        else setOrders(data as SalesOrderSummary[]);
        setError("");
      })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : t("slLoadError")); });
    return () => { active = false; };
  }, [canView, tab, t]);

  if (!canView) {
    return <div className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">{t("slNoPermission")}</div>;
  }

  // Lô đã tick còn trong tồn (tải lại mà lô hết hàng thì bỏ khỏi đếm / đơn) + tên các loại của chúng cho thanh đáy.
  const pickedStock = (stock || []).filter((row) => selected.has(lotKey(row)));
  const pickedTypes = [...new Set(pickedStock.map(stockTypeName))];
  /** Sang trang tạo đơn với các lô đã tick (?chon=kho|lô,… — giỏ hàng xếp theo loại). */
  const createOrder = () => router.push(tab === "sea"
    ? `/sales/new?bien=${encodeURIComponent([...seaSelected].join(","))}`
    : `/sales/new?chon=${encodeURIComponent(pickedStock.map(lotKey).join(","))}`);
  const pickedCount = tab === "sea" ? seaSelected.size : pickedStock.length;
  // Tab trên biển: tổng thùng / kg NET của các dòng đã tick (bản vẽ A1 duyệt 14/12/2026).
  const pickedSea = (sea || []).filter((row) => seaSelected.has(row.id_chi_tiet_container));
  const seaCartons = pickedSea.reduce((sum, row) => sum + (Number(row.so_thung_kha_dung) || 0), 0);
  const seaKg = pickedSea.reduce((sum, row) => sum + (Number(row.so_kg_kha_dung) || 0), 0);

  return (
    <div className="space-y-5 pb-28 sm:pb-20">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-gray-800 dark:text-white/90 sm:text-xl md:text-2xl">{t("slMenu")}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-sm:hidden">{t("slPageHint")}</p>
        </div>
        <button type="button" onClick={() => void load(tab)} className="rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("refreshData")}</button>
      </div>

      <div className="flex gap-1 rounded-xl border border-gray-200 bg-white p-1.5 dark:border-gray-800 dark:bg-gray-900" role="tablist">
        {(["sea", "stock", "orders"] as Tab[]).map((key) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`flex-1 rounded-lg px-3 py-2.5 text-sm font-semibold sm:flex-none sm:px-5 ${tab === key ? "bg-brand-500 text-white" : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"}`}>
            {t(key === "stock" ? "slTabStock" : key === "sea" ? "slTabSea" : "slTabOrders")}
          </button>
        ))}
      </div>

      {error && <p className="rounded-2xl border border-error-200 bg-error-50 p-4 text-sm text-error-700">{error}</p>}

      {tab === "stock" ? (
        // Bản chốt (người dùng duyệt mẫu 11/12/2026): tồn theo sản phẩm + bấm xem chi tiết sản phẩm bên phải (SalesStockBrowser).
        !stock ? <p className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-500 dark:border-gray-800 dark:bg-white/[0.02]">{t("dpLoading")}</p>
          : <SalesStockBrowser rows={stock} selected={selected} onChange={setSelected} canSelect={canEdit} />
      ) : tab === "sea" ? (
        <section className="space-y-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02] sm:p-5">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t("slSeaHint")}</p>
          {!sea ? <p className="text-sm text-gray-500">{t("dpLoading")}</p> : <SeaStockPicker rows={sea} selected={seaSelected} onChange={setSeaSelected} />}
        </section>
      ) : (
        // Bản vẽ P3 (người dùng chọn 12/12/2026): bảng trơn + cột Trạng thái ghi chữ còn thiếu.
        <SalesOrderList orders={orders} onOpen={(code) => router.push(salesOrderPath(code))} />
      )}

      {tab !== "orders" && canEdit && pickedCount > 0 && (
        <div className={`fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur dark:border-gray-800 dark:bg-gray-900/95 ${isExpanded ? "lg:left-[90px] min-[1680px]:left-[290px]" : "lg:left-[90px]"}`}>
          {/* Lề phải chừa nút chatbox AI (góc phải dưới), như SystemVersionBar. */}
          <div className="flex flex-wrap items-center justify-between gap-2 pr-16 sm:pr-20">
            <p className="min-w-0 break-words text-sm text-gray-700 dark:text-gray-200">
              {t(tab === "sea" ? "slSeaSelected" : "slSelectedLots", { count: pickedCount })}
              {tab === "stock" && pickedTypes.length > 0 && <span className="text-gray-500 dark:text-gray-400"> · {pickedTypes.join(", ")}</span>}
              {tab === "sea" && <span className="text-gray-500 dark:text-gray-400"> · {t("slSeaSelectedQty", { cartons: formatNumber(seaCartons), kg: formatNumber(seaKg) })}</span>}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => (tab === "sea" ? setSeaSelected(new Set()) : setSelected(new Set()))} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("slClearSelection")}</button>
              <button type="button" onClick={createOrder} className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600">{t(tab === "stock" ? "sbCreateOrder" : "slCreateOrder")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

