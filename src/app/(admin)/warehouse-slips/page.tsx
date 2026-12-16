"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ReceiptSlipDrawer, { EmailSentBadge, SlipStatusBadge } from "@/components/warehouse/ReceiptSlipDrawer";
import IssueSlipDrawer from "@/components/warehouse/IssueSlipDrawer";
import WarehouseStockView from "@/components/warehouse/WarehouseStockView";
import StocktakeView from "@/components/warehouse/StocktakeView";
import PlateLookup from "@/components/warehouse/PlateLookup";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { listCatalogRows } from "@/services/postgresShipmentApi";
import { getCachedSlips, listSlips, type SlipSummary } from "@/services/warehouseApi";
import MobileFilterToggle from "@/components/common/MobileFilterToggle";
import { formatViNumber, formatViShortDateTime } from "@/utils/warehouseFormat";

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-[15px] text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const num = (value: number, digits = 3) => formatViNumber(Number(value || 0), digits);
/** Ngày giờ gọn: 21/11/2026 09:30. */
const when = (value: string) => formatViShortDateTime(value);
/** Thời điểm hoàn thành = lúc xác nhận nhập / xuất (chỉ yêu cầu đã xác nhận). */
const doneAt = (row: SlipSummary) => (row.trang_thai === "da_xac_nhan" && row.ngay_xac_nhan ? row.ngay_xac_nhan : null);

type Tab = "xuat" | "nhap" | "ton" | "kiem_ke";
const TABS: Array<{ key: Tab; label: string }> = [
  { key: "xuat", label: "whSlipTypeIssue" },
  { key: "nhap", label: "whSlipTypeReceipt" },
  { key: "ton", label: "whStock" },
  { key: "kiem_ke", label: "whStocktakeTab" },
];

/**
 * Kho › Yêu cầu nhập xuất (người dùng chốt 21/11/2026): tab Yêu cầu xuất (mặc định) · Yêu cầu nhập · Tồn kho · Kiểm kê (`?tab=xuat|nhap|ton|kiem_ke`; kiểm kê theo
 * quyền riêng warehouseStocktake — BE DEPLOY.md 8.45; không còn mục
 * menu Tồn kho riêng). Danh sách yêu cầu lọc theo từ khoá / trạng thái / kho / thời gian trên một dòng; bấm một yêu cầu → bảng trượt xem / sửa /
 * xác nhận / huỷ / in. Tạo yêu cầu nhập ở tab Nhập kho của đơn quốc tế (theo container) hoặc chi tiết đơn mua trong nước.
 */
