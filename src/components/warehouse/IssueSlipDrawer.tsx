"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { listCatalogRows } from "@/services/postgresShipmentApi";
import { createIssue, getCachedStock, getCachedWarehouseCustomers, listStock, listWarehouseCustomers, createWarehouseCustomer, type SlipDetail, type StockRow, type WarehouseCustomer } from "@/services/warehouseApi";
import { formatViNumber } from "@/utils/warehouseFormat";
import VehicleFields, { useTripSuggestions } from "@/components/warehouse/VehicleFields";
import { emptyTrip, tripPayload, type TripValue } from "@/utils/vehicleTrip";
import { ProcessBar, ProcessRail, type ProcessStep } from "@/components/common/ProcessSteps";

const INPUT = "h-9 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2.5 text-[15px] text-gray-800 outline-none focus:border-brand-400 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const num = (value: number, digits = 3) => formatViNumber(Number(value || 0), digits);
const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().trim();

/**
 * Ô khách hàng một dòng (người dùng chốt 21/11/2026: đơn giản): gõ tên → chọn khách có sẵn, hoặc "+ Thêm khách hàng mới" ngay trong danh sách.
 * × bỏ chọn (yêu cầu không ghi khách hàng).
 */
/**
 * Ô chọn khách hàng (gõ để lọc theo tên / MST). onCreate có thì cho thêm nhanh khách mới; không có (vd form bán hàng) thì chỉ chọn.
 * detailed (trang tạo / sửa đơn bán — người dùng chốt 14/12/2026): lọc thêm theo tên công ty; mỗi dòng gợi ý hai dòng — MST rồi tên khách, dưới là tên công ty ·
 * địa chỉ (chữ xám); chọn xong hiện khối thông tin khách (MST · tên công ty · địa chỉ) dưới ô. Không detailed (Kho, Biểu mẫu) giữ như cũ.
 */
