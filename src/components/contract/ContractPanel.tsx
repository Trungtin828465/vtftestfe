"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { useDocumentUploadQueue } from "@/context/DocumentUploadQueueContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import type { ContractFile, ContractUpload } from "@/types/contract";
import { DOCUMENT_FILE_ACCEPT, isSupportedDocumentFile } from "@/utils/documentFile";
import { usePreviewClick } from "@/components/common/FilePreviewProvider";

/**
 * Khung "Hợp đồng" của một đơn (mua trong nước, bán hàng — người dùng chốt 03/12/2026): 1. tải file Word điền sẵn từ dữ liệu đơn (nút tắt khi còn
 * thiếu thông tin — missingText) → 2. người dùng sửa điều khoản, in, ký → 3. upload bản đã ký (kind "hop_dong_ky") để xác thực chứng từ. Đã ký:
 * nhãn "Đã ký", danh sách file ký, dòng ghi chú nhỏ (signedNote). children = nội dung thêm của từng loại đơn (vd yêu cầu xuất của đơn bán).
 * optionalTemplate (mua trong nước — người dùng chốt 04/12/2026: hợp đồng có thể do nhà cung cấp soạn): tạo từ mẫu là tuỳ chọn — nút tải luôn bấm được,
 * phần "còn thiếu" chỉ hiện khi người dùng bấm tạo từ mẫu; chỉ cần upload bản ký là đủ.
 * onOpenTemplate (bán hàng — người dùng chốt 07/12/2026): nút tạo từ mẫu mở khung soạn A4 (ContractEditorDialog) thay cho tải Word ngay.
 */
export default function ContractPanel({
  orderCode, title, cancelled, signed, files, missingText, fixLink, canEdit, canDownload, noPermissionText, steps, signedNote, uploadedMessage,
  download, onOpenTemplate, upload, onChanged, children, optionalTemplate = false, downloadLabel, bare = false,
}: {
  orderCode: string;
  title: string;
  cancelled: boolean;
  signed: boolean;
  files: ContractFile[];
  missingText: string[];
  fixLink?: { href: string; label: string } | null;
  canEdit: boolean;
  canDownload: boolean;
  noPermissionText?: string;
  steps: string;
  signedNote: string;
  uploadedMessage: string;
  download?: () => Promise<{ blob: Blob; fileName: string }>;
  onOpenTemplate?: () => void;
  upload: ContractUpload;
  onChanged: () => Promise<void> | void;
  children?: ReactNode;
  optionalTemplate?: boolean;
  downloadLabel?: string;
  /** Nằm trong khung khác (giai đoạn Hợp đồng của đơn bán): bỏ viền / nền / lề ngoài. */
  bare?: boolean;
}) {
  const { t } = useLanguage();
  const previewClick = usePreviewClick();
  const { notify } = useSystemNotification();
  const { enqueueUploadTask } = useDocumentUploadQueue();
  const inputRef = useRef<HTMLInputElement>(null);
  const [downloading, setDownloading] = useState(false);
  // Mẫu tuỳ chọn: chỉ báo thiếu khi người dùng đã bấm tạo từ mẫu.
  const [askedTemplate, setAskedTemplate] = useState(false);
  const showMissing = missingText.length > 0 && (!optionalTemplate || askedTemplate);
  const signedFiles = files.filter((file) => file.loai === "hop_dong_ky");

  const downloadFile = async () => {
    if (downloading) return;
    if (optionalTemplate && missingText.length) {
      setAskedTemplate(true);
      notify(t("dpContractMissingTitle") + " " + missingText.join(" · "), "warning");
      return;
    }
    if (onOpenTemplate || !download) {
      onOpenTemplate?.();
      return;
    }
    setDownloading(true);
    try {
      const { blob, fileName } = await download();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(t("dpContractDownloaded", { file: fileName }), "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : t("dpContractDownloadError"), "error");
    } finally {
      setDownloading(false);
    }
  };

  // Upload bản đã ký chạy nền như chứng từ khác (hàng đợi upload chung); xong tải lại đơn → khoá sửa.
  const uploadSigned = (list: FileList | null) => {
    const selected = Array.from(list || []);
    if (inputRef.current) inputRef.current.value = "";
    if (!selected.length) return;
    const unsupported = selected.filter((file) => !isSupportedDocumentFile(file));
    if (unsupported.length) {
      notify(t("dpUnsupportedFiles", { files: unsupported.map((file) => file.name).join(", ") }), "warning");
      return;
    }
    enqueueUploadTask({
      title: `${orderCode} · ${title}`,
      items: selected.map((file) => ({ name: file.name, size: file.size })),
      successMessage: uploadedMessage,
      run: async (indexes, report) => {
        await upload(
          indexes.map((index) => selected[index]),
          (position, progress) => report.progress(indexes[position], progress.loaded),
          {
            kind: "hop_dong_ky",
            onFileDone: (position) => report.done(indexes[position]),
            onFileFailed: (position, message) => report.fail(indexes[position], new Error(message)),
          },
        );
      },
      onSettled: async ({ done }) => { if (done.length) await onChanged(); },
    });
    notify(t("uploadQueuedBackground", { count: selected.length }), "info");
  };

  return (
    <section className={bare ? "" : "rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02] sm:p-5"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-gray-900 dark:text-white">{title}</h2>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${signed ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400" : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"}`}>
            {signed ? t("dpContractSigned") : t("dpContractUnsigned")}
          </span>
        </div>
        {!cancelled && (
          <div className="flex flex-wrap gap-2">
            {canDownload && (
              <button type="button" onClick={() => void downloadFile()} disabled={downloading || (!optionalTemplate && missingText.length > 0)} title={!optionalTemplate && missingText.length ? t("dpContractMissingTitle") : undefined} className="min-h-9 rounded-lg border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-brand-500/30 dark:text-brand-300">
                {downloading ? t("dpContractDownloading") : downloadLabel || t("dpContractDownload")}
              </button>
            )}
            {canEdit && (
              <>
                <input ref={inputRef} type="file" multiple accept={DOCUMENT_FILE_ACCEPT} className="hidden" onChange={(event) => uploadSigned(event.target.files)} />
                <button type="button" onClick={() => inputRef.current?.click()} className="min-h-9 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600">
                  {t("dpContractUploadSigned")}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {signed ? (
        <>
          <ul className="mt-3 space-y-1">
            {signedFiles.map((file) => (
              <li key={file.fileId} className="min-w-0">
                <a href={file.fileUrl} onClick={previewClick(signedFiles, signedFiles.indexOf(file))} target="_blank" rel="noreferrer" title={file.fileName} className="block truncate text-sm font-medium text-brand-600 hover:underline dark:text-brand-300">{file.fileName}</a>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-gray-400">{signedNote}</p>
        </>
      ) : (
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{steps}</p>
      )}

      {!signed && showMissing && (
        <div className="mt-3 rounded-lg bg-warning-50 px-3 py-2 text-sm text-warning-700 dark:bg-warning-500/10 dark:text-warning-300">
          <p className="font-semibold">{t("dpContractMissingTitle")}</p>
          <p className="break-words">{missingText.join(" · ")}</p>
          {fixLink && <Link href={fixLink.href} target="_blank" className="mt-1 inline-block text-xs font-semibold underline">{fixLink.label}</Link>}
        </div>
      )}
      {!signed && canEdit && !canDownload && noPermissionText && <p className="mt-2 text-xs text-gray-400">{noPermissionText}</p>}
      {children}
    </section>
  );
}
