"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { useDocumentUploadQueue } from "@/context/DocumentUploadQueueContext";
import type { ContractFile, ContractUpload } from "@/types/contract";
import { DOCUMENT_FILE_ACCEPT, isSupportedDocumentFile } from "@/utils/documentFile";
import { usePreviewClick } from "@/components/common/FilePreviewProvider";

/**
 * Chứng từ của một hợp đồng (đơn mua trong nước, đơn bán): một thư mục Drive / hợp đồng, mọi file để chung. Danh sách file (mở trên Drive), upload
 * nhiều file chạy nền (hàng đợi upload chung), mở thư mục, xoá file up nhầm (vào thùng rác Drive). File hợp đồng đã ký (loai hop_dong_ky) có nhãn
 * riêng; xoá nó thì hỏi kỹ hơn (signedRemoveMessage — đơn mở sửa lại được). upload / remove do trang truyền vào (API của từng loại đơn).
 * kinds (đơn bán — BE phần I): chọn loại file trước khi upload (UNC, hoá đơn nháp / VAT, biên bản giao nhận, khác); mỗi file hiện nhãn loại (kindLabel).
 */
export default function ContractDocuments({ orderCode, files, folderUrl, canEdit, onChanged, upload, remove, signedRemoveMessage, hint, kinds, kindLabel }: {
  orderCode: string;
  files: ContractFile[];
  folderUrl: string | null;
  canEdit: boolean;
  onChanged: () => Promise<void> | void;
  upload: ContractUpload;
  remove: (fileId: string) => Promise<unknown>;
  signedRemoveMessage: (fileName: string) => string;
  hint?: string;
  kinds?: readonly string[];
  kindLabel?: (kind: string) => string;
}) {
  const { t } = useLanguage();
  const previewClick = usePreviewClick();
  const { notify } = useSystemNotification();
  const { confirm } = useSystemConfirm();
  const { enqueueUploadTask } = useDocumentUploadQueue();
  const inputRef = useRef<HTMLInputElement>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [kind, setKind] = useState(kinds?.[kinds.length - 1] || "");

  // Upload chạy nền (người dùng chốt 30/11/2026): đưa vào hàng đợi upload chung rồi trả về ngay; xong thì tải lại đơn.
  const uploadFiles = (list: FileList | null) => {
    const selected = Array.from(list || []);
    if (inputRef.current) inputRef.current.value = "";
    if (!selected.length) return;
    const unsupported = selected.filter((file) => !isSupportedDocumentFile(file));
    if (unsupported.length) {
      notify(t("dpUnsupportedFiles", { files: unsupported.map((file) => file.name).join(", ") }), "warning");
      return;
    }
    enqueueUploadTask({
      title: `${orderCode} · ${t("dpDocuments")}`,
      items: selected.map((file) => ({ name: file.name, size: file.size })),
      successMessage: t("dpUploaded", { count: selected.length }),
      run: async (indexes, report) => {
        await upload(
          indexes.map((index) => selected[index]),
          (position, progress) => report.progress(indexes[position], progress.loaded),
          {
            ...(kinds && kind ? { kind } : {}),
            onFileDone: (position) => report.done(indexes[position]),
            onFileFailed: (position, message) => report.fail(indexes[position], new Error(message)),
          },
        );
      },
      onSettled: async ({ done }) => { if (done.length) await onChanged(); },
    });
    notify(t("uploadQueuedBackground", { count: selected.length }), "info");
  };

  const removeFile = async (file: ContractFile) => {
    if (removingId) return;
    const message = file.loai === "hop_dong_ky" ? signedRemoveMessage(file.fileName) : t("dpRemoveDocumentMessage", { file: file.fileName });
    const approved = await confirm({ title: t("dpRemoveDocumentTitle"), message, confirmText: t("dpDelete"), tone: "danger" });
    if (!approved) return;
    setRemovingId(file.fileId);
    try {
      await remove(file.fileId);
      notify(t("dpDocumentRemoved"), "success");
      await onChanged();
    } catch (error) {
      notify(error instanceof Error ? error.message : t("dpRemoveDocumentError"), "error");
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02] sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-gray-900 dark:text-white">
          {t("dpDocuments")}
          <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">{files.length}</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {folderUrl && <a href={folderUrl} target="_blank" rel="noreferrer" className="min-h-9 rounded-lg px-2 py-1.5 text-sm font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("dpOpenDriveFolder")}</a>}
          {canEdit && (
            <>
              {kinds && (
                <select value={kind} onChange={(event) => setKind(event.target.value)} aria-label={t("slDocKind")} className="h-9 min-w-0 max-w-[12rem] rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
                  {kinds.map((item) => <option key={item} value={item}>{kindLabel ? kindLabel(item) : item}</option>)}
                </select>
              )}
              <input ref={inputRef} type="file" multiple accept={DOCUMENT_FILE_ACCEPT} className="hidden" onChange={(event) => uploadFiles(event.target.files)} />
              <button type="button" onClick={() => inputRef.current?.click()} className="min-h-9 rounded-lg border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/30 dark:text-brand-300">
                {t("dpUpload")}
              </button>
            </>
          )}
        </div>
      </div>
      {files.length ? (
        <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {files.map((file) => (
            <li key={file.fileId} className="flex min-w-0 items-start gap-2 rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-900/60">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  {file.loai === "hop_dong_ky" && <span className="shrink-0 rounded bg-success-50 px-1.5 py-0.5 text-[10px] font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-400">{t("dpFileSignedContract")}</span>}
                  {file.loai && file.loai !== "hop_dong_ky" && kindLabel && <span className="shrink-0 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{kindLabel(file.loai)}</span>}
                  <a href={file.fileUrl} onClick={previewClick(files, files.indexOf(file))} target="_blank" rel="noreferrer" title={file.fileName} className="block min-w-0 truncate text-sm font-medium text-brand-600 hover:underline dark:text-brand-300">{file.fileName}</a>
                </div>
                <p className="truncate text-xs text-gray-400">{[file.uploadedBy, file.uploadedAt ? new Date(file.uploadedAt).toLocaleString("vi-VN") : ""].filter(Boolean).join(" · ")}</p>
              </div>
              {canEdit && (
                <button type="button" onClick={() => void removeFile(file)} disabled={removingId !== null} aria-label={t("dpRemoveDocumentTitle")} title={t("dpRemoveDocumentTitle")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-error-50 hover:text-error-600 disabled:opacity-50">×</button>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-gray-400">{t("dpNoDocuments")}</p>}
      {hint && <p className="mt-3 text-xs text-gray-400">{hint}</p>}
    </section>
  );
}
