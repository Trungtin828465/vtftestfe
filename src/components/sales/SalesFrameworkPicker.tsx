"use client";

import { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import type { FrameworkContract } from "@/services/salesApi";
import { formatDate } from "@/utils/domesticPurchase";
import { toDocumentPreviewUrl } from "@/utils/documentPreview";
import { frameworkState } from "@/utils/salesOrder";

const sameNumber = (a: string | null | undefined, b: string | null | undefined) =>
  String(a ?? "").trim().toUpperCase() === String(b ?? "").trim().toUpperCase();

/**
 * Chọn HĐNT cho đơn đặt hàng ở node 1 (bản vẽ S4b người dùng duyệt 14/12/2026 — khách có thể có nhiều HĐNT cùng hiệu lực, mỗi HĐNT điều khoản riêng):
 * - Chưa chọn / bấm "Đổi HĐNT": danh sách HĐNT của khách (số · hiệu lực) bên trái, bản ký của HĐNT đang trỏ bên phải (trình xem Drive); chỉ HĐNT còn hiệu lực
 *   tại ngày đơn chọn được, còn lại chữ xám + lý do. "Dùng HĐNT này" lưu vào đơn (BE so_hdnt).
 * - Đã chọn: THU GỌN một dòng (người dùng chốt 14/12/2026 — chọn xong thì thu nhỏ preview cho gọn màn hình): số HĐNT · hiệu lực · "Xem bản ký" (mở khung nhỏ)
 *   · "Đổi HĐNT" (khi còn đổi được — chưa có bản ký).
 * Khung dọc ở điện thoại / khung hẹp, hai cột từ @3xl (container của node 1).
 */
export default function SalesFrameworkPicker({ frameworks, chosen, date, canChange, onPick }: {
  frameworks: FrameworkContract[];
  /** Số HĐNT đã chọn (BE so_hdnt); null = chưa chọn. */
  chosen: string | null | undefined;
  /** Ngày đơn — HĐNT còn hiệu lực tại ngày này mới chọn được. */
  date: string;
  /** Còn đổi được (quyền sửa, chưa có bản ký, đơn chưa huỷ). */
  canChange: boolean;
  /** Lưu lựa chọn; trả true khi xong (lỗi: nơi gọi đã báo). */
  onPick: (number: string) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const chosenItem = frameworks.find((item) => sameNumber(item.so_hop_dong, chosen)) || null;
  const [changing, setChanging] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [showFile, setShowFile] = useState(false);
  const [saving, setSaving] = useState(false);
  const valid = (item: FrameworkContract) => frameworkState(item, date) === "valid";
  const picking = canChange && (!chosenItem || changing);
  const focused = frameworks.find((item) => item.so_hop_dong === focus) || (chosenItem && valid(chosenItem) ? chosenItem : null) || frameworks.find(valid) || null;
  const range = (item: FrameworkContract) => t("slFwRange", { from: item.ngay_bat_dau ? formatDate(item.ngay_bat_dau) : "—", to: formatDate(item.ngay_ket_thuc) });
  const reason = (item: FrameworkContract) => {
    const state = frameworkState(item, date);
    return state === "not_started" ? t("slFwNotStarted", { date: formatDate(date) }) : state === "expired" ? t("slFwExpired") : "";
  };
  const preview = (item: FrameworkContract, height: string) => (
    <iframe key={item.fileUrl} src={toDocumentPreviewUrl(item.fileUrl)} title={item.fileName || item.so_hop_dong}
      className={`w-full rounded-lg border border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-gray-900 ${height}`} />
  );
  const fileHeader = (item: FrameworkContract) => (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <span className="min-w-0 break-all text-xs font-semibold text-gray-700 dark:text-gray-200">{t("slFwSignedFile", { file: item.fileName || item.so_hop_dong })}</span>
      <a href={item.fileUrl} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("slFwOpenTab")}</a>
    </div>
  );

  const use = async () => {
    if (!focused || !valid(focused) || saving) return;
    if (chosenItem && sameNumber(focused.so_hop_dong, chosenItem.so_hop_dong)) { setChanging(false); return; }
    setSaving(true);
    try {
      if (await onPick(focused.so_hop_dong)) {
        // Chọn xong: thu gọn (không mở bản ký) cho gọn màn hình.
        setChanging(false);
        setShowFile(false);
        setFocus(null);
      }
    } finally {
      setSaving(false);
    }
  };

  if (!picking && chosenItem) {
    const state = frameworkState(chosenItem, date);
    return (
      <div className="space-y-2 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{t("slFwTitle")}:</span>
          <span className="min-w-0 break-all font-semibold text-gray-900 dark:text-white">{chosenItem.so_hop_dong}</span>
          <span className="text-xs text-gray-500 dark:text-gray-400">· {range(chosenItem)}</span>
          {state !== "valid" && <span className="text-xs text-error-600 dark:text-error-400">· {t("slFwChosenInvalid")}</span>}
          <span className="ml-auto flex flex-wrap gap-x-3 gap-y-1">
            <button type="button" onClick={() => setShowFile((open) => !open)} aria-expanded={showFile} className="min-h-8 text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">
              {showFile ? t("slFwHideFile") : t("slFwShowFile")}
            </button>
            {canChange && (
              <button type="button" onClick={() => { setChanging(true); setFocus(chosenItem.so_hop_dong); }} className="min-h-8 text-xs font-semibold text-gray-600 hover:underline dark:text-gray-300">
                {t("slFwChange")}
              </button>
            )}
          </span>
        </div>
        {showFile && (
          <div className="space-y-1.5">
            {fileHeader(chosenItem)}
            {preview(chosenItem, "h-72")}
          </div>
        )}
      </div>
    );
  }
  if (!picking) return null;

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-gray-900 dark:text-white">{t("slFwTitle")} <span className="text-error-500">*</span></span>
        <span className="text-xs text-gray-500 dark:text-gray-400">{t("slFwHint", { count: frameworks.length })}</span>
      </div>
      {!frameworks.length ? <p className="text-xs text-gray-500">{t("fcNone")}</p> : (
        <div className="grid grid-cols-1 items-start gap-3 @3xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <ul role="radiogroup" aria-label={t("slFwTitle")} className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-700">
            {frameworks.map((item) => {
              const ok = valid(item);
              const on = Boolean(focused && focused.so_hop_dong === item.so_hop_dong);
              return (
                <li key={item.fileId || item.fileUrl}>
                  <button type="button" role="radio" aria-checked={on} disabled={!ok || saving} onClick={() => setFocus(item.so_hop_dong)}
                    className={`grid w-full grid-cols-[16px_minmax(0,1fr)] gap-2.5 px-3 py-2.5 text-left ${on ? "bg-brand-50 dark:bg-brand-500/10" : "hover:bg-gray-50 dark:hover:bg-white/[0.03]"} ${ok ? "" : "cursor-not-allowed text-gray-400 hover:bg-transparent dark:text-gray-500"}`}>
                    <span aria-hidden="true" className={`mt-0.5 h-4 w-4 rounded-full border ${on ? "border-[5px] border-brand-500" : ok ? "border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-900" : "border-gray-200 bg-gray-100 dark:border-gray-700 dark:bg-gray-800"}`} />
                    <span className="min-w-0">
                      <span className={`block break-all text-sm ${on ? "font-semibold text-gray-900 dark:text-white" : ""}`}>{item.so_hop_dong}</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">{range(item)}</span>
                      {!ok && <span className="block text-xs text-gray-400">{reason(item)}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {focused && (
            <div className="min-w-0 space-y-1.5">
              {fileHeader(focused)}
              {preview(focused, "h-[60vh] @3xl:h-[380px]")}
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500 dark:text-gray-400">{t("slFwLockHint")}</p>
        <div className="flex flex-wrap gap-2">
          {chosenItem && (
            <button type="button" onClick={() => { setChanging(false); setFocus(null); }} disabled={saving}
              className="min-h-9 rounded-lg border border-gray-200 px-4 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
          )}
          <button type="button" onClick={() => void use()} disabled={!focused || !valid(focused) || saving}
            className="min-h-9 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? t("dpSaving") : t("slFwUse")}
          </button>
        </div>
      </div>
    </div>
  );
}