export default function WarehouseSlipsPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const canView = can("warehouse");
  // Tra biển số xe (chuyển từ danh mục nhà xe đã bỏ — người dùng chốt 08/12/2026): bấm nút ở đầu trang để mở / đóng.
  const [plateOpen, setPlateOpen] = useState(false);
  // Tab Kiểm kê theo quyền riêng warehouseStocktake (người chỉ có quyền kiểm kê vẫn vào được trang, chỉ thấy tab này).
  const canStocktake = can("warehouseStocktake");
  const tabs = TABS.filter((item) => (item.key === "kiem_ke" ? canStocktake : canView));
  const [warehouses, setWarehouses] = useState<Array<{ id_kho: string; ten_kho: string }>>([]);
  const searchParams = useSearchParams();
  const router = useRouter();
  const tabParam = searchParams.get("tab");
  // Truy xuất kiểm kê không còn là tab (người dùng chốt 10/12/2026 — nút nhỏ trong tab Kiểm kê); link cũ ?tab=truy_xuat mở tab Kiểm kê, phần truy xuất mở sẵn.
  const traceLink = tabParam === "truy_xuat";
  const requested: Tab = tabParam === "nhap" || tabParam === "ton" || tabParam === "kiem_ke" ? tabParam : traceLink ? "kiem_ke" : "xuat";
  const tab: Tab = tabs.some((item) => item.key === requested) ? requested : tabs[0]?.key || "xuat";
  const loai = tab === "nhap" ? "nhap" : "xuat";
  // Ô trạng thái gắn với tab đang chọn: đổi tab thì tự về "tất cả" mà không đổi bộ lọc trước khi URL kịp đổi (trước đây đặt lại bộ lọc ở
  // selectTab làm tải thừa danh sách của tab cũ / khi sang tab Tồn kho).
  const [status, setStatus] = useState<{ tab: Tab; value: string }>({ tab: "xuat", value: "" });
  const trangThai = status.tab === tab ? status.value : "";
  const [filter, setFilter] = useState({ id_kho: "", q: "", period: "" });
  const query = useMemo(() => ({ ...filter, trang_thai: trangThai, loai }), [filter, trangThai, loai]);
  // Danh sách đang hiện kèm loại của nó: tải lại thì giữ dòng cũ (mờ đi) thay vì thay bảng bằng "Đang tải…"; đổi sang tab chưa có dữ liệu
  // thì không hiện dòng của tab kia. Bộ lọc đã từng tải (getCachedSlips) hiện ngay rồi tải lại nền.
  const [list, setList] = useState<{ loai: string; rows: SlipSummary[] } | null>(null);
  const rows = list && list.loai === loai ? list.rows : null;
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [issueOpen, setIssueOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Bảng trượt đã tạo / sửa / xác nhận / huỷ: đọc lại danh sách MỘT lần khi đóng (bảng che danh sách — không tải lại sau từng thao tác).
  const changed = useRef(false);

  // Đổi bộ lọc liên tục: chỉ nhận kết quả của lần tải mới nhất (lần cũ về sau không ghi đè danh sách).
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const cached = getCachedSlips(query);
    if (cached) setList({ loai: query.loai, rows: cached });
    setLoading(true);
    setError("");
    try {
      const result = await listSlips(query);
      if (seq === loadSeq.current) setList({ loai: query.loai, rows: result });
    } catch (loadError) {
      if (seq === loadSeq.current) setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => { if (canView && (tab === "xuat" || tab === "nhap")) void load(); }, [canView, tab, load]);
  const markChanged = useCallback(() => { changed.current = true; }, []);
  const reloadIfChanged = () => {
    if (!changed.current) return;
    changed.current = false;
    if (tab === "xuat" || tab === "nhap") void load();
  };
  useEffect(() => {
    if (canView || canStocktake) listCatalogRows<{ id_kho: string; ten_kho: string }>("kho").then(setWarehouses).catch((loadError) => setError(loadError instanceof Error ? loadError.message : String(loadError)));
  }, [canView, canStocktake]);
  // Gõ từ khoá: chờ ngắt gõ rồi mới lọc.
  useEffect(() => {
    const timer = window.setTimeout(() => setFilter((current) => (current.q === keyword.trim() ? current : { ...current, q: keyword.trim() })), 350);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const selectTab = (next: Tab) => {
    if (next === tab) return;
    router.replace(`/warehouse-slips?tab=${next}`, { scroll: false });
  };

  if (!canView && !canStocktake) {
    return <div className="flex min-h-[55vh] items-center justify-center text-[15px] font-medium text-error-600">{t("adminAllOnly")}</div>;
  }

  return (
    <section className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-lg font-semibold text-gray-800 dark:text-white/90 sm:text-xl md:text-2xl">{t("whSlips")}</h1><div className="flex flex-wrap gap-2">{canView && <button type="button" onClick={() => setPlateOpen((open) => !open)} aria-expanded={plateOpen} className="rounded-lg border border-gray-200 px-3 py-2 text-[15px] font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]">{t("plateLookupTitle")}</button>}{can("warehouse", "edit") && tab === "xuat" && <button type="button" onClick={() => setIssueOpen(true)} className="rounded-lg bg-brand-500 px-3 py-2 text-[15px] font-semibold text-white hover:bg-brand-600">{t("whIssueCreate")}</button>}</div></div>
        {plateOpen && canView && <div className="mt-3"><PlateLookup /></div>}
        {tab === "nhap" && <p className="mt-1 text-[15px] text-gray-500 dark:text-gray-400 max-sm:hidden">{t("whSlipsDescription")}</p>}
      </div>

      <div role="tablist" aria-label={t("whSlipType")} className="flex border-b border-gray-200 dark:border-gray-800">
        {tabs.map((item) => (
          <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => selectTab(item.key)} className={`border-b-2 px-3 py-2.5 text-[15px] font-semibold sm:px-4 ${tab === item.key ? "border-brand-500 text-brand-600 dark:text-brand-300" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"}`}>{t(item.label)}</button>
        ))}
      </div>

      {tab === "kiem_ke" ? <StocktakeView warehouses={warehouses} initialTrace={traceLink} /> : tab === "ton" ? <WarehouseStockView /> : (<>

      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-2 md:flex-1">
          <input type="search" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder={t("whSlipsSearch")} aria-label={t("whSlipsSearch")} className={`h-10 min-w-0 flex-1 ${INPUT}`} />
          <MobileFilterToggle open={filtersOpen} onToggle={() => setFiltersOpen((open) => !open)} activeCount={[trangThai, filter.id_kho, filter.period].filter(Boolean).length} controls="warehouse-slip-filter-panel" />
        </div>
        <div id="warehouse-slip-filter-panel" className={`${filtersOpen ? "grid" : "hidden"} grid-cols-2 gap-2 rounded-xl border border-gray-200 p-2 dark:border-gray-800 md:flex md:shrink-0 md:border-0 md:p-0`}>
          <select value={trangThai} onChange={(event) => setStatus({ tab, value: event.target.value })} aria-label={t("whSlipStatus")} className={`${INPUT} md:w-36 lg:w-44`}>
            <option value="">{t("whSlipAllStatuses")}</option>
            {(["cho_xac_nhan", "da_xac_nhan", "huy"] as const).map((status) => (
              <option key={status} value={status}>{loai === "xuat" ? t(`whIssueStatus_${status}`) : t(`whSlipStatus_${status}`)}</option>
            ))}
          </select>
          <select value={filter.id_kho} onChange={(event) => setFilter((current) => ({ ...current, id_kho: event.target.value }))} aria-label={t("whSlipWarehouse")} className={`${INPUT} md:w-36 lg:w-44`}>
            <option value="">{t("whAllWarehouses")}</option>
            {warehouses.map((row) => <option key={row.id_kho} value={row.id_kho}>{row.ten_kho}</option>)}
          </select>
          <select value={filter.period} onChange={(event) => setFilter((current) => ({ ...current, period: event.target.value }))} aria-label={t("whSlipPeriod")} className={`${INPUT} md:w-36 lg:w-44`}>
            <option value="">{t("whSlipPeriodAll")}</option>
            {(["current_month", "previous_month", "3_months", "6_months"] as const).map((period) => <option key={period} value={period}>{t(`whSlipPeriod_${period}`)}</option>)}
          </select>
        </div>
      </div>

      {error && <p className="rounded-lg bg-error-50 px-3 py-2 text-[15px] text-error-700 dark:bg-error-500/10 dark:text-error-300">{error}</p>}

      {/* Chưa có dữ liệu của tab này: "Đang tải…"; đã có: giữ bảng, mờ đi + vòng xoay nhỏ khi đang tải lại (không nhảy bố cục). */}
      {!rows || (loading && rows.length === 0) ? (
        loading ? <p className="py-10 text-center text-[15px] text-gray-400">{t("whSlipLoading")}</p> : null
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-200 py-10 text-center text-[15px] text-gray-400 dark:border-gray-700">{t("whSlipsEmpty")}</p>
      ) : (
        <div aria-busy={loading} className={`relative space-y-5 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {loading && <span className="pointer-events-none absolute right-3 top-3 z-10 h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" aria-hidden="true" />}
          {/* Điện thoại: thẻ */}
          <div className="space-y-3 md:hidden">
            {rows.map((row) => (
              <button key={row.so_phieu} type="button" onClick={() => setOpenCode(row.so_phieu)} className="block w-full rounded-xl border border-gray-200 bg-white p-3 text-left dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 break-all text-[15px] font-semibold text-gray-900 dark:text-white">{row.so_phieu}</span>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1">
                    <SlipStatusBadge status={row.trang_thai} loai={row.loai} />
                    <EmailSentBadge at={row.email_gui_luc} by={row.email_gui_nguoi} code={row.so_phieu} status={row.trang_thai} />
                  </span>
                </div>
                {row.loai === "xuat" && row.so_don_hang && <p className="break-all text-[13px] text-gray-500">{t("whIssuePo")}: {row.so_don_hang}</p>}
                <p className="mt-1 truncate text-[13px] text-gray-500">{row.ten_kho || row.id_kho || t("whSampleWarehouse")}</p>
                <p className="mt-0.5 text-[13px] text-gray-500">{t("whSlipTimeCreated")} <span className="text-gray-700 dark:text-gray-300">{when(row.ngay_tao)}</span></p>
                {doneAt(row) && <p className="text-[13px] text-gray-500">{t("whSlipTimeDone")} <span className="text-success-700 dark:text-success-400">{when(doneAt(row) as string)}</span></p>}
                {row.ten_hang && <p className="mt-0.5 truncate text-[13px] text-gray-700 dark:text-gray-300">{row.ten_hang}</p>}
                {row.loai === "xuat" && row.ten_khach_hang && <p className="mt-0.5 truncate text-[13px] text-gray-700 dark:text-gray-300">{t("whSlipCustomer")}: {row.ten_khach_hang}</p>}
                <p className="mt-0.5 truncate text-[13px] text-gray-500">{[row.hop_dong && `${t("whSlipContract")} ${row.hop_dong}`, row.container, row.ten_ncc].filter(Boolean).join(" · ")}</p>
                <p className="mt-1 text-[13px] text-gray-700 dark:text-gray-300">{t(row.loai === "xuat" ? "whSlipSummaryLineIssue" : "whSlipSummaryLine", { lines: row.so_dong, cartons: num(row.so_thung, 0), kg: num(row.so_kg, 0) })}</p>
              </button>
            ))}
          </div>

          {/* Từ md: bảng */}
          <div className="hidden overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 md:block">
            <table className="w-full min-w-[820px] text-[15px]">
              <thead className="bg-gray-50 text-[13px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">{t("whSlipNumber")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("whSlipTimeCol")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("whSlipProduct")}</th>
                  {loai === "xuat" && <th className="px-3 py-2.5 text-left font-medium">{t("whSlipCustomer")}</th>}
                  <th className="px-3 py-2.5 text-left font-medium">{t("whSlipWarehouse")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("whSlipSource")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("whSlipQuantity")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("whSlipStatus")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("whSlipCreator")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {rows.map((row) => (
                  <tr key={row.so_phieu} onClick={() => setOpenCode(row.so_phieu)} className="cursor-pointer hover:bg-brand-50/40 dark:hover:bg-white/[0.03]">
                    <td className="max-w-[16rem] px-4 py-2.5">
                      <button type="button" onClick={(event) => { event.stopPropagation(); setOpenCode(row.so_phieu); }} className="break-all text-left font-semibold text-brand-600 hover:underline dark:text-brand-300">{row.so_phieu}</button>
                      {row.loai === "xuat" && row.so_don_hang && <p className="break-all text-[13px] text-gray-500">{t("whIssuePo")}: {row.so_don_hang}</p>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[13px]">
                      <p className="text-gray-500">{t("whSlipTimeCreated")} <span className="text-gray-800 dark:text-gray-200">{when(row.ngay_tao)}</span></p>
                      {doneAt(row) && <p className="mt-0.5 text-gray-500">{t("whSlipTimeDone")} <span className="text-success-700 dark:text-success-400">{when(doneAt(row) as string)}</span></p>}
                    </td>
                    <td className="max-w-[220px] px-3 py-2.5 text-gray-700 dark:text-gray-300"><span className="block truncate" title={row.ten_hang || ""}>{row.ten_hang || "—"}</span></td>
                    {loai === "xuat" && (
                      <td className="max-w-[180px] px-3 py-2.5 text-gray-700 dark:text-gray-300">
                        <span className="block truncate" title={row.ten_khach_hang || ""}>{row.ten_khach_hang || "—"}</span>
                      </td>
                    )}
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-gray-700 dark:text-gray-300">{row.ten_kho || row.id_kho || t("whSampleWarehouse")}</td>
                    <td className="max-w-[240px] px-3 py-2.5 text-gray-700 dark:text-gray-300">
                      <span className="block truncate">{row.hop_dong ? `${t("whSlipContract")} ${row.hop_dong}` : "—"}</span>
                      {row.container && <span className="block truncate text-[13px] text-gray-500">{row.container}</span>}
                      
                    </td>
                    {/* Số thùng + kg ngay dưới (như các màn kho khác); kg số tròn như tab Tồn kho. */}
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                      <p className="font-semibold text-gray-900 dark:text-white">{num(row.so_thung, 0)} <span className="text-[13px] font-normal text-gray-400">{t("whSlipCartonsUnit")}</span></p>
                      {/* Yêu cầu xuất chỉ thùng (không lưu kg). */}
                      {row.loai !== "xuat" && <p className="text-[13px] text-gray-500 dark:text-gray-400">{num(row.so_kg, 0)} kg</p>}
                    </td>
                    <td className="px-3 py-2.5"><div className="flex flex-wrap items-center gap-1"><SlipStatusBadge status={row.trang_thai} loai={row.loai} /><EmailSentBadge at={row.email_gui_luc} by={row.email_gui_nguoi} code={row.so_phieu} status={row.trang_thai} /></div></td>
                    <td className="max-w-[160px] truncate px-3 py-2.5 text-gray-700 dark:text-gray-300">{row.nguoi_tao || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length >= 500 && <p className="text-[13px] text-gray-400">{t("whSlipsLimit")}</p>}
        </div>
      )}
      </>)}

      {openCode && <ReceiptSlipDrawer slipCode={openCode} onClose={() => { setOpenCode(null); reloadIfChanged(); }} onChanged={markChanged} />}
      {issueOpen && <IssueSlipDrawer onClose={() => { setIssueOpen(false); reloadIfChanged(); }} onChanged={markChanged} onCreated={(code) => { setIssueOpen(false); setOpenCode(code); }} />}
    </section>
  );
}
