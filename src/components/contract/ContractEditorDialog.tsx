"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { formatViDateTime } from "@/utils/warehouseFormat";

/** Điều khoản đã lưu (BE): khối nào khác mẫu + lần lưu cuối. */
export interface ContractClauseState {
  da_sua: string[];
  da_luu: { luc: string; nguoi: string | null } | null;
}

/** Trang soạn do BE dựng (salesContractService.renderContractEditor): giấy A4 điền từ mẫu + điều khoản đã lưu, có window.buildPdfBlob để xuất PDF. */
export interface ContractEditorSource extends ContractClauseState {
  title: string;
  fileName: string;
  pdfName: string;
  page: string;
  khoi: string[];
  sua_duoc: boolean;
}

type EditorWindow = Window & { buildPdfBlob?: () => Promise<Blob> };
const PDF_TIMEOUT_MS = 60_000;

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Soạn hợp đồng mua bán / đơn đặt hàng trên khổ A4 (người dùng chốt 07/12/2026 → 12/12/2026, BE DEPLOY.md 8.106): trang điền từ mẫu trong iframe; CHỈ các khối
 * điều khoản (khung nét đứt — div.dieu-khoan[data-khoi]) sửa được, thông tin hai bên / bảng hàng / giá khoá cứng. "Lưu điều khoản" gửi HTML từng khối lên BE
 * (lưu don_ban_hang.dieu_khoan) — mở lại là bản đã lưu, khách muốn sửa thì sửa tiếp rồi lưu đè. Tải Word / Xuất PDF tự lưu trước nếu còn sửa chưa lưu (file
 * gửi khách luôn khớp bản đã lưu). "Về mẫu gốc" xoá bản đã lưu. Đơn đã có bản ký: chỉ xem. Toàn màn hình (portal, z-99999), mọi cỡ màn hình.
 */
