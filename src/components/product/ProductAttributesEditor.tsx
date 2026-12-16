"use client";

import { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { specKey } from "@/utils/productCode";

const INPUT = "h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-normal outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

/**
 * Quy cách của một mã sản phẩm trong bảng sửa sản phẩm (ProductCatalogManager; cột thuoc_tinh_kha_dung): chỉ danh sách giá trị, không nhãn / nhóm — người phụ
 * trách tự viết, đọc là hiểu (vd "90vl / 4D", "Nhiều thịt", "1kg+"). Mỗi giá trị một thẻ, gõ thêm ở ô dưới; trùng theo VTF code ("90vl/4D" =
 * "90vl / 4D") hoặc không có chữ / số thì không thêm. Dòng hàng chọn một hoặc nhiều quy cách trong danh sách này; quy cách mới gõ khi gán mã cũng
 * được BE thêm vào đây. Bấm × bỏ quy cách nhập nhầm; quy cách đang có dòng hàng dùng thì BE từ chối khi lưu (PRODUCT_SPEC_IN_USE).
 */
export default function ProductAttributesEditor({ values, onChange, disabled }: {
  values: string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState("");
  const typed = draft.replace(/\s+/g, " ").trim();
  const canAdd = Boolean(typed && specKey(typed));
  const add = () => {
    if (!canAdd) return;
    if (!values.some((value) => specKey(value) === specKey(typed))) onChange([...values, typed]);
    setDraft("");
  };
  return (
    <div className="space-y-2 text-sm font-medium text-gray-700 dark:text-gray-300">
      <p className="text-xs font-normal text-gray-400">{t("productAttributesHint")}</p>
      {values.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-200 px-3 py-2.5 text-xs font-normal text-gray-400 dark:border-gray-700">{t("productAttributesEmpty")}</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {values.map((value) => (
            <span key={value} className="inline-flex max-w-full items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-sm font-normal dark:border-gray-700 dark:bg-white/[0.04]">
              <span className="min-w-0 break-all">{value}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(values.filter((item) => item !== value))}
                aria-label={t("productAttributeRemove", { value })}
                title={t("productAttributeRemove", { value })}
                className="shrink-0 text-gray-400 hover:text-error-600 disabled:opacity-50"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex min-w-0 gap-2">
        <input
          value={draft}
          disabled={disabled}
          maxLength={60}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }}
          placeholder={t("productAttributeValues")}
          aria-label={t("productAttributeValues")}
          className={INPUT}
        />
        <button
          type="button"
          disabled={disabled || !canAdd}
          onClick={add}
          className="h-10 shrink-0 rounded-xl border border-brand-200 px-3 text-xs font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-60 dark:border-brand-500/40 dark:hover:bg-brand-500/10"
        >
          + {t("productAttributeAdd")}
        </button>
      </div>
    </div>
  );
}
