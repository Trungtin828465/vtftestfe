"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SaveShortcutButton, useSaveShortcut } from "@/components/common/UnsavedChangesBar";
import CustomerFrameworkSection, { type CustomerFrameworkHandle } from "@/components/sales/CustomerFrameworkSection";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { recordActivity, startActivityTimer } from "@/services/activityLogApi";
import { createDatabaseRow, getDatabaseRow, updateDatabaseRow } from "@/services/postgresShipmentApi";
import type { FrameworkContract, SalesCustomer } from "@/services/salesApi";
import { frameworkList } from "@/utils/salesOrder";

// Cùng kiểu ô với form Danh mục › Khách hàng (master-data, nhánh customers).
const INPUT = "mt-1.5 h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-normal outline-none focus:border-brand-400 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
// Địa chỉ: cao bằng các ô khác (h-10, một dòng — người dùng chốt 14/12/2026), kéo giãn được khi dài; nửa bề ngang như Danh mục.
const AREA = "mt-1.5 h-10 min-h-10 w-full min-w-0 resize-y rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-normal outline-none focus:border-brand-400 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const ENDPOINT = "khach-hang";

/**
 * Các ô của khách hàng — cùng danh sách, cùng thứ tự với Danh mục › Khách hàng (master-data `customers`). Ô Ghi chú tạm ẩn như Danh mục (người dùng chốt 14/12/2026)
 * — không có trong FIELDS nên không gửi lên, giá trị cũ giữ nguyên.
 */
const FIELDS = [
  { key: "ten_khach_hang", labelKey: "customerNameShort", required: true },
  { key: "ten_cong_ty", labelKey: "customerCompanyName" },
  { key: "ma_so_thue", labelKey: "customerTaxCode", uppercase: true },
  { key: "so_dien_thoai", labelKey: "phoneNumber" },
  { key: "email", labelKey: "email" },
  { key: "nguoi_dai_dien", labelKey: "supplierRepresentative" },
  { key: "chuc_vu", labelKey: "supplierRepresentativeTitle" },
  { key: "so_tai_khoan", labelKey: "supplierBankAccount" },
  { key: "ngan_hang", labelKey: "supplierBankName" },
  { key: "dia_chi", labelKey: "address", multiline: true },
] as const;
type FieldKey = (typeof FIELDS)[number]["key"];
type Form = Record<FieldKey, string>;
const emptyForm = (): Form => Object.fromEntries(FIELDS.map((field) => [field.key, ""])) as Form;
const textOrNull = (value: unknown) => (value === null || value === undefined || value === "" ? null : String(value));

/** Quyền thêm / sửa khách hàng: như API khach-hang ở BE (rbac BUSINESS_ACCESS: Kho sửa hoặc Danh mục khách hàng sửa). */
export const useCanEditCustomers = () => {
  const { can } = useAuth();
  return can("catalogCustomers", "edit") || can("warehouse", "edit");
};

/**
 * Thêm / sửa khách hàng ngay trong màn bán hàng — GIỐNG bảng sửa của Danh mục › Khách hàng (người dùng chốt 14/12/2026): bảng trượt bên phải (điện thoại toàn
 * màn hình), cùng các ô (Ghi chú tạm ẩn), mục HĐNT (`CustomerFrameworkSection` — thêm mới cũng nhập được, upload sau khi tạo khách), hỏi xác nhận trước khi lưu,
 * nút Lưu dùng chung `SaveShortcutButton` + Ctrl / Cmd + S. node 0 "Thêm khách hàng mới", node 1 "Sửa thông tin khách". Ghi qua API danh mục khach-hang (BE
 * chặn theo quyền), nhật ký CREATE / UPDATE_MASTER_DATA như Danh mục. `customerId` có = sửa (đọc bản đầy đủ từ BE); onSaved nhận khách đã lưu (dạng SalesCustomer).
 */