export default function ContractEditorDialog({ load, save, reset, downloadWord, onClose }: {
  load: () => Promise<ContractEditorSource>;
  save: (blocks: Record<string, string>) => Promise<ContractClauseState>;
  reset: () => Promise<ContractClauseState>;
  downloadWord: () => Promise<{ blob: Blob; fileName: string }>;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { confirm } = useSystemConfirm();
  const { notify } = useSystemNotification();
  const frameRef = useRef<HTMLIFrameElement>(null);
  // version: mỗi lần tải lại trang soạn (về mẫu gốc / thử lại) tăng 1; kết quả tải gắn với version (đang tải = chưa có kết quả của version hiện tại).
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ version: number; source?: ContractEditorSource; error?: string } | null>(null);
  const [saved, setSaved] = useState<ContractClauseState | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"save" | "word" | "pdf" | "reset" | null>(null);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);

  useEffect(() => {
    let alive = true;
    loadRef.current()
      .then((source) => { if (alive) { setResult({ version, source }); setSaved({ da_sua: source.da_sua, da_luu: source.da_luu }); } })
      .catch((error: unknown) => { if (alive) setResult({ version, error: error instanceof Error ? error.message : t("ceLoadError") }); });
    return () => { alive = false; };
  }, [version, t]);

  // Còn sửa chưa lưu: đóng tab / tải lại trang thì trình duyệt hỏi trước.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const current = result?.version === version ? result : null;
  const source = current?.source || null;
  const editable = Boolean(source?.sua_duoc);
  const root = () => frameRef.current?.contentDocument?.querySelector<HTMLElement>(".WordSection1") || null;

  const attach = () => {
    const page = root();
    if (!page) return;
    page.addEventListener("input", () => setDirty(true));
  };

  /** HTML từng khối điều khoản đang hiện trên trang soạn. */
  const collectBlocks = () => {
    const blocks: Record<string, string> = {};
    root()?.querySelectorAll<HTMLElement>(".dieu-khoan[data-khoi]").forEach((block) => {
      const key = block.dataset.khoi;
      if (key) blocks[key] = block.innerHTML;
    });
    return blocks;
  };

  /** Lưu điều khoản (khi đang sửa được và còn thay đổi). Trả false nếu lỗi. */
  const persist = async (quiet = false) => {
    if (!editable || !dirty) return true;
    try {
      const state = await save(collectBlocks());
      setSaved(state);
      setDirty(false);
      if (!quiet) notify(t("ceSavedNotice"), "success");
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : t("ceSaveError"), "error");
      return false;
    }
  };

  const saveNow = async () => {
    if (busy) return;
    setBusy("save");
    await persist();
    setBusy(null);
  };

  const askDiscard = useCallback(async () => !dirty || confirm({
    title: t("ceDiscardTitle"), message: t("ceCloseConfirm"), confirmText: t("ceDiscard"), tone: "danger",
  }), [confirm, dirty, t]);

  const close = async () => {
    if (busy || !(await askDiscard())) return;
    onClose();
  };

  const backToTemplate = async () => {
    if (busy || !(await confirm({ title: t("ceResetTitle"), message: t("ceResetConfirm"), confirmText: t("ceReset"), tone: "danger" }))) return;
    setBusy("reset");
    try {
      await reset();
      setDirty(false);
      setVersion((value) => value + 1);
      notify(t("ceResetDone"), "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : t("ceSaveError"), "error");
    } finally {
      setBusy(null);
    }
  };

  const exportWord = async () => {
    if (!source || busy) return;
    setBusy("word");
    try {
      if (!(await persist(true))) return;
      const { blob, fileName } = await downloadWord();
      saveBlob(blob, fileName);
      notify(t("ceDownloaded", { file: fileName }), "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : t("dpContractDownloadError"), "error");
    } finally {
      setBusy(null);
    }
  };

  const exportPdf = async () => {
    const frame = frameRef.current;
    const build = (frame?.contentWindow as EditorWindow | null | undefined)?.buildPdfBlob;
    if (!frame || !source || busy) return;
    if (typeof build !== "function") { notify(t("cePdfError"), "error"); return; }
    setBusy("pdf");
    (frame.contentDocument?.activeElement as HTMLElement | null)?.blur?.();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!(await persist(true))) return;
      const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(t("cePdfError"))), PDF_TIMEOUT_MS); });
      const blob = await Promise.race([build(), timeout]);
      saveBlob(blob, source.pdfName);
      notify(t("ceDownloaded", { file: source.pdfName }), "success");
    } catch {
      notify(t("cePdfError"), "error");
    } finally {
      clearTimeout(timer);
      setBusy(null);
    }
  };

  const button = "inline-flex min-h-9 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
  const ready = Boolean(source) && !busy;
  const state = !source ? null
    : !editable ? { text: t("ceLocked"), tone: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300" }
      : dirty ? { text: t("ceEdited"), tone: "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-300" }
        : saved?.da_sua.length && saved.da_luu ? { text: t("ceSavedAt", { time: formatViDateTime(saved.da_luu.luc), name: saved.da_luu.nguoi || "—" }), tone: "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300" }
          : { text: t("ceTemplateState"), tone: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300" };

  return createPortal(
    <div className="fixed inset-0 z-99999 flex flex-col bg-gray-100 dark:bg-gray-950" role="dialog" aria-modal="true" aria-labelledby="contract-editor-title">
      <header className="flex flex-col gap-2 border-b border-gray-200 bg-white px-3 py-2 dark:border-gray-800 dark:bg-gray-900 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 id="contract-editor-title" className="min-w-0 truncate text-sm font-bold text-gray-900 dark:text-white sm:text-base" title={source?.title}>{source?.title || t("ceLoading")}</h2>
            {state && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${state.tone}`}>{state.text}</span>}
          </div>
          <p className="mt-0.5 break-words text-xs text-gray-500 dark:text-gray-400">{editable || !source ? t("ceHint") : t("ceLockedHint")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && (
            <button type="button" onClick={() => void saveNow()} disabled={!ready || !dirty} className={`${button} bg-brand-500 text-white hover:bg-brand-600`}>
              {busy === "save" ? t("ceSaving") : t("ceSave")}
            </button>
          )}
          <button type="button" onClick={() => void exportWord()} disabled={!ready} className={`${button} border border-brand-200 text-brand-600 hover:bg-brand-50 dark:border-brand-500/30 dark:text-brand-300 dark:hover:bg-brand-500/10`}>
            {busy === "word" ? t("ceWorking") : t("ceDownloadWord")}
          </button>
          <button type="button" onClick={() => void exportPdf()} disabled={!ready} className={`${button} border border-brand-200 text-brand-600 hover:bg-brand-50 dark:border-brand-500/30 dark:text-brand-300 dark:hover:bg-brand-500/10`}>
            {busy === "pdf" ? t("ceWorking") : t("ceExportPdf")}
          </button>
          {editable && (
            <button type="button" onClick={() => void backToTemplate()} disabled={!ready || (!dirty && !saved?.da_sua.length)} className={`${button} border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]`}>
              {busy === "reset" ? t("ceWorking") : t("ceReset")}
            </button>
          )}
          <button type="button" onClick={() => void close()} disabled={Boolean(busy)} className={`${button} border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]`}>
            {t("ceClose")}
          </button>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        {!current && <p className="p-6 text-center text-sm text-gray-500 dark:text-gray-400">{t("ceLoading")}</p>}
        {current?.error && (
          <div className="mx-auto mt-6 max-w-lg rounded-xl border border-error-200 bg-error-50 p-4 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
            <p className="break-words">{current.error}</p>
            <button type="button" onClick={() => setVersion((value) => value + 1)} className="mt-3 min-h-9 rounded-lg border border-error-200 px-3 text-sm font-semibold hover:bg-error-100 dark:border-error-500/30 dark:hover:bg-error-500/10">{t("ceRetry")}</button>
          </div>
        )}
        {source && (
          <iframe key={version} ref={frameRef} title={t("ceFrameTitle")} srcDoc={source.page} onLoad={attach} className="absolute inset-0 h-full w-full border-0" />
        )}
      </div>
    </div>,
    document.body,
  );
}
