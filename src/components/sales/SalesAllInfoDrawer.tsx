"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/context/LanguageContext";

/**
 * Bảng trượt bên phải "Xem tất cả" của chi tiết đơn bán (người dùng chốt 11/12/2026): gom thông tin đơn, bảng hàng + giá trị, chứng từ — trang chính chỉ còn
 * khung Quy trình. Kiểu như bảng sửa ở Danh mục: portal, nền mờ bấm để đóng, Esc đóng; điện thoại toàn màn hình.
 */
export default function SalesAllInfoDrawer({ title, subtitle, onClose, children }: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-99999 flex justify-end">
      <div className="absolute inset-0 bg-gray-900/40" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative flex h-full w-full flex-col bg-white shadow-xl dark:bg-gray-900 sm:max-w-4xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">{title}</h3>
            {subtitle && <p className="mt-0.5 break-all text-xs text-gray-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={t("close")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xl leading-none text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200">×</button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
