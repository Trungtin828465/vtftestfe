"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import MobileFilterToggle from "@/components/common/MobileFilterToggle";
import PaginationControls from "@/components/common/PaginationControls";
import ProductAttributesEditor from "@/components/product/ProductAttributesEditor";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { invalidateProductCatalog } from "@/hooks/useProductCatalog";
import { recordActivity, startActivityTimer } from "@/services/activityLogApi";
import { createDatabaseRow, databaseEndpoints, getDatabaseRow, listDatabaseRows, updateDatabaseRow } from "@/services/postgresShipmentApi";
import type { ProductRecord } from "@/types/product";
import { paginateItems } from "@/utils/pagination";
import { englishLabel, specKey, specList } from "@/utils/productCode";

const ENDPOINT = databaseEndpoints.products;
const SPECIES = ["PK", "CK", "BF", "BU"];
const INPUT = "h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm outline-none focus:border-brand-400 disabled:opacity-70 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const SELECT = "h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const fold = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

/**
 * Ô chữ trên form sản phẩm (không gồm quy cách, sửa riêng). Mã nhóm / HS / đơn vị không hiện (người dùng chốt 07/12/2026): tạo mới để trống thì
 * BE tự sinh mã nhóm từ tên nhóm, đơn vị mặc định kg.
 */
const TEXT_FIELDS = ["name_vn_goc", "name_vn", "name_en", "group_vn", "group_en", "status", "species", "cut_no", "state"] as const;
type TextField = (typeof TEXT_FIELDS)[number];
type Draft = Record<TextField, string>;
/**
 * Hai tên tiếng Việt, mỗi tên một việc (người dùng chốt 16/12/2026 — thay cách 08/12/2026 ẩn name_vn):
 * - Tên bán hàng (name_vn): tên chung cố định cho mọi phần của hệ thống — bắt buộc khi tạo, sau đó chỉ xem.
 * - Tên kiểm dịch (name_vn_goc): khai báo kiểm dịch, tem phụ, phần XNK — sửa linh hoạt trên bảng (NameCell) hoặc ngay ở ô chọn mã.
 * Tên tiếng Anh danh mục không quản lý — chỉ nhập khi tạo, sau đó chỉ xem (thuật toán so tên hàng NCC dùng nó để nhận ra mã). Loài / số cắt / F-C
 * tạo nên mã, chỉ nhập khi tạo.
 */
const EDITABLE: TextField[] = ["name_vn_goc", "status"];
const LABEL: Record<TextField, string> = {
  name_vn_goc: "productNameVnOriginal", name_vn: "productNameVn", name_en: "productNameEn", group_vn: "productGroupVn", group_en: "productGroupEn",
  status: "productStatus", species: "productSpecies", cut_no: "productCutNo", state: "productState",
};
const EMPTY: Draft = {
  name_vn_goc: "", name_vn: "", name_en: "", group_vn: "", group_en: "", status: "Active", species: "PK", cut_no: "", state: "F (Frozen)",
};
const draftOf = (product: ProductRecord): Draft =>
  Object.fromEntries(TEXT_FIELDS.map((key) => [key, String((product as unknown as Record<string, unknown>)[key] ?? "")])) as Draft;

/**
 * Danh mục › Sản phẩm (bảng danh_muc_san_pham — dữ liệu chuẩn): màn riêng thay khung chung của master-data cho gọn (người dùng chốt 17/11/2026,
 * bỏ trang Quy cách sản phẩm). Trên: tìm + lọc loài / trạng thái / có quy cách; bảng (từ md) hoặc thẻ (điện thoại): mã, Tên bán hàng (name_vn, chỉ xem),
 * Tên kiểm dịch (name_vn_goc — trống thì báo chưa nhập, không lấy tên bán hàng thay), Nhóm (group_vn, trống thì group_en — cột + bộ lọc, người dùng
 * chốt 08/12/2026), Tiếng Anh (ghép từ danh mục — englishLabel), quy cách, trạng thái.
 * Sửa thẳng trên bảng: Tên kiểm dịch (NameCell — Enter / rời ô là lưu, Esc bỏ), quy cách, trạng thái. Bảng bên phải chỉ để thêm mã:
 * Mã (loài, F/C, số cắt) · Tên (bán hàng bắt buộc, kiểm dịch, tiếng Anh) · Nhóm · Quy cách · Trạng thái.
 * Không có quyền sửa: chỉ xem. Không xoá mã (ngừng dùng → Inactive).
 */
