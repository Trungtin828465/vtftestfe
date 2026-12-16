"use client";

import { createContext, useCallback, useContext, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import PaymentFilePreview, { type PreviewFile } from "@/components/payment/PaymentFilePreview";

/**
 * Xem file ngay trong trang thay vì mở tab mới (người dùng chốt 15/12/2026 — màn Bán hàng): bọc trang bằng FilePreviewProvider, link file gọi
 * `usePreviewClick()(files, index)` ở onClick. Khung xem dùng chung PaymentFilePreview (bên phải màn hình, trước / sau, tải file, phóng to, Esc đóng).
 * Bấm ra ngoài khung xem là đóng (người dùng chốt 15/12/2026). Ctrl / Cmd / Shift + bấm, bấm chuột giữa vẫn mở tab mới như link thường; trang không bọc provider (vd mua hàng trong nước) thì link mở tab mới như cũ.
 */
type OpenPreview = (files: PreviewFile[], index: number) => void;
const FilePreviewContext = createContext<OpenPreview | null>(null);

export default function FilePreviewProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ files: PreviewFile[]; index: number } | null>(null);
  const open = useCallback<OpenPreview>((files, index) => {
    const list = files.filter((file) => file.fileUrl);
    if (!list.length) return;
    setState({ files: list, index: Math.min(Math.max(index, 0), list.length - 1) });
  }, []);
  const onIndexChange = useCallback((index: number | null) => setState((current) => (index === null || !current ? null : { ...current, index })), []);
  return (
    <FilePreviewContext.Provider value={open}>
      {children}
      <PaymentFilePreview files={state?.files || []} index={state ? state.index : null} onIndexChange={onIndexChange} closeOnOutsideClick />
    </FilePreviewContext.Provider>
  );
}

/**
 * onClick cho link file: có provider thì xem trong trang (files = các file cùng nhóm để chuyển trước / sau, index = file vừa bấm); không có provider hoặc
 * bấm kèm phím / chuột giữa thì để link mở tab mới.
 */
export function usePreviewClick() {
  const open = useContext(FilePreviewContext);
  return useMemo(() => (files: Array<{ fileName?: string | null; fileUrl?: string | null }>, index: number) => (event: MouseEvent) => {
    if (!open || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const list = files.filter((file) => file.fileUrl).map((file) => ({ fileName: file.fileName || "", fileUrl: file.fileUrl as string }));
    const target = files[index];
    if (!target?.fileUrl) return;
    event.preventDefault();
    event.stopPropagation();
    open(list, Math.max(0, list.findIndex((file) => file.fileUrl === target.fileUrl)));
  }, [open]);
}
