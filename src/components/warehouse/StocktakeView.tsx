"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import StocktakeDrawer, { StocktakeKindBadge, StocktakeStatusBadge } from "@/components/warehouse/StocktakeDrawer";
import StocktakeProductView from "@/components/warehouse/StocktakeProductView";
import StocktakeTraceView from "@/components/warehouse/StocktakeTraceView";
import { createStocktakes, getStocktakeSources, listStocktakes, type StocktakeKind, type StocktakeSources, type StocktakeSummary } from "@/services/warehouseApi";
import { formatViNumber, formatViShortDateTime } from "@/utils/warehouseFormat";

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-[15px] text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const num = (value: number) => formatViNumber(Number(value || 0), 0);
const when = (value: string | null) => (value ? formatViShortDateTime(value) : "—");
const DAY_MS = 24 * 3600 * 1000;

interface Props {
  warehouses: Array<{ id_kho: string; ten_kho: string }>;
  /** Mở sẵn phần Truy xuất kiểm kê (link cũ ?tab=truy_xuat). */
  initialTrace?: boolean;
}

/**
 * Tab Kiểm kê (bản gọn, người dùng chốt 03/12/2026): danh sách phiếu + nút Tạo lệnh. Tạo lệnh = chọn kho (thấy giờ thẻ kho đã nạp BigQuery) → BE
 * tạo phiếu và lấy số luôn → mở phiếu để rà hàng lệch và chốt. Bấm một dòng → chi tiết phiếu mở ngay dưới dòng (StocktakeDrawer inline — người dùng chốt
 * 08/12/2026, không mở modal); bấm lại / "Thu gọn" để đóng; một lúc mở một phiếu, còn thay đổi chưa lưu thì hỏi trước khi đổi phiếu.
 */