export default function SalesCustomerDialog({ customerId, initialName = "", onClose, onSaved }: {
  customerId?: string;
  initialName?: string;
  onClose: () => void;
  onSaved: (customer: SalesCustomer) => void;
}) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { notify } = useSystemNotification();
  const { confirm } = useSystemConfirm();
  const [form, setForm] = useState<Form>(() => ({ ...emptyForm(), ten_khach_hang: initialName }));
  const [original, setOriginal] = useState<Form | null>(null);
  const [frameworks, setFrameworks] = useState<FrameworkContract[]>([]);
  const [loading, setLoading] = useState(Boolean(customerId));
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const frameworkRef = useRef<CustomerFrameworkHandle | null>(null);
  // Hàm đóng giữ trong ref: trang truyền hàm mới mỗi lần vẽ — không đọc lại khách.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  const readCustomer = async (id: string) => {
    const row = await getDatabaseRow<Record<string, unknown>>(ENDPOINT, id);
    setFrameworks(frameworkList(row.hop_dong_nguyen_tac as FrameworkContract | FrameworkContract[] | null | undefined));
    return row;
  };

  useEffect(() => {
    if (!customerId) return undefined;
    let alive = true;
    getDatabaseRow<Record<string, unknown>>(ENDPOINT, customerId)
      .then((row) => {
        if (!alive) return;
        const next = Object.fromEntries(FIELDS.map((field) => [field.key, String(row[field.key] ?? "")])) as Form;
        setForm(next);
        setOriginal(next);
        setFrameworks(frameworkList(row.hop_dong_nguyen_tac as FrameworkContract | FrameworkContract[] | null | undefined));
      })
      .catch((error) => { notify(error instanceof Error ? error.message : String(error), "error"); closeRef.current(); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [customerId, notify]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving && !document.getElementById("system-confirm-title")) { event.preventDefault(); onClose(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  // Ctrl / Cmd + S = nút Lưu cuối bảng (như bảng sửa Danh mục).
  useSaveShortcut(!saving && !loading, () => { formRef.current?.requestSubmit(); }, formRef);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || loading) return;
    if (!form.ten_khach_hang.trim()) { notify(t("enterRequiredFields", { fields: t("customerNameShort") }), "warning"); return; }
    // HĐNT đang sửa / thêm dở: khách đã có thì lưu HĐNT trước; khách mới thì kiểm trước, tạo khách xong mới upload (như Danh mục).
    if (customerId && frameworkRef.current && !(await frameworkRef.current.flush())) return;
    if (!customerId && frameworkRef.current && !frameworkRef.current.validate()) return;
    const approved = await confirm({
      title: customerId ? t("confirmCatalogEdit", { catalog: t("customerLower") }) : t("confirmCatalogAdd", { catalog: t("customerLower") }),
      message: customerId ? t("saveChangesFor", { id: customerId }) : t("addCatalogItem", { catalog: t("customerLower"), id: "tự động" }),
      confirmText: customerId ? t("save") : t("addNew"),
    });
    if (!approved) return;
    setSaving(true);
    const startedAt = startActivityTimer();
    try {
      const payload = Object.fromEntries(FIELDS.map((field) => [field.key, form[field.key].trim()]));
      let id = customerId || "";
      if (customerId) {
        await updateDatabaseRow(ENDPOINT, customerId, payload);
      } else {
        const created = await createDatabaseRow<Record<string, unknown>>(ENDPOINT, payload);
        id = String(created?.id_khach_hang ?? "");
        // HĐNT nhập lúc thêm khách: upload nền cho khách vừa tạo (lỗi upload không làm mất khách đã lưu — thẻ tiến độ báo).
        if (id && frameworkRef.current) await frameworkRef.current.flush(id);
      }
      const saved = await readCustomer(id);
      // Nhật ký như Danh mục: sửa ghi đủ cũ → mới từng ô, thêm ghi dữ liệu đã nhập.
      const changes = original
        ? FIELDS.filter((field) => original[field.key].trim() !== form[field.key].trim())
          .map((field) => `${t(field.labelKey)}: ${original[field.key].trim() || "(trống)"} → ${form[field.key].trim() || "(trống)"}`)
        : [];
      recordActivity(user, {
        startedAt,
        action: customerId ? "UPDATE_MASTER_DATA" : "CREATE_MASTER_DATA",
        location: `/master-data/${ENDPOINT}`,
        detail: customerId
          ? `Cập nhật ${t("customerLower")} ${id} (từ màn Bán hàng); thay đổi: ${changes.join(" | ") || "Không thay đổi"}`
          : `Tạo ${t("customerLower")} ${id} (từ màn Bán hàng); dữ liệu: ${Object.entries(payload).filter(([, value]) => value).map(([key, value]) => `${key}=${value}`).join(" | ")}`,
      });
      notify(customerId ? t("catalogUpdated", { catalog: t("customerLower") }) : t("catalogAdded", { catalog: t("customerLower") }), "success");
      onSaved({
        id_khach_hang: id,
        ten_khach_hang: String(saved.ten_khach_hang ?? form.ten_khach_hang),
        ten_cong_ty: textOrNull(saved.ten_cong_ty),
        ma_so_thue: textOrNull(saved.ma_so_thue),
        dia_chi: textOrNull(saved.dia_chi),
        so_dien_thoai: textOrNull(saved.so_dien_thoai),
        nguoi_dai_dien: textOrNull(saved.nguoi_dai_dien),
        chuc_vu: textOrNull(saved.chuc_vu),
        so_tai_khoan: textOrNull(saved.so_tai_khoan),
        ngan_hang: textOrNull(saved.ngan_hang),
        hop_dong_nguyen_tac: frameworkList(saved.hop_dong_nguyen_tac as FrameworkContract | FrameworkContract[] | null | undefined),
      });
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setSaving(false);
    }
  };

  const title = customerId ? t("editCatalog", { catalog: t("customerLower") }) : t("addCatalog", { catalog: t("customerLower") });
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-99999 flex justify-end">
      <div className="absolute inset-0 bg-gray-900/40" onClick={() => { if (!saving) onClose(); }} />
      <form ref={formRef} onSubmit={(event) => void save(event)} role="dialog" aria-modal="true" aria-label={title} className="relative flex h-full w-full flex-col bg-white shadow-xl dark:bg-gray-900 sm:max-w-xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">{title}</h3>
            <p className="mt-0.5 break-all text-xs text-gray-500">{customerId || t("enterInformationBelow")}</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label={t("close")} className="shrink-0 rounded-lg px-2 text-xl leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">×</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {loading ? <p className="py-8 text-center text-sm text-gray-400">{t("dpLoading")}</p> : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {FIELDS.map((field) => (
                <label key={field.key} className="block min-w-0 text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t(field.labelKey)}{"required" in field && <span className="text-error-500"> *</span>}
                  {"multiline" in field
                    ? <textarea value={form[field.key]} rows={1} disabled={saving} onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))} className={AREA} />
                    : <input type={field.key === "email" ? "email" : "text"} value={form[field.key]} disabled={saving}
                        onChange={(event) => setForm((current) => ({ ...current, [field.key]: "uppercase" in field ? event.target.value.toUpperCase() : event.target.value }))} className={INPUT} />}
                </label>
              ))}
              <div className="sm:col-span-2">
                {/* Mục HĐNT như Danh mục: khách mới cũng nhập được (customerId null — upload sau khi tạo khách). */}
                <CustomerFrameworkSection
                  key={customerId || "new"}
                  customerId={customerId || null}
                  customerName={form.ten_khach_hang || customerId || ""}
                  frameworks={frameworks}
                  onChanged={async () => { if (customerId) await readCustomer(customerId); }}
                  handleRef={frameworkRef}
                />
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800 sm:flex-row sm:items-center sm:px-5">
          <button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300 sm:ml-auto">{t("cancel")}</button>
          {/* Cùng nút Lưu + phím tắt Ctrl S như bảng sửa Danh mục / thanh lưu phần XNK. */}
          <SaveShortcutButton type="submit" saving={saving} label={customerId ? t("save") : t("addNew")} />
        </div>
      </form>
    </div>,
    document.body,
  );
}