/** Nhóm hiển thị của mã: nhóm tiếng Việt, trống thì tiếng Anh. */
const groupOf = (row: ProductRecord) => String(row.group_vn ?? "").trim() || String(row.group_en ?? "").trim();

export default function ProductCatalogManager() {
  const { user, can } = useAuth();
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const canEdit = can("catalogProducts", "edit");
  const [rows, setRows] = useState<ProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [species, setSpecies] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("Active");
  const [onlySpecs, setOnlySpecs] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Điện thoại: chỉ ô tìm + nút Bộ lọc (frontend-rules); trạng thái mặc định "Đang dùng" không tính là đang lọc.
  const activeFilterCount = [species, group, status !== "Active", onlySpecs].filter(Boolean).length;
  const mobileShow = filtersOpen ? "" : "max-md:hidden";
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  /** Bảng bên phải chỉ để thêm mã mới (sửa thẳng trên bảng — người dùng chốt 08/12/2026). */
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await listDatabaseRows<ProductRecord>(ENDPOINT));
    } catch (error) {
      notify(error instanceof Error ? error.message : t("catalogListLoadError", { catalog: t("products") }), "error");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [notify, t]);

  useEffect(() => { void load(); }, [load]);

  // Ô lọc nhóm: các nhóm đang có (theo loài đang chọn), xếp theo chữ cái.
  const groupOptions = useMemo(
    () => [...new Set(rows.filter((row) => !species || row.species === species).map(groupOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi")),
    [rows, species],
  );

  const filtered = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return rows
      .filter((row) => (!status || row.status === status) && (!species || row.species === species) && (!group || groupOf(row) === group))
      .filter((row) => !onlySpecs || specList(row.thuoc_tinh_kha_dung).length > 0)
      .filter((row) => {
        if (!words.length) return true;
        const text = fold([row.vtf_itemcode, row.name_vn_goc, row.name_vn, groupOf(row), ...specList(row.thuoc_tinh_kha_dung)].join(" "));
        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => a.vtf_itemcode.localeCompare(b.vtf_itemcode));
  }, [group, onlySpecs, query, rows, species, status]);
  const { totalPages, safePage, items, from, to } = paginateItems(filtered, page, pageSize);
  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setPage(1); };

  // Sửa thẳng trên bảng (người dùng chốt 08/12/2026): mỗi ô lưu ngay, xong cập nhật đúng dòng tại chỗ (không tải lại cả danh sách).
  const applySaved = (updated: Partial<ProductRecord> & { vtf_itemcode: string }, log: ActivityLog) => {
    recordActivity(user, log);
    invalidateProductCatalog();
    setRows((current) => current.map((item) => (item.vtf_itemcode === updated.vtf_itemcode ? { ...item, ...updated } : item)));
  };
  const salesNameCell = (row: ProductRecord) => <span className="block break-words text-gray-800 dark:text-gray-200">{row.name_vn?.trim() || "—"}</span>;
  const nameCell = (row: ProductRecord) => (
    <>
      {canEdit ? <NameCell row={row} onSaved={applySaved} /> : <span className="block break-words text-gray-800 dark:text-gray-200">{row.name_vn_goc?.trim() || "—"}</span>}
      {!row.name_vn_goc?.trim() && <span className="mt-0.5 block text-xs text-warning-600 dark:text-warning-400">{t("productNameMissingShort")}</span>}
    </>
  );
  const specsCell = (row: ProductRecord) => (canEdit ? <SpecsCell row={row} onSaved={applySaved} /> : <SpecChips specs={specList(row.thuoc_tinh_kha_dung)} />);
  const statusCell = (row: ProductRecord) => (canEdit ? <StatusCell row={row} onSaved={applySaved} /> : <StatusBadge status={row.status} />);

  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      <div className="space-y-3 border-b border-gray-100 p-4 dark:border-gray-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("productCatalogCount", { count: filtered.length })}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void load()} className="h-10 whitespace-nowrap rounded-xl border border-gray-200 px-3 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("refreshData")}</button>
            {canEdit && <button type="button" onClick={() => setCreating(true)} className="h-10 whitespace-nowrap rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600">+ {t("productAdd")}</button>}
          </div>
        </div>
        <div id="product-filter-panel" className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-[minmax(0,1fr)_10rem_12rem_10rem_auto]">
          <div className="col-span-2 flex min-w-0 items-center gap-2 md:col-span-4 xl:col-span-1">
            <input value={query} onChange={(event) => resetPage(setQuery)(event.target.value)} placeholder={t("productCatalogSearch")} aria-label={t("productCatalogSearch")} className={INPUT} />
            <MobileFilterToggle open={filtersOpen} onToggle={() => setFiltersOpen((open) => !open)} activeCount={activeFilterCount} controls="product-filter-panel" />
          </div>
          <select value={species} onChange={(event) => { resetPage(setSpecies)(event.target.value); setGroup(""); }} aria-label={t("productSpecies")} className={`${SELECT} ${mobileShow}`}>
            <option value="">{t("productAllSpecies")}</option>
            {SPECIES.map((value) => <option key={value} value={value}>{t(`productSpecies_${value}`)}</option>)}
          </select>
          <select value={group} onChange={(event) => resetPage(setGroup)(event.target.value)} aria-label={t("productGroupVn")} className={`${SELECT} ${mobileShow}`}>
            <option value="">{t("productAllGroups")}</option>
            {groupOptions.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <select value={status} onChange={(event) => resetPage(setStatus)(event.target.value)} aria-label={t("productStatus")} className={`${SELECT} ${mobileShow}`}>
            <option value="Active">{t("productStatus_Active")}</option>
            <option value="Inactive">{t("productStatus_Inactive")}</option>
            <option value="">{t("productAllStatuses")}</option>
          </select>
          <label className={`flex h-10 items-center gap-2 whitespace-nowrap text-sm text-gray-600 dark:text-gray-300 ${mobileShow}`}>
            <input type="checkbox" checked={onlySpecs} onChange={(event) => resetPage(setOnlySpecs)(event.target.checked)} className="h-4 w-4" />
            {t("productOnlyWithSpecs")}
          </label>
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-60 items-center justify-center"><span className="h-9 w-9 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" /></div>
      ) : (
        <>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800 md:hidden">
            {items.map((row) => (
              <li key={row.vtf_itemcode} className="space-y-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold text-gray-900 dark:text-white">{row.vtf_itemcode}</span>
                  {statusCell(row)}
                </div>
                <div className="text-sm font-medium">{salesNameCell(row)}</div>
                <div className="text-sm">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-gray-400">{t("productNameVnOriginal")}</span>
                  {nameCell(row)}
                </div>
                {englishLabel(row) && <p className="break-words text-xs text-gray-500 dark:text-gray-400">{englishLabel(row)}</p>}
                {groupOf(row) && <p className="break-words text-xs text-gray-500 dark:text-gray-400">{t("productGroupVn")}: {groupOf(row)}</p>}
                {specsCell(row)}
              </li>
            ))}
          </ul>
          <div className="custom-scrollbar hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1200px] table-fixed text-left">
              <thead className="bg-gray-50 text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:bg-gray-900/50 dark:text-gray-400">
                <tr>
                  <th className="w-32 px-4 py-3">{t("productCode")}</th>
                  <th className="w-[18%] px-4 py-3">{t("productNameVn")}</th>
                  <th className="w-[20%] px-4 py-3">{t("productNameVnOriginal")}</th>
                  <th className="px-4 py-3">{t("productEnglishColumn")}</th>
                  <th className="w-[10%] px-4 py-3">{t("productGroupVn")}</th>
                  <th className="w-[22%] px-4 py-3">{t("productAttributes")}</th>
                  <th className="w-36 px-4 py-3">{t("productStatus")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
                {items.map((row) => (
                  <tr key={row.vtf_itemcode} className="align-top hover:bg-gray-50/60 dark:hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-gray-900 dark:text-white">{row.vtf_itemcode}</td>
                    <td className="px-4 py-3">{salesNameCell(row)}</td>
                    <td className="px-4 py-2">{nameCell(row)}</td>
                    <td className="px-4 py-3">
                      <span className="block break-words text-gray-600 dark:text-gray-300">{englishLabel(row) || "—"}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="block break-words text-gray-600 dark:text-gray-300">{groupOf(row) || "—"}</span>
                    </td>
                    <td className="px-4 py-2">{specsCell(row)}</td>
                    <td className="px-4 py-2">{statusCell(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length === 0 && <p className="py-10 text-center text-sm text-gray-400">{t("noData")}</p>}
        </>
      )}
      {items.length > 0 && (
        <PaginationControls page={safePage} totalPages={totalPages} pageSize={pageSize} totalItems={filtered.length} from={from} to={to} onPageChange={setPage} onPageSizeChange={(value) => { setPageSize(value); setPage(1); }} />
      )}
      {creating && typeof document !== "undefined" && createPortal(
        <ProductEditor
          code=""
          initial={null}
          canEdit={canEdit}
          onClose={() => setCreating(false)}
          onSaved={async (log) => {
            recordActivity(user, log);
            invalidateProductCatalog();
            setCreating(false);
            await load();
          }}
        />,
        document.body,
      )}
    </div>
  );
}

type ActivityLog = { action: string; location: string; detail: string; startedAt?: number };

const CHIP = "inline-flex max-w-full items-center gap-1 rounded-md border border-gray-200 px-1.5 py-0.5 text-[11px] text-gray-700 dark:border-gray-700 dark:text-gray-300";

function SpecChips({ specs }: { specs: string[] }) {
  if (!specs.length) return <span className="text-xs text-gray-400">—</span>;
  return <span className="flex flex-wrap gap-1">{specs.map((spec) => <span key={spec} className={`${CHIP} break-all`}>{spec}</span>)}</span>;
}

function StatusBadge({ status }: { status?: string | null }) {
  const { t } = useLanguage();
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${status === "Inactive" ? "bg-gray-100 text-gray-500 dark:bg-white/[0.06] dark:text-gray-400" : "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400"}`}>
      {t(`productStatus_${status === "Inactive" ? "Inactive" : "Active"}`)}
    </span>
  );
}

/**
 * Ô quy cách sửa thẳng trên bảng (người dùng chốt 08/12/2026): × bỏ một quy cách, gõ rồi Enter / "+" thêm — lưu ngay. Gửi kèm danh sách lúc đọc để BE gộp
 * quy cách người khác vừa thêm khi gán mã; quy cách đang có dòng hàng dùng thì BE từ chối (PRODUCT_SPEC_IN_USE) → báo, giữ nguyên.
 */
function SpecsCell({ row, onSaved }: { row: ProductRecord; onSaved: SavedHandler }) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const specs = specList(row.thuoc_tinh_kha_dung);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const typed = draft.replace(/\s+/g, " ").trim();

  const save = async (next: string[], change: string) => {
    setBusy(true);
    const startedAt = startActivityTimer();
    try {
      await updateDatabaseRow(ENDPOINT, row.vtf_itemcode, { thuoc_tinh_kha_dung: next, thuoc_tinh_kha_dung_goc: specs } as Partial<ProductRecord>);
      onSaved({ vtf_itemcode: row.vtf_itemcode, thuoc_tinh_kha_dung: next }, {
        startedAt, action: "UPDATE_MASTER_DATA", location: `/master-data/${ENDPOINT}`,
        detail: `Cập nhật ${t("productLower")} ${row.vtf_itemcode}; thay đổi: ${t("productAttributes")}: ${change} (sửa trên bảng)`,
      });
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : t("catalogSaveError", { catalog: t("productLower") }), "error");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    if (busy || !typed || !specKey(typed)) return;
    if (specs.some((value) => specKey(value) === specKey(typed))) { setDraft(""); return; }
    if (await save([...specs, typed], `thêm "${typed}"`)) setDraft("");
  };

  return (
    <div className="min-w-0 space-y-1.5">
      {specs.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {specs.map((spec) => (
            <span key={spec} className={CHIP}>
              <span className="min-w-0 break-all">{spec}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(specs.filter((value) => value !== spec), `bỏ "${spec}"`)}
                aria-label={t("productAttributeRemove", { value: spec })}
                title={t("productAttributeRemove", { value: spec })}
                className="shrink-0 px-0.5 text-gray-400 hover:text-error-600 disabled:opacity-50"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex min-w-0 gap-1">
        <input
          value={draft}
          disabled={busy}
          maxLength={60}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void add(); } }}
          placeholder={t("productSpecInlinePlaceholder")}
          aria-label={`${t("productAttributes")} ${row.vtf_itemcode}`}
          className="h-8 w-full min-w-0 rounded-md border border-dashed border-gray-300 bg-transparent px-2 text-xs outline-none focus:border-solid focus:border-brand-400 disabled:opacity-60 dark:border-gray-600 dark:text-white"
        />
        {typed && (
          <button type="button" disabled={busy} onClick={() => void add()} className="h-8 shrink-0 rounded-md bg-brand-500 px-2 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-60">+</button>
        )}
      </div>
    </div>
  );
}

/** Ô trạng thái sửa thẳng: chọn là lưu ngay. */
function StatusCell({ row, onSaved }: { row: ProductRecord; onSaved: SavedHandler }) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const [busy, setBusy] = useState(false);
  const current = row.status === "Inactive" ? "Inactive" : "Active";
  const change = async (value: string) => {
    const next: ProductRecord["status"] = value === "Inactive" ? "Inactive" : "Active";
    if (next === current) return;
    setBusy(true);
    const startedAt = startActivityTimer();
    try {
      await updateDatabaseRow(ENDPOINT, row.vtf_itemcode, { status: next });
      notify(t("catalogUpdated", { catalog: t("productLower") }), "success");
      onSaved({ vtf_itemcode: row.vtf_itemcode, status: next }, {
        startedAt, action: "UPDATE_MASTER_DATA", location: `/master-data/${ENDPOINT}`,
        detail: `Cập nhật ${t("productLower")} ${row.vtf_itemcode}; thay đổi: ${t("productStatus")}: ${current} → ${next} (sửa trên bảng)`,
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : t("catalogSaveError", { catalog: t("productLower") }), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <select
      value={current}
      disabled={busy}
      onChange={(event) => void change(event.target.value)}
      aria-label={`${t("productStatus")} ${row.vtf_itemcode}`}
      className={`h-8 min-w-0 rounded-md border px-2 text-xs font-semibold outline-none focus:border-brand-400 disabled:opacity-60 ${current === "Inactive" ? "border-gray-200 bg-gray-100 text-gray-500 dark:border-gray-700 dark:bg-white/[0.06] dark:text-gray-400" : "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-400"}`}
    >
      <option value="Active">{t("productStatus_Active")}</option>
      <option value="Inactive">{t("productStatus_Inactive")}</option>
    </select>
  );
}

/**
 * Ô Tên kiểm dịch sửa thẳng trên bảng (người dùng chốt 08/12/2026): gõ rồi Enter / rời ô là lưu (chỉ gửi name_vn_goc), Esc trả về tên cũ. Đang lưu thì
 * khoá ô; lỗi thì báo và trả về tên cũ. Nhật ký UPDATE_MASTER_DATA như bảng sửa.
 */
type SavedHandler = (updated: Partial<ProductRecord> & { vtf_itemcode: string }, log: ActivityLog) => void;

function NameCell({ row, onSaved }: { row: ProductRecord; onSaved: SavedHandler }) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const saved = String(row.name_vn_goc ?? "").trim();
  const [value, setValue] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [lastSaved, setLastSaved] = useState(saved);
  // Danh sách tải lại (bảng sửa / làm mới) → ô theo tên mới nhất.
  if (lastSaved !== saved && !busy) {
    setLastSaved(saved);
    setValue(saved);
  }

  const commit = async () => {
    const next = value.replace(/\s+/g, " ").trim();
    if (busy || next === saved) { setValue(saved); return; }
    setBusy(true);
    const startedAt = startActivityTimer();
    try {
      await updateDatabaseRow(ENDPOINT, row.vtf_itemcode, { name_vn_goc: next });
      notify(t("catalogUpdated", { catalog: t("productLower") }), "success");
      onSaved({ vtf_itemcode: row.vtf_itemcode, name_vn_goc: next }, {
        startedAt, action: "UPDATE_MASTER_DATA", location: `/master-data/${ENDPOINT}`,
        detail: `Cập nhật ${t("productLower")} ${row.vtf_itemcode}; thay đổi: ${t("productNameVnOriginal")}: ${saved || "(trống)"} → ${next || "(trống)"} (sửa trên bảng)`,
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : t("catalogSaveError", { catalog: t("productLower") }), "error");
      setValue(saved);
    } finally {
      setBusy(false);
    }
  };

  return (
    <input
      value={value}
      disabled={busy}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        if (event.key === "Escape") { setValue(saved); event.currentTarget.blur(); }
      }}
      placeholder={t("productNameInlinePlaceholder")}
      aria-label={`${t("productNameVnOriginal")} ${row.vtf_itemcode}`}
      title={t("productNameInlineHint")}
      className={`h-9 w-full min-w-0 rounded-lg border px-2.5 text-sm outline-none focus:border-brand-400 focus:bg-white disabled:opacity-60 dark:bg-gray-900 dark:text-white ${value.trim() !== saved ? "border-warning-400 bg-warning-50 dark:border-warning-500/60 dark:bg-warning-500/10" : "border-transparent bg-transparent hover:border-gray-200 dark:hover:border-gray-700"}`}
    />
  );
}

function ProductEditor({ code, initial, canEdit, onClose, onSaved }: {
  code: string;
  initial: ProductRecord | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (log: ActivityLog) => Promise<void>;
}) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const creating = !code;
  const [product, setProduct] = useState<ProductRecord | null>(initial);
  const [draft, setDraft] = useState<Draft>(() => (initial ? draftOf(initial) : EMPTY));
  const [specs, setSpecs] = useState<string[]>(() => specList(initial?.thuoc_tinh_kha_dung));
  const [busy, setBusy] = useState(false);
  const readOnly = !canEdit || busy;

  // Mở sửa: đọc bản mới nhất (người khác / BE có thể vừa thêm quy cách, ghi nhớ).
  useEffect(() => {
    if (creating) return;
    let active = true;
    getDatabaseRow<ProductRecord>(ENDPOINT, code)
      .then((latest) => {
        if (!active) return;
        setProduct(latest);
        setDraft(draftOf(latest));
        setSpecs(specList(latest.thuoc_tinh_kha_dung));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [code, creating]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [busy, onClose]);

  const set = (key: TextField) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const value = event.target.value;
    setDraft((now) => ({ ...now, [key]: value }));
  };
  const field = (key: TextField, options: { required?: boolean; hint?: string; disabled?: boolean; placeholder?: string; warning?: string } = {}) => (
    <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-gray-300">
      <span>{t(LABEL[key])}{options.required && <span className="text-error-500"> *</span>}</span>
      <input value={draft[key]} onChange={set(key)} disabled={readOnly || options.disabled} placeholder={options.placeholder} className={INPUT} />
      {options.warning && <span className="block rounded-lg bg-warning-50 px-2.5 py-1.5 text-xs font-normal text-warning-700 dark:bg-warning-500/10 dark:text-warning-400">{options.warning}</span>}
      {options.hint && <span className="block text-xs font-normal text-gray-400">{t(options.hint)}</span>}
    </label>
  );
  // Mã cũ chưa có tên kiểm dịch (name_vn_goc): nhắc nhập.
  const nameMissing = !creating && !draft.name_vn_goc.trim();
  const select = (key: TextField, values: Array<{ value: string; labelKey: string }>, hint?: string) => (
    <label className="block min-w-0 space-y-1 text-sm font-medium text-gray-700 dark:text-gray-300">
      <span>{t(LABEL[key])}</span>
      <select value={draft[key]} onChange={set(key)} disabled={readOnly} className={SELECT}>
        {values.map((item) => <option key={item.value} value={item.value}>{t(item.labelKey)}</option>)}
      </select>
      {hint && <span className="block text-xs font-normal text-gray-400">{t(hint)}</span>}
    </label>
  );
  const section = (titleKey: string, children: React.ReactNode, hint?: string) => (
    <section className="space-y-3 border-b border-gray-100 pb-5 last:border-0 dark:border-gray-800">
      <div>
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white">{t(titleKey)}</h4>
        {hint && <p className="mt-0.5 text-xs text-gray-400">{hint}</p>}
      </div>
      {children}
    </section>
  );

  const state = draft.state.startsWith("C") ? "C" : "F";
  const previewCode = `${draft.species || "??"}-${draft.cut_no.trim() || "…"}-${state}`;

  const save = async () => {
    // Tạo mới bắt buộc Tên bán hàng (name_vn — cố định, sau đó không sửa) + tên tiếng Anh; Tên kiểm dịch nhập sau được (bảng / ô chọn mã).
    const missing = (creating ? ["name_vn", "name_en"] as TextField[] : []).filter((key) => !draft[key].trim());
    if (missing.length) return notify(t("enterRequiredFields", { fields: missing.map((key) => t(LABEL[key])).join(", ") }), "warning");
    if (creating && !draft.group_vn.trim() && !draft.group_en.trim()) return notify(t("productGroupRequired"), "warning");
    setBusy(true);
    const startedAt = startActivityTimer();
    try {
      const specText = (list: string[]) => list.join(", ") || "(không có)";
      if (creating) {
        const body = { ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, draft[key].trim()])), thuoc_tinh_kha_dung: specs };
        const created = await createDatabaseRow<ProductRecord>(ENDPOINT, body);
        notify(t("catalogAdded", { catalog: t("productLower") }), "success");
        await onSaved({
          startedAt,
          action: "CREATE_MASTER_DATA",
          location: `/master-data/${ENDPOINT}`,
          detail: `Tạo ${t("productLower")} ${created.vtf_itemcode}; dữ liệu: ${TEXT_FIELDS.filter((key) => draft[key].trim()).map((key) => `${key}=${draft[key].trim()}`).concat(specs.length ? [`thuoc_tinh_kha_dung=${specText(specs)}`] : []).join(" | ")}`,
        });
      } else if (product) {
        const before = draftOf(product);
        const beforeSpecs = specList(product.thuoc_tinh_kha_dung);
        const changedKeys = EDITABLE.filter((key) => before[key].trim() !== draft[key].trim());
        const specsChanged = specText(beforeSpecs) !== specText(specs);
        if (!changedKeys.length && !specsChanged) { setBusy(false); return onClose(); }
        await updateDatabaseRow(ENDPOINT, code, {
          ...Object.fromEntries(changedKeys.map((key) => [key, draft[key].trim()])),
          // Kèm bản lúc mở để BE gộp: quy cách người khác vừa thêm khi gán mã không bị mất.
          ...(specsChanged ? { thuoc_tinh_kha_dung: specs, thuoc_tinh_kha_dung_goc: beforeSpecs } : {}),
        });
        notify(t("catalogUpdated", { catalog: t("productLower") }), "success");
        const changes = changedKeys.map((key) => `${t(LABEL[key])}: ${before[key].trim() || "(trống)"} → ${draft[key].trim() || "(trống)"}`)
          .concat(specsChanged ? [`${t("productAttributes")}: ${specText(beforeSpecs)} → ${specText(specs)}`] : []);
        await onSaved({ startedAt, action: "UPDATE_MASTER_DATA", location: `/master-data/${ENDPOINT}`, detail: `Cập nhật ${t("productLower")} ${code}; thay đổi: ${changes.join(" | ")}` });
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t("catalogSaveError", { catalog: t("productLower") }), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-99999 flex justify-end">
      <div className="absolute inset-0 bg-gray-900/40" onClick={() => { if (!busy) onClose(); }} />
      <div role="dialog" aria-modal="true" aria-label={t(creating ? "productAdd" : canEdit ? "productEditTitle" : "productViewTitle")} className="relative flex h-full w-full flex-col bg-white shadow-xl dark:bg-gray-900 sm:max-w-xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">{t(creating ? "productAdd" : canEdit ? "productEditTitle" : "productViewTitle")}</h3>
            {!creating && product && (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
                <span className="font-mono font-semibold text-gray-900 dark:text-white">{product.vtf_itemcode}</span>
                <span>{t(`productSpecies_${product.species}`)}</span>
                <span>{t(`productState_${String(product.state).startsWith("C") ? "C" : "F"}`)}</span>
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label={t("close")} className="shrink-0 rounded-lg px-2 text-xl leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">×</button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5">
          {creating && section("productSectionCode", (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {select("species", SPECIES.map((value) => ({ value, labelKey: `productSpecies_${value}` })))}
                {select("state", [{ value: "F (Frozen)", labelKey: "productState_F" }, { value: "C (Chilled)", labelKey: "productState_C" }])}
                {field("cut_no", {})}
              </div>
              <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-white/[0.03] dark:text-gray-300">
                {t("productCodePreview")} <span className="font-mono font-semibold text-gray-900 dark:text-white">{previewCode}</span>
                <span className="mt-0.5 block text-gray-400">{t("productCutNoHint")}</span>
              </p>
            </>
          ))}
          {section("productSectionName", (
            <div className="grid grid-cols-1 gap-3">
              {/* Tham khảo tiếng Anh ghép từ danh mục (trạng thái · loài · nhóm · tên tiếng Anh, không có quy cách) — giúp đặt tên tiếng Việt (người dùng chốt 08/12/2026). */}
              {englishLabel(draft) && (
                <div className="min-w-0 rounded-lg border border-brand-100 bg-brand-50/60 px-3 py-2 text-xs dark:border-brand-500/20 dark:bg-brand-500/10">
                  <p className="font-semibold text-brand-700 dark:text-brand-300">{t("productEnglishLabel")}</p>
                  <p className="mt-0.5 break-words text-sm text-gray-800 dark:text-gray-100">{englishLabel(draft)}</p>
                </div>
              )}
              {field("name_vn", { required: creating, disabled: !creating, hint: "productNameVnHint" })}
              {field("name_vn_goc", {
                hint: "productNameVnOriginalHint",
                warning: nameMissing ? t("productNameMissing") : undefined,
              })}
              {field("name_en", { required: creating, disabled: !creating, hint: "productNameEnHint" })}
            </div>
          ))}
          {creating && section("productSectionGroup", (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {field("group_vn", {})}
              {field("group_en", {})}
            </div>
          ), t("productGroupRequired"))}
          {section("productAttributes", readOnly && !busy ? (
            specs.length
              ? <div className="flex flex-wrap gap-1.5">{specs.map((spec) => <span key={spec} className="rounded-lg border border-gray-200 px-2.5 py-1 text-sm dark:border-gray-700">{spec}</span>)}</div>
              : <p className="text-xs text-gray-400">{t("productAttributesEmpty")}</p>
          ) : (
            <ProductAttributesEditor values={specs} onChange={setSpecs} disabled={busy} />
          ))}
          {section("productSectionStatus", select("status", [{ value: "Active", labelKey: "productStatus_Active" }, { value: "Inactive", labelKey: "productStatus_Inactive" }], "productStatusHint"))}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800 sm:flex-row sm:justify-end sm:px-5">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t(canEdit ? "cancel" : "close")}</button>
          {canEdit && (
            <button type="button" onClick={() => void save()} disabled={busy} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">
              {busy ? t("saving") : t(creating ? "productAdd" : "save")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