export default function StocktakeView({ warehouses, initialTrace = false }: Props) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { confirm } = useSystemConfirm();
  const canEdit = can("warehouseStocktake", "edit");
  // thang: YYYY-MM — lọc theo tháng của mốc kiểm kê (người dùng chốt 08/12/2026); trống = mọi tháng.
  const [filter, setFilter] = useState({ id_kho: "", trang_thai: "", thang: "" });
  const [rows, setRows] = useState<StocktakeSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [creating, setCreating] = useState<StocktakeKind | null>(null);
  // Xem theo kho (danh sách phiếu — như cũ) / theo sản phẩm (đợt kiểm kê cùng ngày gộp theo mặt hàng — người dùng chốt 10/12/2026).
  const [viewBy, setViewBy] = useState<"warehouse" | "product">("warehouse");
  // Truy xuất kiểm kê (người dùng chốt 10/12/2026: không còn là tab riêng — nút nhỏ "Truy xuất kiểm kê" ở đầu tab, mở thay chỗ danh sách, có nút quay lại).
  const [tracing, setTracing] = useState(initialTrace);
  // Tạo lệnh xong thì cách xem theo sản phẩm tải lại (đợt mới).
  const [productKey, setProductKey] = useState(0);
  const changed = useRef(false);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError("");
    try {
      const result = await listStocktakes(filter);
      if (seq === loadSeq.current) setRows(result);
    } catch (loadError) {
      if (seq === loadSeq.current) setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [filter]);
  useEffect(() => { void load(); }, [load]);

  const dirtyRef = useRef(false);
  const onDirtyChange = useCallback((dirty: boolean) => { dirtyRef.current = dirty; }, []);
  const closeDrawer = () => {
    setOpenCode(null);
    dirtyRef.current = false;
    if (changed.current) { changed.current = false; void load(); }
  };
  // Bấm dòng: mở dưới dòng / bấm lại thu gọn / đổi sang phiếu khác. Còn sửa chưa lưu thì hỏi trước (nút "Thu gọn" trong phiếu tự hỏi).
  const toggleRow = async (code: string) => {
    if (openCode && dirtyRef.current
      && !(await confirm({ title: t("whSlipLeaveTitle"), message: t("whSlipLeaveMessage"), confirmText: t("whSlipLeaveConfirm"), tone: "danger" }))) return;
    if (openCode === code) { closeDrawer(); return; }
    dirtyRef.current = false;
    if (changed.current) { changed.current = false; void load(); }
    setOpenCode(code);
  };
  const detailPanel = (code: string) => (
    <StocktakeDrawer key={code} code={code} inline onClose={closeDrawer} onChanged={() => { changed.current = true; }} onDirtyChange={onDirtyChange} />
  );

  const diffText = (row: StocktakeSummary) => (!row.ngay_lay_so ? t("stNotFetched") : row.so_dong_lech ? t("stDiffLines", { count: num(row.so_dong_lech) }) : t("stMatch"));

  // Từ cách xem theo sản phẩm bấm mã phiếu: về danh sách theo kho (bỏ lọc để chắc thấy phiếu) và mở phiếu đó ngay dưới dòng.
  const openFromProduct = (code: string) => {
    setFilter({ id_kho: "", trang_thai: "", thang: "" });
    setViewBy("warehouse");
    setOpenCode(code);
  };

  if (tracing) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={() => setTracing(false)} className="text-[15px] font-semibold text-brand-600 hover:underline dark:text-brand-300">‹ {t("stTraceBack")}</button>
        <StocktakeTraceView warehouses={warehouses} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label={t("stViewBy")} className="inline-flex items-center gap-1 text-[15px]">
          <span className="mr-1 text-gray-500">{t("stViewBy")}:</span>
          {(["warehouse", "product"] as const).map((mode) => (
            <button key={mode} type="button" onClick={() => setViewBy(mode)} aria-pressed={viewBy === mode}
              className={`min-h-10 rounded-lg px-3.5 py-1.5 font-semibold ${viewBy === mode ? "bg-brand-500 text-white" : "border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]"}`}>
              {t(mode === "warehouse" ? "stViewWarehouse" : "stViewProduct")}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setTracing(true)} className="text-[13px] font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("stTraceTab")} ›</button>
        </div>
        {viewBy === "product" && canEdit && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setCreating("dau_ky")} className="rounded-lg border border-brand-300 px-4 py-2 text-[15px] font-semibold text-brand-700 hover:bg-brand-50 dark:border-brand-500/50 dark:text-brand-300 dark:hover:bg-brand-500/10">＋ {t("stCreateOpening")}</button>
            <button type="button" onClick={() => setCreating("trong_ky")} className="rounded-lg bg-brand-500 px-4 py-2 text-[15px] font-semibold text-white hover:bg-brand-600">＋ {t("stCreatePeriodic")}</button>
          </div>
        )}
      </div>

      {viewBy === "product" ? <StocktakeProductView key={productKey} onOpenStocktake={openFromProduct} /> : (
      <>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <select value={filter.id_kho} onChange={(event) => setFilter((current) => ({ ...current, id_kho: event.target.value }))} aria-label={t("whSlipWarehouse")} className={`${INPUT} sm:w-44`}>
            <option value="">{t("whAllWarehouses")}</option>
            {warehouses.map((row) => <option key={row.id_kho} value={row.id_kho}>{row.ten_kho}</option>)}
          </select>
          <select value={filter.trang_thai} onChange={(event) => setFilter((current) => ({ ...current, trang_thai: event.target.value }))} aria-label={t("whSlipStatus")} className={`${INPUT} sm:w-40`}>
            <option value="">{t("whSlipAllStatuses")}</option>
            {(["dang_kiem", "da_chot", "huy"] as const).map((status) => <option key={status} value={status}>{t(`stStatus_${status}`)}</option>)}
          </select>
          <div className="col-span-2 flex min-w-0 items-center gap-1 sm:col-span-1">
            <input type="month" value={filter.thang} onChange={(event) => setFilter((current) => ({ ...current, thang: event.target.value }))} aria-label={t("stMonth")} title={t("stMonth")} className={`${INPUT} sm:w-44`} />
            {filter.thang && <button type="button" onClick={() => setFilter((current) => ({ ...current, thang: "" }))} className="h-10 shrink-0 px-2 text-[13px] font-semibold text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">{t("stAllMonths")}</button>}
          </div>
        </div>
        {canEdit && (
          // Hai nút (người dùng chốt 10/12/2026). Kiểm kê đầu kỳ xong ở mọi kho thì XOÁ nút "đầu kỳ" bên dưới (người dùng tự xoá trong code) — chỉ còn "trong kỳ".
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setCreating("dau_ky")} className="rounded-lg border border-brand-300 px-4 py-2 text-[15px] font-semibold text-brand-700 hover:bg-brand-50 dark:border-brand-500/50 dark:text-brand-300 dark:hover:bg-brand-500/10">＋ {t("stCreateOpening")}</button>
            <button type="button" onClick={() => setCreating("trong_ky")} className="rounded-lg bg-brand-500 px-4 py-2 text-[15px] font-semibold text-white hover:bg-brand-600">＋ {t("stCreatePeriodic")}</button>
          </div>
        )}
      </div>

      {error && <p className="rounded-lg bg-error-50 px-3 py-2 text-[15px] text-error-700 dark:bg-error-500/10 dark:text-error-300">{error}</p>}

      {!rows ? (
        loading ? <p className="py-10 text-center text-[15px] text-gray-400">{t("whSlipLoading")}</p> : null
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-200 py-10 text-center text-[15px] text-gray-400 dark:border-gray-700">{t("stEmpty")}</p>
      ) : (
        <div aria-busy={loading} className={`transition-opacity ${loading ? "opacity-60" : ""}`}>
          <div className="space-y-2 md:hidden">
            {rows.map((row) => (
              <div key={row.so_kiem_ke} className={`overflow-hidden rounded-xl border bg-white dark:bg-gray-900 ${openCode === row.so_kiem_ke ? "border-brand-300 dark:border-brand-500/40" : "border-gray-200 dark:border-gray-800"}`}>
              <button type="button" onClick={() => void toggleRow(row.so_kiem_ke)} aria-expanded={openCode === row.so_kiem_ke} className="block w-full p-3 text-left">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-all text-[15px] font-semibold text-gray-900 dark:text-white">{row.so_kiem_ke}</span>
                  <span className="flex gap-1.5"><StocktakeKindBadge first={row.dau_ky} /><StocktakeStatusBadge status={row.trang_thai} /></span>
                </div>
                <p className="mt-1 truncate text-[13px] text-gray-600 dark:text-gray-300">{row.ten_kho || row.id_kho} · {when(row.moc_kiem_ke)}</p>
                <p className="mt-0.5 text-[13px] text-gray-500">{diffText(row)}</p>
              </button>
              {openCode === row.so_kiem_ke && detailPanel(row.so_kiem_ke)}
              </div>
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 md:block">
            <table className="w-full min-w-[640px] text-[15px]">
              <thead className="bg-gray-50 text-[13px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">{t("stCode")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("whSlipWarehouse")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("stMark")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("stColDiff")}</th>
                  <th className="px-3 py-2.5 text-left font-medium">{t("whSlipStatus")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {rows.map((row) => (
                  <Fragment key={row.so_kiem_ke}>
                  <tr onClick={() => void toggleRow(row.so_kiem_ke)} aria-expanded={openCode === row.so_kiem_ke} className={`cursor-pointer ${openCode === row.so_kiem_ke ? "bg-brand-50/60 dark:bg-brand-500/10" : "hover:bg-brand-50/40 dark:hover:bg-white/[0.03]"}`}>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span aria-hidden="true" className={`text-[11px] text-gray-400 transition-transform ${openCode === row.so_kiem_ke ? "rotate-90" : ""}`}>▶</span>
                        <span className="break-all font-semibold text-brand-600 dark:text-brand-300">{row.so_kiem_ke}</span>
                        <StocktakeKindBadge first={row.dau_ky} />
                      </span>
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2.5 text-gray-700 dark:text-gray-300">{row.ten_kho || row.id_kho}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-[13px] text-gray-700 dark:text-gray-300">{when(row.moc_kiem_ke)}</td>
                    <td className={`px-3 py-2.5 text-[13px] ${row.so_dong_lech ? "font-semibold text-warning-700 dark:text-warning-400" : "text-gray-500"}`}>{diffText(row)}</td>
                    <td className="px-3 py-2.5"><StocktakeStatusBadge status={row.trang_thai} /></td>
                  </tr>
                  {openCode === row.so_kiem_ke && (
                    <tr><td colSpan={5} className="max-w-0 p-0">{detailPanel(row.so_kiem_ke)}</td></tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length >= 300 && <p className="mt-2 text-[13px] text-gray-400">{t("stListLimit")}</p>}
        </div>
      )}

      </>
      )}

      {creating && (
        <CreateDialog
          kind={creating}
          onClose={() => setCreating(null)}
          onCreated={(codes) => {
            setCreating(null);
            setProductKey((value) => value + 1);
            void load();
            if (codes.length === 1) setOpenCode(codes[0]);
          }}
        />
      )}
    </div>
  );
}

/**
 * Hộp tạo lệnh (bản gọn): mỗi kho một dòng — ô chọn, tên kho, giờ thẻ kho đã nạp BigQuery (chưa có / cũ hơn 1 ngày tô vàng; kho đang kiểm khoá).
 * `kind`: đầu kỳ chỉ chọn kho chưa có phiếu đã chốt (`lan_chot_truoc` trống), trong kỳ chỉ kho đã chốt — kho không hợp loại khoá kèm lý do.
 * Bấm Tạo: BE tạo phiếu + lấy số BigQuery luôn.
 */
function CreateDialog({ kind, onClose, onCreated }: { kind: StocktakeKind; onClose: () => void; onCreated: (codes: string[]) => void }) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const [sources, setSources] = useState<StocktakeSources | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [openedAt] = useState(() => Date.now());
  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  useEffect(() => {
    let active = true;
    getStocktakeSources()
      .then((data) => { if (active) setSources(data); })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : String(loadError)); });
    return () => { active = false; };
  }, []);

  const submit = async () => {
    if (!selected.length) return;
    setBusy(true);
    setError("");
    try {
      const created = await createStocktakes({ id_kho: selected, loai: kind });
      notify(t("stCreated", { codes: created.map((item) => item.so_kiem_ke).join(", ") }), "success");
      for (const item of created) {
        if (item.lay_so_loi) notify(t("stFetchFailed", { warehouse: item.ten_kho, message: item.lay_so_loi.message }), "warning");
        if (item.cho_xac_nhan.length) notify(t("stCreatedPending", { warehouse: item.ten_kho, count: item.cho_xac_nhan.length }), "warning");
      }
      onCreated(created.map((item) => item.so_kiem_ke));
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : String(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-99999 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-gray-900/40" onClick={() => { if (!busy) onClose(); }} />
      <div role="dialog" aria-modal="true" aria-label={t(`stCreateTitle_${kind}`)} className="relative flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-xl dark:bg-gray-900 sm:rounded-2xl">
        <div className="border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">{t(`stCreateTitle_${kind}`)}</h3>
          <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">{t(`stCreateHint_${kind}`)}</p>
        </div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-4 py-3 sm:px-5">
          {sources?.bigquery_loi && <p className="rounded-lg bg-warning-50 px-3 py-2 text-[13px] text-warning-800 dark:bg-warning-500/10 dark:text-warning-200">{t("stFilesUnavailable", { message: sources.bigquery_loi.message })}</p>}
          {!sources && !error && <p className="py-6 text-center text-[13px] text-gray-400">{t("stLoadingFiles")}</p>}
          {(sources?.kho || []).map((row) => {
            const fileAt = row.the_kho?.thoi_diem_file ? new Date(row.the_kho.thoi_diem_file).getTime() : null;
            // Kho không hợp loại: đầu kỳ → kho đã có phiếu chốt; trong kỳ → kho chưa kiểm kê đầu kỳ.
            const wrongKind = kind === "dau_ky" ? Boolean(row.lan_chot_truoc) : !row.lan_chot_truoc;
            const locked = Boolean(row.dang_kiem) || wrongKind;
            const warn = !locked && (!row.the_kho || (fileAt !== null && openedAt - fileAt > DAY_MS));
            const checked = selected.includes(row.id_kho);
            const status = row.dang_kiem ? t("stOpenStocktake", { code: row.dang_kiem })
              : wrongKind ? t(kind === "dau_ky" ? "stOpeningDone" : "stOpeningMissing")
              : row.the_kho ? `${t("stFileShort")} ${when(row.the_kho.thoi_diem_file)}${fileAt !== null && openedAt - fileAt > DAY_MS ? ` · ${t("stFileStale")}` : ""}`
                : sources?.bigquery_loi ? t("stFileUnknown") : t("stNoStockFileShort");
            return (
              <label key={row.id_kho} className={`flex min-h-11 min-w-0 items-center gap-3 rounded-lg border px-3 py-2 ${locked ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${checked
                ? "border-brand-400 bg-brand-50 dark:border-brand-500/50 dark:bg-brand-500/10" : "border-gray-200 dark:border-gray-700"}`}>
                <input type="checkbox" checked={checked} disabled={busy || locked} onChange={() => toggle(row.id_kho)} className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-gray-900 dark:text-white" title={row.ten_kho}>{row.ten_kho}</span>
                <span className={`shrink-0 text-right text-[12px] ${warn ? "font-medium text-warning-700 dark:text-warning-400" : "text-gray-500"}`}>{status}</span>
              </label>
            );
          })}
          {error && <p role="alert" className="whitespace-pre-line rounded-lg bg-error-50 px-3 py-2 text-[13px] text-error-700 dark:bg-error-500/10 dark:text-error-300">{error}</p>}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800 sm:flex-row sm:justify-end sm:px-5">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-gray-200 px-4 py-2 text-[15px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
          <button type="button" onClick={() => void submit()} disabled={busy || !selected.length} className="rounded-lg bg-brand-500 px-5 py-2 text-[15px] font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? t("stCreating") : t("stCreateAction", { count: selected.length })}
          </button>
        </div>
      </div>
    </div>
  );
}
