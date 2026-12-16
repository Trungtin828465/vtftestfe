"use client";

import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { invalidateProductCatalog } from "@/hooks/useProductCatalog";
import { recordActivity, startActivityTimer } from "@/services/activityLogApi";
import { databaseEndpoints, updateDatabaseRow } from "@/services/postgresShipmentApi";
import type { ProductRecord } from "@/types/product";
import { quarantineName } from "@/utils/productCode";

const LINK = "text-[11px] font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-50 dark:text-brand-300";

/**
 * Nhập / sửa Tên kiểm dịch (danh_muc_san_pham.name_vn_goc) của một mã ngay tại ô chọn mã (người dùng chốt 16/12/2026: tên kiểm dịch đổi linh hoạt theo
 * tên thú y; mã chưa có tên thì nhập luôn để chọn được). Ghi qua CRUD danh mục nên cần quyền sửa Danh mục sản phẩm (BE chặn bằng catalogProducts:edit) —
 * không có quyền thì không hiện. Tên gắn với MÃ: đổi là đổi cho mọi đơn dùng mã đó (tem phụ, khai báo kiểm dịch, tên ảnh kiểm dịch). Không cho lưu trống.
 */
export default function QuarantineNameEditor({ product, onSaved }: { product: ProductRecord; onSaved?: () => void }) {
  const { user, can } = useAuth();
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const saved = quarantineName(product);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(saved);
  const [busy, setBusy] = useState(false);
  if (!can("catalogProducts", "edit")) return null;

  const typed = value.replace(/\s+/g, " ").trim();
  const close = () => { setOpen(false); setValue(saved); };
  const save = async () => {
    if (busy) return;
    if (!typed) { notify(t("productQuarantineRequired"), "warning"); return; }
    if (typed === saved) { setOpen(false); return; }
    setBusy(true);
    const startedAt = startActivityTimer();
    try {
      await updateDatabaseRow(databaseEndpoints.products, product.vtf_itemcode, { name_vn_goc: typed });
      recordActivity(user, {
        startedAt,
        action: "UPDATE_MASTER_DATA",
        location: `/master-data/${databaseEndpoints.products}`,
        detail: `Cập nhật ${t("productLower")} ${product.vtf_itemcode}; thay đổi: ${t("productNameVnOriginal")}: ${saved || "(trống)"} → ${typed} (sửa từ ô chọn mã)`,
      });
      notify(t("productQuarantineSaved", { code: product.vtf_itemcode }), "success");
      setOpen(false);
      invalidateProductCatalog();
      onSaved?.();
    } catch (error) {
      notify(error instanceof Error ? error.message : t("catalogSaveError", { catalog: t("productLower") }), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => { setValue(saved); setOpen(true); }} className={LINK}>
        {t(saved ? "productQuarantineEdit" : "productQuarantineAdd")}
      </button>
    );
  }
  return (
    <div className="w-full min-w-0 basis-full space-y-1">
      <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row">
        <input
          value={value}
          autoFocus
          disabled={busy}
          maxLength={255}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); void save(); }
            // preventDefault: hộp chọn mã / bảng trượt bên dưới bỏ qua Esc đã xử lý — Esc chỉ đóng ô này.
            if (event.key === "Escape") { event.preventDefault(); close(); }
          }}
          placeholder={t("productQuarantinePlaceholder")}
          aria-label={`${t("productNameVnOriginal")} ${product.vtf_itemcode}`}
          className="h-9 min-w-0 flex-1 rounded-md border border-gray-200 bg-white px-2 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        />
        <div className="flex shrink-0 gap-1.5">
          <button type="button" disabled={busy || !typed} onClick={() => void save()} className="h-9 flex-1 rounded-md bg-brand-500 px-3 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50 sm:flex-none">
            {busy ? t("saving") : t("save")}
          </button>
          <button type="button" disabled={busy} onClick={close} className="h-9 flex-1 rounded-md border border-gray-200 px-3 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300 sm:flex-none">{t("cancel")}</button>
        </div>
      </div>
      <p className="text-[11px] text-gray-400">{t("productQuarantineHint")}</p>
    </div>
  );
}
