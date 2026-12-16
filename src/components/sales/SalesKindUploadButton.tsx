"use client";

import { useRef } from "react";
import { useDocumentUploadQueue } from "@/context/DocumentUploadQueueContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import type { ContractUpload } from "@/types/contract";
import { DOCUMENT_FILE_ACCEPT, isSupportedDocumentFile } from "@/utils/documentFile";

/**
 * Nút upload chứng từ đơn bán với loại cố định (vd "Upload tiền hàng" = unc ở node YCX, "Upload biên bản đã ký" = bien_ban_giao_nhan ở node 7) — cùng đường
 * upload nền với mục Chứng từ (ContractDocuments), chỉ khác là không phải chọn loại.
 */
export default function SalesKindUploadButton({ orderCode, kind, label, upload, onChanged, disabled = false }: {
  orderCode: string;
  kind: string;
  label: string;
  upload: ContractUpload;
  onChanged: () => Promise<void> | void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const { enqueueUploadTask } = useDocumentUploadQueue();
  const inputRef = useRef<HTMLInputElement>(null);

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
      title: `${orderCode} · ${label}`,
      items: selected.map((file) => ({ name: file.name, size: file.size })),
      successMessage: t("dpUploaded", { count: selected.length }),
      run: async (indexes, report) => {
        await upload(
          indexes.map((index) => selected[index]),
          (position, progress) => report.progress(indexes[position], progress.loaded),
          {
            kind,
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
    <>
      <input ref={inputRef} type="file" multiple accept={DOCUMENT_FILE_ACCEPT} className="hidden" onChange={(event) => uploadFiles(event.target.files)} />
      <button type="button" onClick={() => inputRef.current?.click()} disabled={disabled} className="min-h-9 rounded-lg border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/30 dark:text-brand-300">
        {label}
      </button>
    </>
  );
}
