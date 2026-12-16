"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useLanguage } from "@/context/LanguageContext";

/**
 * Thanh nổi ở đáy màn hình khi có thay đổi chưa lưu (nhập thẳng — người dùng chốt 20/11/2026, dùng chung các tab của trang chi tiết đơn):
 * chấm vàng + tiêu đề + phần đã sửa · Huỷ thay đổi · Lưu thay đổi (Ctrl / Cmd + S qua `useSaveShortcut`). Điện thoại: chừa góc phải cho nút
 * chatbox AI; từ sm: giữa màn hình. Trang dùng thanh này nên chừa khoảng trống cuối trang (`UNSAVED_BAR_SPACER`) để thanh không che ô cuối.
 */
export default function UnsavedChangesBar({ title, sections = [], saving, onSave, onDiscard }: {
  title: string;
  /** Phần đã sửa (vd "Thông tin đơn · Dòng hàng"). */
  sections?: string[];
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div role="region" aria-label={title} className="fixed inset-x-3 bottom-3 z-[9980] mr-[4.5rem] sm:inset-x-auto sm:left-1/2 sm:mr-0 sm:w-[min(46rem,calc(100vw-11rem))] sm:-translate-x-1/2">
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white/95 p-3 shadow-theme-lg backdrop-blur dark:border-gray-700 dark:bg-gray-900/95 sm:flex-row sm:items-center sm:gap-4 sm:py-2.5 sm:pl-4 sm:pr-2.5">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span className="relative mt-1.5 flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-warning-400 opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-warning-500" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">{title}</p>
            {sections.length > 0 && <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400" title={sections.join(" · ")}>{sections.join(" · ")}</p>}
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
          <button type="button" onClick={onDiscard} disabled={saving} className="h-10 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-transparent dark:text-gray-300 dark:hover:bg-white/[0.05]">
            {t("detailDiscardChanges")}
          </button>
          <SaveShortcutButton saving={saving} label={t("detailSaveChanges")} onClick={onSave} />
        </div>
      </div>
    </div>
  );
}

/**
 * Nút Lưu có phím tắt (dùng chung — thanh lưu nổi của trang chi tiết đơn, bảng sửa danh mục…): vòng xoay khi đang lưu, nhãn "Ctrl S" từ lg, chú thích phím tắt.
 * Nút chỉ là phần hiển thị — phím tắt bật bằng `useSaveShortcut`. type="submit" khi nằm trong form (bảng sửa danh mục lưu bằng onSubmit của form).
 */
export function SaveShortcutButton({ saving, label, onClick, type = "button", className = "" }: {
  saving: boolean;
  label: string;
  onClick?: () => void;
  type?: "button" | "submit";
  className?: string;
}) {
  const { t } = useLanguage();
  return (
    <button type={type} onClick={onClick} disabled={saving} title={t("detailSaveShortcut")}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-500 px-5 text-sm font-semibold text-white shadow-theme-xs hover:bg-brand-600 disabled:opacity-60 ${className}`}>
      {saving && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />}
      {saving ? t("saving") : label}
      {!saving && <kbd className="hidden rounded border border-white/30 px-1 font-sans text-[10px] font-medium text-white/80 lg:inline">Ctrl S</kbd>}
    </button>
  );
}

/** Khoảng trống cuối trang khi thanh lưu đang hiện (đặt cuối nội dung). */
export const UNSAVED_BAR_SPACER = "h-28 sm:h-20";

/**
 * Ctrl / Cmd + S gọi `save` khi `active` (thanh lưu đang hiện). Luôn gọi bản `save` mới nhất. `dialog`: form nằm TRONG hộp thoại / bảng trượt (aria-modal) đó
 * (vd bảng sửa danh mục) — chỉ hộp đó đang mở thì vẫn lưu; có hộp khác chồng lên (xác nhận, khung soạn HĐNT…) thì không.
 */
export function useSaveShortcut(active: boolean, save: () => void | Promise<void>, dialog?: RefObject<HTMLElement | null>) {
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        // Giữ phím (lặp) không gửi nhiều lần lưu; đang mở hộp thoại / bảng trượt (aria-modal) thì Ctrl+S không lưu form trang bên dưới.
        if (event.repeat) return;
        const own = dialog?.current || null;
        if ([...document.querySelectorAll('[aria-modal="true"]')].some((element) => element !== own)) return;
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, dialog]);
}