export function CustomerPicker({ customers, value, disabled, onChange, onCreate, detailed = false }: {
  customers: Array<Pick<WarehouseCustomer, "id_khach_hang" | "ten_khach_hang" | "ma_so_thue"> & { ten_cong_ty?: string | null; dia_chi?: string | null }>;
  value: string;
  disabled: boolean;
  onChange: (id: string) => void;
  onCreate?: (name: string) => Promise<void>;
  detailed?: boolean;
}) {
  const { t } = useLanguage();
  const selected = customers.find((item) => item.id_khach_hang === value) || null;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!boxRef.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const text = open ? query : selected?.ten_khach_hang || "";
  const key = fold(query);
  const matches = customers.filter((item) => !key || [item.ten_khach_hang, item.ma_so_thue, detailed ? item.ten_cong_ty : null].some((field) => fold(field || "").includes(key))).slice(0, 8);
  const exact = customers.some((item) => fold(item.ten_khach_hang) === key);
  const pick = (id: string) => { onChange(id); setOpen(false); setQuery(""); };
  const create = async () => {
    const name = query.trim();
    if (!name || adding || !onCreate) return;
    setAdding(true);
    try { await onCreate(name); setOpen(false); setQuery(""); } catch { /* đã báo lỗi; giữ tên đang gõ để sửa */ } finally { setAdding(false); }
  };
  return (
    <div ref={boxRef} className="relative">
      <div className="relative mt-1">
        <input
          value={text}
          disabled={disabled || adding}
          onFocus={() => { setQuery(""); setOpen(true); }}
          onBlur={() => setOpen(false)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && open) { event.preventDefault(); setOpen(false); }
            if (event.key === "Enter") {
              event.preventDefault();
              if (matches.length === 1 && key) pick(matches[0].id_khach_hang);
              else if (key && !exact) void create();
            }
          }}
          placeholder={t(detailed ? "slCustomerSearch" : "whIssueCustomerSearch")}
          aria-label={t("whSlipCustomer")}
          aria-expanded={open}
          aria-controls={listId}
          role="combobox"
          className={`${INPUT} pr-8`}
        />
        {(selected || query) && !disabled && (
          <button type="button" onClick={() => { onChange(""); setQuery(""); }} aria-label={t("whIssueCustomerClear")} className="absolute inset-y-0 right-0 px-2.5 text-lg leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">×</button>
        )}
      </div>
      {open && (
        <ul id={listId} role="listbox" className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 text-[15px] shadow-lg dark:border-gray-700 dark:bg-gray-900">
          {matches.map((item) => (
            <li key={item.id_khach_hang}>
              <button type="button" role="option" aria-selected={item.id_khach_hang === value} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(item.id_khach_hang)} className={`block w-full min-w-0 px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/[0.04] ${item.id_khach_hang === value ? "font-semibold text-brand-600 dark:text-brand-300" : "text-gray-800 dark:text-gray-200"}`}>
                {detailed ? (
                  // Bán hàng: MST đứng đầu rồi mới tới tên khách (người dùng chốt 14/12/2026).
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="shrink-0 text-[13px] font-normal tabular-nums text-gray-500 dark:text-gray-400">{t("whIssueTaxCode")} {item.ma_so_thue || "—"}</span>
                    <span className="min-w-0 truncate">{item.ten_khach_hang}</span>
                  </span>
                ) : (
                  <span className="flex min-w-0 items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate">{item.ten_khach_hang}</span>
                    {item.ma_so_thue && <span className="shrink-0 text-[13px] font-normal text-gray-400">{t("whIssueTaxCode")} {item.ma_so_thue}</span>}
                  </span>
                )}
                {detailed && (item.ten_cong_ty || item.dia_chi) && (
                  <span className="block truncate text-[13px] font-normal text-gray-500 dark:text-gray-400" title={[item.ten_cong_ty, item.dia_chi].filter(Boolean).join(" · ")}>
                    {[item.ten_cong_ty, item.dia_chi].filter(Boolean).join(" · ")}
                  </span>
                )}
              </button>
            </li>
          ))}
          {matches.length === 0 && !key && <li className="px-3 py-2 text-gray-400">{t("whIssueCustomerEmpty")}</li>}
          {key && !exact && onCreate && (
            <li className="border-t border-gray-100 dark:border-gray-800">
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => void create()} disabled={adding} className="w-full px-3 py-2 text-left font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:text-brand-300 dark:hover:bg-brand-500/10">
                {adding ? t("whIssueAdding") : t("whIssueCustomerAddNew", { name: query.trim() })}
              </button>
            </li>
          )}
        </ul>
      )}
      {detailed && selected && !open && (
        // Thông tin khách đã chọn: tên công ty (in giấy tờ) · MST · địa chỉ; ô trống ghi "—" để biết còn thiếu.
        <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 rounded-lg bg-gray-50 px-3 py-2 text-[13px] dark:bg-white/[0.03] sm:grid-cols-[auto_minmax(0,1fr)]">
          {([[t("whIssueTaxCode"), selected.ma_so_thue], [t("customerCompanyName"), selected.ten_cong_ty], [t("slCustomerAddress"), selected.dia_chi]] as const).map(([label, field]) => (
            <div key={label} className="contents">
              <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
              <dd className="min-w-0 break-words text-gray-800 max-sm:mb-1 dark:text-gray-200">{field || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** Số thùng xuất của lô (yêu cầu xuất chỉ thùng — người dùng chốt 21/11/2026: kho quản lý và xuất bằng thùng, không lưu kg). */
type LotPick = { cartons: string };
/** Khoá dòng tồn = kho × lô (một lô có thể có tồn ở nhiều kho — lô xác định theo SKU, không theo kho). */
const lotKey = (row: StockRow) => `${row.id_kho}|${row.id_lo}`;
/** Khoá sản phẩm của lô (lọc theo tên sản phẩm). */
const productKey = (row: StockRow) => row.vtf_itemcode || row.sku;

/**
 * Tạo yêu cầu xuất kho (Kho › Yêu cầu nhập xuất, tab Yêu cầu xuất — người dùng chốt 21/11/2026, form gọn):
 * ① Thông tin: khách hàng (một ô gõ tìm / thêm mới), số đơn hàng, ghi chú.
 * ② Chọn hàng: lọc theo tên sản phẩm + kho; bảng lô còn khả dụng (cùng mặt hàng xếp hạn gần trước) có HĐ · container,
 *    HSD, khả dụng, ô số thùng xuất (chuẩn là thùng; gõ số là chọn lô, kg tự chia theo thùng, sửa được). Một yêu cầu một kho: chọn lô đầu tiên
 *    là chốt kho, lô kho khác bị khoá. Khung "Quy đổi kg → thùng" chỉ là công cụ tính khi đã chọn một sản phẩm, không tự điền.
 * Chân bảng: tổng đã chọn + Tạo yêu cầu. BE kiểm tồn khả dụng khi tạo và khi xác nhận.
 */
export default function IssueSlipDrawer({ onClose, onChanged, onCreated }: {
  onClose: () => void;
  onChanged?: (slip: SlipDetail) => void;
  /** Tạo xong: trang mở luôn bảng trượt của yêu cầu vừa tạo (upload bằng chứng + xác nhận). Không truyền thì chỉ đóng. */
  onCreated?: (code: string) => void;
}) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { confirm } = useSystemConfirm();
  const { notify } = useSystemNotification();
  const [warehouses, setWarehouses] = useState<Array<{ id_kho: string; ten_kho: string }>>([]);
  // Tồn kho / khách hàng đã tải gần đây (bộ nhớ của warehouseApi, xoá sau mỗi thao tác ghi kho): hiện ngay, đọc lại nền. BE kiểm tồn khả
  // dụng khi tạo yêu cầu nên số cũ vài giây không gây xuất vượt.
  const [customers, setCustomers] = useState<WarehouseCustomer[]>(() => getCachedWarehouseCustomers() || []);
  const [rows, setRows] = useState<StockRow[]>(() => getCachedStock() || []);
  const [loading, setLoading] = useState(() => !getCachedStock());
  const [busy, setBusy] = useState(false);
  const [customer, setCustomer] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [note, setNote] = useState("");
  // Chuyến xe (BE phieu_kho.thong_tin_xe): biển số bắt buộc; biển đã từng chạy tự điền nhà xe + tài xế + SĐT (VehicleFields).
  const tripSuggestions = useTripSuggestions();
  const [trip, setTrip] = useState<TripValue>(emptyTrip);
  const [warehouse, setWarehouse] = useState("");
  const [product, setProduct] = useState("");
  const [picks, setPicks] = useState<Record<string, LotPick>>({});
  const [needKg, setNeedKg] = useState("");
  // Khách thêm nhanh trong lúc danh sách khách còn đang tải: giữ lại khi danh sách tải xong (danh sách đó đọc trước khi thêm).
  const addedCustomers = useRef<WarehouseCustomer[]>([]);

  useEffect(() => {
    Promise.all([
      listCatalogRows<{ id_kho: string; ten_kho: string }>("kho"),
      listStock(),
      listWarehouseCustomers(),
    ]).then(([nextWarehouses, stock, nextCustomers]) => {
      setWarehouses(nextWarehouses);
      setRows(stock);
      const loadedIds = new Set(nextCustomers.map((item) => item.id_khach_hang));
      const missing = addedCustomers.current.filter((item) => !loadedIds.has(item.id_khach_hang));
      setCustomers(missing.length
        ? [...nextCustomers, ...missing].sort((a, b) => a.ten_khach_hang.localeCompare(b.ten_khach_hang, "vi"))
        : nextCustomers);
    }).catch((error) => notify(error instanceof Error ? error.message : String(error), "error")).finally(() => setLoading(false));
  }, [notify]);

  // Đã chọn lô mà chưa tạo yêu cầu: hỏi trước khi đóng (×, nền, Esc, Huỷ).
  const hasPicks = Object.keys(picks).length > 0;
  const close = useCallback(async () => {
    if (busy) return;
    if (hasPicks && !(await confirm({ title: t("whSlipLeaveTitle"), message: t("whIssueLeaveMessage"), confirmText: t("whSlipLeaveConfirm"), tone: "danger" }))) return;
    onClose();
  }, [busy, hasPicks, confirm, t, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || busy || document.getElementById("system-confirm-title")) return;
      void close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, close]);

  /** Lô còn khả dụng, cùng mặt hàng đứng cạnh nhau, nhập trước đứng trước (không quản lý HSD — kho làm theo bao bì). */
  const stockRows = useMemo(() => rows
    .filter((row) => row.so_thung_kha_dung > 0)
    .sort((a, b) => (a.vtf_itemcode || a.sku).localeCompare(b.vtf_itemcode || b.sku)
      || (a.ngay_nhap || "").localeCompare(b.ngay_nhap || "")), [rows]);
  // Ô Kho đếm lô theo sản phẩm đang chọn; ô Sản phẩm chỉ hiện sản phẩm còn hàng ở kho đang chọn (tên A → Z).
  const lotCount = useMemo(() => {
    const count: Record<string, number> = {};
    for (const row of stockRows) if (!product || productKey(row) === product) count[row.id_kho] = (count[row.id_kho] || 0) + 1;
    return count;
  }, [stockRows, product]);
  const productOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; lots: number }>();
    for (const row of stockRows) {
      if (warehouse && row.id_kho !== warehouse) continue;
      const key = productKey(row);
      const item = map.get(key) || { key, label: row.name_vn ? `${row.name_vn} — ${key}` : key, lots: 0 };
      item.lots += 1;
      map.set(key, item);
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, "vi"));
  }, [stockRows, warehouse]);
  // Chỉ tính lại khi đổi lựa chọn / bộ lọc (không lọc lại cả danh sách lô ở mỗi lần render).
  const pickedRows = useMemo(() => stockRows.filter((row) => picks[lotKey(row)]), [stockRows, picks]);
  // Một yêu cầu một kho: kho của lô chọn đầu tiên.
  const issueWarehouse = pickedRows[0]?.id_kho || "";
  const issueWarehouseName = pickedRows[0]?.ten_kho || issueWarehouse;
  const visible = useMemo(() => stockRows.filter((row) => (!warehouse || row.id_kho === warehouse) && (!product || productKey(row) === product)), [stockRows, warehouse, product]);
  const totalCartons = useMemo(() => pickedRows.reduce((sum, row) => sum + (Number(picks[lotKey(row)].cartons) || 0), 0), [pickedRows, picks]);

  // Công cụ quy đổi kg → thùng (chỉ tham khảo): khi danh sách đang hiện còn một mặt hàng.
  const convert = useMemo(() => {
    if (new Set(visible.map(productKey)).size !== 1) return null;
    const sum = visible.reduce((acc, row) => ({ kg: acc.kg + Math.max(0, Number(row.so_kg_kha_dung) || 0), cartons: acc.cartons + Math.max(0, Number(row.so_thung_kha_dung) || 0) }), { kg: 0, cartons: 0 });
    return sum.cartons > 0 && sum.kg > 0 ? sum.kg / sum.cartons : null;
  }, [visible]);
  const needKgValue = Number(needKg);

  const blocked = (row: StockRow) => Boolean(issueWarehouse) && row.id_kho !== issueWarehouse;
  /** Gõ số thùng: có số là chọn lô (kg tự chia theo thùng), xoá trống là bỏ chọn. */
  const setCartons = (row: StockRow, value: string) => {
    if (blocked(row)) return;
    setPicks((current) => {
      const next = { ...current };
      if (value.trim() === "") delete next[lotKey(row)];
      else next[lotKey(row)] = { cartons: value };
      return next;
    });
  };
  /** Tick: chọn cả phần khả dụng của lô / bỏ chọn. */
  const toggle = (row: StockRow) => {
    if (picks[lotKey(row)]) setCartons(row, "");
    else setCartons(row, String(Math.max(0, Number(row.so_thung_kha_dung) || 0)));
  };

  const addCustomer = async (name: string) => {
    try {
      const added = await createWarehouseCustomer({ ten_khach_hang: name });
      addedCustomers.current.push(added);
      setCustomers((current) => [...current, added].sort((a, b) => a.ten_khach_hang.localeCompare(b.ten_khach_hang, "vi")));
      setCustomer(added.id_khach_hang);
      notify(t("whIssueCustomerAdded", { name: added.ten_khach_hang }), "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
      throw error;
    }
  };

  const save = async () => {
    if (!pickedRows.length) { notify(t("whIssueNeedLine"), "warning"); return; }
    if (pickedRows.some((row) => !(Number(picks[lotKey(row)].cartons) > 0))) { notify(t("whIssueNeedCartons"), "warning"); return; }
    if (!trip.bien_so.trim()) { notify(t("tripPlateRequired"), "warning"); return; }
    const invalid = pickedRows.find((row) => { const value = Number(picks[lotKey(row)].cartons); return !Number.isInteger(value) || value > Number(row.so_thung_kha_dung); });
    if (invalid) { notify(t("whIssueInvalidCartons", { product: invalid.name_vn || invalid.vtf_itemcode, available: num(invalid.so_thung_kha_dung, 0) }), "warning"); return; }
    if (!(await confirm({ title: t("whIssueCreateTitle"), message: t("whIssueCreateMessage"), confirmText: t("whIssueCreateAction") }))) return;
    setBusy(true);
    try {
      const slip = await createIssue({
        id_kho: issueWarehouse,
        id_khach_hang: customer || null,
        so_don_hang: orderNo.trim(),
        thong_tin_xe: tripPayload(trip),
        ghi_chu: note.trim(),
        lines: pickedRows.map((row) => ({ id_lo: row.id_lo, so_thung: picks[lotKey(row)].cartons })),
      });
      onChanged?.(slip);
      notify(t("whIssueCreated", { code: slip.so_phieu }), "success");
      if (onCreated) onCreated(slip.so_phieu);
      else onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally { setBusy(false); }
  };

  if (!can("warehouse", "edit")) return null;
  // Node trạng thái như bảng YCN / YCX (components/common/ProcessSteps, người dùng chốt 09/12/2026): form này là ① Tạo yêu cầu; ② Gửi email kho / ③ File
  // xác nhận làm ở bảng trượt của yêu cầu vừa tạo (onCreated mở luôn) nên khoá ở đây.
  const customerName = customers.find((item) => item.id_khach_hang === customer)?.ten_khach_hang || "";
  const steps: ProcessStep<1 | 2 | 3>[] = [
    {
      key: 1, label: t("whNode1"), marker: 1, status: "current", badge: t("whNodeTodo"), sub: t("whNode1Hint"),
      details: [
        customerName,
        trip.bien_so.trim() ? `🚚 ${trip.bien_so.trim()}${trip.nha_xe ? ` · ${trip.nha_xe}` : ""}` : t("whNodeNoPlate"),
        pickedRows.length ? `${t("whIssueSummary", { lots: pickedRows.length, cartons: num(totalCartons, 0) })} · ${issueWarehouseName}` : t("whIssueSummaryEmpty"),
      ].filter(Boolean),
    },
    { key: 2, label: t("whNode2"), marker: 2, status: "todo", sub: t("whNodeAfterCreate"), disabled: true },
    { key: 3, label: t("whNode3"), marker: 3, status: "todo", sub: t("whNodeAfterCreate"), disabled: true },
  ];
  const SECTION = "text-[15px] font-semibold text-gray-900 dark:text-white";
  const BLOCK = "rounded-xl border border-gray-200 p-3 dark:border-gray-700 sm:p-4";
  const LABEL = "text-[13px] font-medium text-gray-500 dark:text-gray-400";
  return (
    <div className="fixed inset-0 z-99999 flex justify-end">
      <div className="absolute inset-0 bg-gray-900/40" onClick={() => void close()} />
      <div role="dialog" aria-modal="true" aria-label={t("whIssueCreate")} className="relative flex h-full w-full flex-col bg-white shadow-xl dark:bg-gray-900 sm:max-w-3xl lg:max-w-6xl">
        <div className="border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">{t("whIssueCreate")}</h2>
            <button type="button" onClick={() => void close()} disabled={busy} aria-label={t("close")} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-xl leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">×</button>
          </div>
          <ProcessBar label={t("whNodesTitle")} steps={steps} selected={1} onSelect={() => {}} mobileCols={3} className="mt-2 lg:hidden" />
        </div>

        <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-gray-100 bg-gray-50/70 px-3 py-4 dark:border-gray-800 dark:bg-white/[0.02] lg:block xl:w-72">
          <ProcessRail title={t("whNodesTitle")} steps={steps} selected={1} onSelect={() => {}} />
        </aside>
        <div className="@container min-h-0 min-w-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Một khối như bảng YCN / YCX (người dùng chốt 09/12/2026 — ô bắt buộc lên trước, gọn để phần chọn hàng lên cao): hàng chính Khách hàng ·
              Biển số · Nhà xe; "＋ Thông tin tài xế (nếu có)" thu gọn; Số PO · Ghi chú. Kho chốt theo lô chọn đầu tiên ở phần Chọn hàng. */}
          <section className={`@container space-y-3 ${BLOCK}`}>
            <h3 className={SECTION}>{t("whIssueInfoSection")}</h3>
            <VehicleFields suggestions={tripSuggestions} value={trip} disabled={busy}
              onChange={(patch) => setTrip((current) => ({ ...current, ...patch }))} labelClass={LABEL} inputClass={INPUT}
              lead={(
                <div className={`min-w-0 ${LABEL}`}>
                  {t("whSlipCustomer")}
                  <CustomerPicker customers={customers} value={customer} disabled={busy} onChange={setCustomer} onCreate={addCustomer} />
                </div>
              )} />
            <div className="grid grid-cols-1 gap-3 @md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <label className={`min-w-0 ${LABEL}`}>{t("whIssueOrderNo")}
                <input value={orderNo} onChange={(event) => setOrderNo(event.target.value)} disabled={busy} maxLength={100} className={`mt-1 ${INPUT}`} />
              </label>
              <label className={`min-w-0 ${LABEL}`}>{t("whSlipNote")}
                <input value={note} onChange={(event) => setNote(event.target.value)} disabled={busy} maxLength={500} className={`mt-1 ${INPUT}`} />
              </label>
            </div>
          </section>

          {/* ② Chọn hàng xuất */}
          <section className="space-y-3">
            <h3 className={SECTION}>{t("whIssuePickSection")}</h3>
            {/* Lọc theo tên sản phẩm + kho; mỗi ô chỉ hiện lựa chọn còn hàng theo ô kia (kèm số lô). */}
            <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-[minmax(0,1fr)_16rem]">
              <label className={LABEL}>{t("whStockProducts")}
                <select value={product} onChange={(event) => setProduct(event.target.value)} disabled={busy} className={`mt-1 ${INPUT}`}>
                  <option value="">{t("whIssueAllProducts")}</option>
                  {productOptions.map((item) => <option key={item.key} value={item.key}>{t("whIssueWarehouseOption", { name: item.label, lots: item.lots })}</option>)}
                </select>
              </label>
              <label className={LABEL}>{t("whSlipWarehouse")}
                <select value={warehouse} onChange={(event) => {
                  const next = event.target.value;
                  setWarehouse(next);
                  // Sản phẩm đang chọn không có ở kho mới → bỏ lọc sản phẩm (tránh bảng trống).
                  if (next && product && !stockRows.some((row) => row.id_kho === next && productKey(row) === product)) setProduct("");
                }} disabled={busy} className={`mt-1 ${INPUT}`}>
                  <option value="">{t("whAllWarehouses")}</option>
                  {warehouses.filter((item) => lotCount[item.id_kho]).map((item) => <option key={item.id_kho} value={item.id_kho}>{t("whIssueWarehouseOption", { name: item.ten_kho, lots: lotCount[item.id_kho] })}</option>)}
                </select>
              </label>
            </div>

            {/* Công cụ quy đổi kg → thùng (nhỏ gọn, chỉ để tính — không điền vào yêu cầu). Rê chuột xem kg TB / thùng. */}
            <div
              title={convert ? t("whIssueKgPerCarton", { kg: num(convert, 1) }) : t("whIssueConvertPickProduct")}
              className="inline-flex max-w-full items-center gap-2 rounded-lg border border-gray-200 px-2 py-1 text-[13px] text-gray-600 dark:border-gray-700 dark:text-gray-300"
            >
              <span className="shrink-0">{t("whIssueConvertTitle")}</span>
              <input type="number" min={0} step="0.001" inputMode="decimal" value={needKg} onChange={(event) => setNeedKg(event.target.value)} disabled={!convert} placeholder="kg" aria-label={t("whIssueNeedKg")} className="h-7 w-20 min-w-0 rounded-md border border-gray-200 bg-white px-2 text-[13px] text-gray-800 outline-none focus:border-brand-400 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
              {convert
                ? needKgValue > 0 && <span className="shrink-0 font-semibold tabular-nums text-brand-700 dark:text-brand-300">{t("whIssueConvertResult", { cartons: num(needKgValue / convert, 1) })}</span>
                : <span className="truncate text-gray-400">{t("whIssueConvertPickProduct")}</span>}
            </div>

            {issueWarehouse && <p className="text-[13px] text-gray-500">{t("whIssueLockedWarehouse", { name: issueWarehouseName })}</p>}

            {loading ? (
              <p className="py-8 text-center text-[15px] text-gray-400">{t("whSlipLoading")}</p>
            ) : stockRows.length === 0 ? (
              <p className="rounded-lg border border-dashed border-gray-200 py-8 text-center text-[15px] text-gray-400 dark:border-gray-700">{t("whIssueNoStock")}</p>
            ) : visible.length === 0 ? (
              <p className="rounded-lg border border-dashed border-gray-200 py-8 text-center text-[15px] text-gray-400 dark:border-gray-700">{t("whIssueNoMatch")}</p>
            ) : (
              <>
                {/* Điện thoại: thẻ */}
                <div className="space-y-2 @3xl:hidden">
                  {visible.map((row) => {
                    const pick = picks[lotKey(row)];
                    const locked = blocked(row);
                    return (
                      <div key={lotKey(row)} className={`rounded-lg border p-3 ${pick ? "border-brand-300 bg-brand-50/30 dark:border-brand-500/40 dark:bg-brand-500/5" : "border-gray-200 dark:border-gray-700"} ${locked ? "opacity-50" : ""}`}>
                        <label className="flex gap-2 text-[15px]">
                          <input type="checkbox" checked={Boolean(pick)} disabled={locked || busy} onChange={() => toggle(row)} className="mt-0.5" />
                          <span className="min-w-0 flex-1">
                            <span className="font-mono text-[13px] font-semibold text-gray-900 dark:text-white">{row.vtf_itemcode || row.sku}</span>
                            <span className="block text-gray-800 dark:text-gray-200">{row.name_vn || ""}{row.quy_cach.length ? ` · ${row.quy_cach.join(", ")}` : ""}</span>
                            <span className="block break-words text-[13px] text-gray-500">{[row.ma_hop_dong, row.ma_container, row.ten_kho].filter(Boolean).join(" · ")}</span>
                          </span>
                        </label>
                        <div className="mt-2 grid grid-cols-2 gap-2 text-[13px]">
                          <div className="col-span-2 text-right text-gray-600 dark:text-gray-300">{t("whIssueAvailableShort", { cartons: num(row.so_thung_kha_dung, 0) })}</div>
                          <label className={`${LABEL} col-span-2`}>{t("whIssueCartons")}
                            <input type="number" min={0} step={1} value={pick?.cartons ?? ""} disabled={locked || busy} onChange={(event) => setCartons(row, event.target.value)} className={`mt-1 ${INPUT}`} />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Từ tablet: bảng */}
                <div className="hidden overflow-x-auto custom-scrollbar rounded-lg border border-gray-200 dark:border-gray-700 @3xl:block">
                  <table className="w-full min-w-[760px] text-[15px]">
                    <thead className="bg-gray-50 text-[13px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                      <tr>
                        <th className="w-10 px-3 py-2" />
                        <th className="px-3 py-2 text-left font-medium">{t("whSlipProduct")}</th>
                        <th className="px-3 py-2 text-left font-medium">{t("whSlipSource")}</th>
                        <th className="px-3 py-2 text-left font-medium">{t("whSlipWarehouse")}</th>
                        <th className="px-3 py-2 text-right font-medium">{t("whIssueColAvailable")}</th>
                        <th className="w-28 px-3 py-2 text-left font-medium">{t("whIssueCartons")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {visible.map((row) => {
                        const pick = picks[lotKey(row)];
                        const locked = blocked(row);
                        return (
                          <tr key={lotKey(row)} title={locked ? t("whIssueOtherWarehouse") : undefined} className={`align-top ${pick ? "bg-brand-50/40 dark:bg-brand-500/5" : ""} ${locked ? "opacity-50" : ""}`}>
                            <td className="px-3 py-2.5"><input type="checkbox" checked={Boolean(pick)} disabled={locked || busy} onChange={() => toggle(row)} aria-label={row.vtf_itemcode || row.sku} /></td>
                            <td className="px-3 py-2.5">
                              <p className="font-mono text-[13px] font-semibold text-gray-900 dark:text-white">{row.vtf_itemcode || row.sku}</p>
                              <p className="text-gray-800 dark:text-gray-200">{row.name_vn || ""}</p>
                              {row.quy_cach.length > 0 && <p className="text-[13px] text-gray-500">{row.quy_cach.join(", ")}</p>}
                            </td>
                            <td className="px-3 py-2.5 text-gray-700 dark:text-gray-300">
                              <p>{row.ma_hop_dong || "—"}</p>
                              {row.ma_container && <p className="text-[13px] text-gray-500">{row.ma_container}</p>}
                            </td>
                            <td className="px-3 py-2.5 text-gray-700 dark:text-gray-300">{row.ten_kho || row.id_kho}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">
                              <p className="font-semibold text-gray-900 dark:text-white">{num(row.so_thung_kha_dung, 0)} {t("whSlipCartonsUnit")}</p>
                            </td>
                            <td className="px-3 py-2.5"><input type="number" min={0} step={1} value={pick?.cartons ?? ""} disabled={locked || busy} onChange={(event) => setCartons(row, event.target.value)} aria-label={t("whIssueCartons")} className={INPUT} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
        </div>

        {/* Chân: tổng đã chọn + thao tác. */}
        <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-3 dark:border-gray-800 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="min-w-0 text-[15px] text-gray-600 dark:text-gray-300">
            {pickedRows.length
              ? <><span className="font-semibold text-gray-900 dark:text-white">{t("whIssueSummary", { lots: pickedRows.length, cartons: num(totalCartons, 0) })}</span> · {t("whIssueFrom", { name: issueWarehouseName })}</>
              : t("whIssueSummaryEmpty")}
            {/* Ô bắt buộc còn thiếu — thấy trước khi bấm Tạo (cùng điều kiện với save()). */}
            {!trip.bien_so.trim() && <span className="block text-[13px] text-warning-700 dark:text-warning-400">{t("whFooterMissing", { fields: t("whSlipPlate") })}</span>}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" onClick={() => void close()} disabled={busy} className="rounded-lg border border-gray-200 px-4 py-2 text-[15px] font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
            <button type="button" onClick={() => void save()} disabled={busy || !pickedRows.length} className="rounded-lg bg-brand-500 px-4 py-2 text-[15px] font-semibold text-white hover:bg-brand-600 disabled:opacity-50">{busy ? t("saving") : t("whIssueCreateAction")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
