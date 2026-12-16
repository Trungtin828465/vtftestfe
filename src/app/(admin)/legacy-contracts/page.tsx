"use client";

// Xác nhận hợp đồng cũ (Công cụ hỗ trợ, người dùng chốt 14–15/12/2026): hợp đồng đã nhập vào hệ thống mà chưa đủ chứng từ.
// Danh sách (cuộn tới đâu hiện tới đó) ghi rõ có / không có thư mục trong 2 thư mục backup và chứng từ còn thiếu. Mở = dòng mở
// rộng ngay trong danh sách: (1) chứng từ đã ghi nhận, mỗi loại có nút Sửa (chọn nhầm → bỏ ghi nhận, file trên Drive giữ nguyên);
// (2) "Tải từ máy": chọn file + loại chứng từ (lên thư mục backup, chưa có thư mục thì BE tạo); (3) toàn bộ file trong thư mục
// backup (mọi cấp), mỗi file chọn mã chứng từ còn thiếu, bấm tên file là xem trước bên cạnh. Chọn là lưu ngay, không có nút Lưu;
// chọn nhầm thì nút Sửa (người dùng chốt 15/12/2026). Mỗi loại chỉ cần một file. Chỉ 14 chứng từ bắt buộc (không có 5 chứng từ
// không bắt buộc và hạ rỗng — BE quyết định danh sách). BE ghi link file + người thực hiện vào chung_tu_drive; không đổi tên / di
// chuyển file có sẵn, không lưu trữ hồ sơ, không báo Google Chat.
// Quyền riêng legacyContracts (xem: danh sách, mở, xem file; sửa: ghi / tải lên) — không dùng chung documentSync.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CachedFilePreview from "@/components/common/CachedFilePreview";
import { useAuth } from "@/context/AuthContext";
import { useDocumentUploadQueue } from "@/context/DocumentUploadQueueContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { recordActivity, startActivityTimer } from "@/services/activityLogApi";
import {
  acceptLegacyContractFiles,
  documentDisplayName,
  fetchLegacyContracts,
  getDocumentFolderNames,
  openLegacyContractFolder,
  unrecordLegacyDocument,
  uploadLegacyDocument,
  type LegacyContract,
  type LegacyContractFile,
  type LegacyContractFolder,
} from "@/services/shipmentApi";
import { DOCUMENT_FILE_ACCEPT, formatFileSize, isSupportedDocumentFile } from "@/utils/documentFile";
import { formatDate } from "@/utils/domesticPurchase";
import { toDocumentPreviewUrl } from "@/utils/documentPreview";
import { preconnectGoogleDrive } from "@/utils/drivePreconnect";

// Cuộn: mỗi lần hiện thêm 30 hợp đồng khi gần tới cuối danh sách (danh sách đã tải hết một lần từ BE).
const SCROLL_BATCH = 30;
const LOAD_MORE_MARGIN = "600px";
// Cột danh sách từ md: số HĐ · ngày · NCC · thư mục backup · còn thiếu · nút (dòng tiêu đề và dòng dữ liệu dùng chung).
const ROW_GRID = "md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,2.2fr)_8.5rem] md:items-center md:gap-4";

export default function LegacyContractsPage() {
  const { can } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const canView = can("legacyContracts");
  const canAccept = can("legacyContracts", "edit");
  const [rows, setRows] = useState<LegacyContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(SCROLL_BATCH);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  // Chứng từ còn thiếu mới nhất của hợp đồng đã mở (khung mở rộng báo lên sau mỗi lần lưu / sửa); thay cho số liệu lúc tải danh sách.
  const [missingOverride, setMissingOverride] = useState<Record<string, string[]>>({});
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [documentNames, setDocumentNames] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!canView) router.replace("/");
  }, [canView, router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRows(await fetchLegacyContracts());
      setMissingOverride({});
      setOpenCode(null);
      setVisibleCount(SCROLL_BATCH);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t("lcErrorList"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (canView) void load();
  }, [canView, load]);

  useEffect(() => {
    getDocumentFolderNames().then(setDocumentNames).catch(() => {});
    preconnectGoogleDrive();
  }, []);

  const filtered = useMemo(() => {
    const text = search.trim().toLocaleLowerCase("vi");
    if (!text) return rows;
    return rows.filter((row) => [row.orderCode, row.supplierName].some((value) => String(value || "").toLocaleLowerCase("vi").includes(text)));
  }, [rows, search]);
  const visibleRows = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  const showMore = useCallback(() => setVisibleCount((count) => count + SCROLL_BATCH), []);
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!hasMore || !sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) showMore();
    }, { rootMargin: LOAD_MORE_MARGIN });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, showMore, visibleCount]);

  if (!canView) return null;

  return (
    <section className="mx-auto w-full max-w-7xl space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white sm:text-xl md:text-2xl">{t("lcMenu")}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-sm:hidden">{t("lcDescription")}</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="h-10 shrink-0 rounded-lg border border-gray-200 px-3 text-sm font-semibold text-gray-600 disabled:opacity-60 dark:border-gray-700 dark:text-gray-300">
          {t("refreshData")}
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="search"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setVisibleCount(SCROLL_BATCH); }}
          placeholder={t("lcSearchPlaceholder")}
          aria-label={t("lcSearchPlaceholder")}
          className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white sm:w-80"
        />
        {!loading && !error && rows.length > 0 && <p className="text-sm text-gray-500">{t("lcContractCount", { count: filtered.length })}</p>}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        {loading ? (
          <p className="p-6 text-sm text-gray-500">{t("lcLoading")}</p>
        ) : error ? (
          <div className="p-6 text-sm text-error-600">{error} <button type="button" onClick={() => void load()} className="ml-2 font-semibold underline">{t("lcRetry")}</button></div>
        ) : !filtered.length ? (
          <p className="p-6 text-sm text-gray-500">{rows.length ? t("lcNoMatch") : t("lcEmpty")}</p>
        ) : (
          <>
            <div className={`hidden bg-gray-50 px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:bg-gray-900/50 dark:text-gray-400 ${ROW_GRID}`}>
              <span>{t("lcContractNo")}</span>
              <span>{t("lcContractDate")}</span>
              <span>{t("supplier")}</span>
              <span>{t("lcBackupFolder")}</span>
              <span>{t("lcMissingColumn")}</span>
              <span />
            </div>
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {visibleRows.map((row) => {
                const expanded = openCode === row.orderCode;

                const missing = missingOverride[row.orderCode] ?? row.missingCodes;
                return (
                  <li key={row.orderCode}>
                    <div className={`flex items-start justify-between gap-3 px-4 py-3 text-sm ${expanded ? "bg-gray-50 dark:bg-white/[0.03]" : ""} ${ROW_GRID}`}>
                      <div className="min-w-0 space-y-0.5 md:contents">
                        <p className="break-all font-semibold text-gray-900 dark:text-white md:truncate" title={row.orderCode}>{row.orderCode}</p>
                        <p className="text-xs text-gray-500 md:text-sm md:text-gray-600 md:dark:text-gray-300">{formatDate(row.contractDate) || "—"}</p>
                        <p className="truncate text-gray-600 dark:text-gray-300" title={row.supplierName || ""}>{row.supplierName || "—"}</p>
                        <div className="min-w-0 text-xs md:text-sm">
                          {row.hasFolder
                            ? <span className="block truncate text-gray-700 dark:text-gray-300" title={row.folderName || ""}>{row.folderName}</span>
                            : <span className="text-error-600">{t("lcNoFolder")}</span>}
                        </div>
                        {/* Còn thiếu (gọn): một dòng đỏ "Thiếu x / 14 ▾", bấm mở danh sách mã + tên để người dùng biết cần tìm file nào bổ sung. */}
                        <div className="min-w-0 text-xs md:text-sm">
                          {missing.length === 0 ? (
                            <span className="text-gray-500">{t("lcMissingNone")}</span>
                          ) : (
                            <details className="group">
                              <summary className="flex cursor-pointer list-none items-center gap-1 text-error-600 [&::-webkit-details-marker]:hidden">
                                {t("lcMissingSummary", { count: missing.length, total: row.requiredCount })}
                                <span aria-hidden="true" className="text-[10px] transition-transform group-open:rotate-180">▾</span>
                              </summary>
                              <ul className="mt-1 space-y-0.5 text-xs">
                                {missing.map((code) => (
                                  <li key={code} className="flex min-w-0 gap-1.5">
                                    <span className="shrink-0 font-semibold text-error-600">{code}</span>
                                    <span className="min-w-0 truncate text-gray-500" title={documentDisplayName(documentNames[code])}>{documentDisplayName(documentNames[code]).replace(new RegExp(`^${code}\\s*`), "")}</span>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 md:text-right">
                        <button
                          type="button"
                          onClick={() => setOpenCode(expanded ? null : row.orderCode)}
                          aria-expanded={expanded}
                          className="min-h-9 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5"
                        >
                          {expanded ? t("lcCollapse") : t("lcOpenContract")}
                        </button>
                      </div>
                    </div>
                    {expanded && (
                      <LegacyContractPanel
                        orderCode={row.orderCode}
                        canAccept={canAccept}
                        documentNames={documentNames}
                        onMissingChange={(codes) => setMissingOverride((current) => ({ ...current, [row.orderCode]: codes }))}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            <div ref={sentinelRef} className="flex min-h-12 items-center justify-center border-t border-gray-100 px-4 py-3 dark:border-gray-800">
              {hasMore ? (
                <button type="button" onClick={showMore} className="h-10 rounded-lg border border-gray-200 px-4 text-xs font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]">{t("loadMore")}</button>
              ) : (
                <span className="text-xs text-gray-400">{t("allRecordsLoaded")}</span>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

interface PanelProps {
  orderCode: string;
  canAccept: boolean;
  documentNames: Record<string, string>;
  /** Chứng từ bắt buộc còn thiếu sau mỗi lần lưu / sửa (bảng cập nhật cột "Còn thiếu"). */
  onMissingChange: (codes: string[]) => void;
}

/** Nhóm file theo thư mục chứa (đường dẫn trong thư mục hợp đồng; "" = nằm ngay trong thư mục hợp đồng). */
function groupByFolder(files: LegacyContractFile[]): Array<{ path: string; files: LegacyContractFile[] }> {
  const groups = new Map<string, LegacyContractFile[]>();
  for (const file of files) {
    if (!groups.has(file.folderPath)) groups.set(file.folderPath, []);
    groups.get(file.folderPath)!.push(file);
  }
  return [...groups.entries()].map(([path, items]) => ({ path, files: items }));
}

/** File chọn từ máy, chờ chọn loại chứng từ rồi Lưu. */
interface LocalPick {
  key: string;
  file: File;
  code: string;
}

/**
 * Phần mở rộng của một hợp đồng. Chọn là lưu ngay, không có nút Lưu (người dùng chốt 15/12/2026); chọn nhầm thì nút Sửa:
 * (1) chứng từ đã ghi nhận — mỗi loại một dòng, nút Sửa (bỏ ghi nhận: chỉ gỡ khỏi chung_tu_drive, file trên Drive giữ nguyên,
 *     file quay lại danh sách, loại quay lại ô chọn để chọn file khác);
 * (2) "Tải từ máy" — chọn file, chọn loại chứng từ cho file (hệ thống nhận diện file theo loại đó) là tải lên ngay (chạy nền);
 * (3) file trong thư mục backup (nhóm theo thư mục con) — chọn mã còn thiếu là ghi ngay; bấm tên file để xem trước.
 * Mỗi loại chỉ cần một file: loại đã có / đang lưu / đang tải lên thì ẩn khỏi ô chọn.
 */
function LegacyContractPanel({ orderCode, canAccept, documentNames, onMissingChange }: PanelProps) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const { confirm } = useSystemConfirm();
  const { enqueueUploadTask } = useDocumentUploadQueue();
  const [folder, setFolder] = useState<LegacyContractFolder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // fileId (file trong thư mục backup) → mã đang lưu (ô chọn giữ mã đó và khoá tới khi lưu xong).
  const [savingCodes, setSavingCodes] = useState<Record<string, string>>({});
  // File chọn từ máy, chờ chọn loại chứng từ (chọn xong là tải lên).
  const [localPicks, setLocalPicks] = useState<LocalPick[]>([]);
  // Mã đang tải file từ máy lên (chạy nền).
  const [uploadingCodes, setUploadingCodes] = useState<string[]>([]);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onMissingChangeRef = useRef(onMissingChange);
  useEffect(() => { onMissingChangeRef.current = onMissingChange; });

  const load = useCallback(async () => {
    try {
      setFolder(await openLegacyContractFolder(orderCode));
      setError("");
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : t("lcErrorFolder"));
    } finally {
      setLoading(false);
    }
  }, [orderCode, t]);

  useEffect(() => { void load(); }, [load]);

  const files = useMemo(() => folder?.files || [], [folder]);
  const pendingFiles = useMemo(() => files.filter((file) => !file.acceptedCode), [files]);
  const groups = useMemo(() => groupByFolder(pendingFiles), [pendingFiles]);
  // Khung xem giữ mọi file (kể cả file đã ghi nhận, đã ẩn khỏi danh sách) để không mất file đang xem.
  const previewItems = useMemo(() => files.map((file) => ({ url: toDocumentPreviewUrl(file.fileUrl), fileName: file.fileName, title: file.fileName })), [files]);
  const previewIndex = files.findIndex((file) => file.fileId === previewId);
  const codeLabel = (code: string) => documentDisplayName(documentNames[code]) || code;
  const requiredCodes = useMemo(() => folder?.requiredCodes || [], [folder]);
  const recorded = useMemo(() => new Set(folder?.recordedCodes || []), [folder]);
  const missingCodes = useMemo(() => requiredCodes.filter((code) => !recorded.has(code)), [requiredCodes, recorded]);
  const recordedDocuments = folder?.recordedDocuments || [];

  // Bảng cập nhật cột "Còn thiếu" theo dữ liệu mới nhất của hợp đồng.
  const missingKey = missingCodes.join(",");
  useEffect(() => {
    if (folder) onMissingChangeRef.current(missingKey ? missingKey.split(",") : []);
  }, [folder, missingKey]);

  // Mã đang lưu cho file khác hoặc đang tải từ máy lên: ẩn khỏi ô chọn (mỗi loại chỉ cần một file).
  const busyCodes = new Set([...Object.values(savingCodes), ...uploadingCodes]);
  const codeOptions = missingCodes.filter((code) => !busyCodes.has(code)).map((code) => <option key={code} value={code}>{codeLabel(code)}</option>);

  const addLocalFiles = (list: FileList | null) => {
    const picked = Array.from(list || []);
    const unsupported = picked.filter((file) => !isSupportedDocumentFile(file));
    if (unsupported.length) notify(t("lcUnsupportedFile", { file: unsupported.map((file) => file.name).join(", ") }), "warning");
    const supported = picked.filter((file) => isSupportedDocumentFile(file));
    if (supported.length) {
      setLocalPicks((current) => [...current, ...supported.map((file, index) => ({ key: `local-${Date.now()}-${index}-${file.name}`, file, code: "" }))]);
    }
  };

  /** Chọn mã cho file trong thư mục backup là ghi ngay; xong thì tải lại hợp đồng (file sang phần Đã ghi nhận, mã ẩn đi). */
  const saveFile = async (target: LegacyContractFile, code: string) => {
    if (!canAccept || !code || target.acceptedCode || savingCodes[target.fileId] || recorded.has(code) || busyCodes.has(code)) return;
    setSavingCodes((current) => ({ ...current, [target.fileId]: code }));
    const startedAt = startActivityTimer();
    try {
      const result = await acceptLegacyContractFiles(orderCode, [{ fileId: target.fileId, documentCode: code }]);
      if (result.accepted > 0) {
        recordActivity(user, {
          startedAt,
          action: "LEGACY_CONTRACT_ACCEPT",
          location: `Support/LegacyContracts/${orderCode}/${code}`,
          detail: t("lcActivityAccept", { orderCode, count: result.accepted, files: `${code}: ${target.fileName}` }),
        });
      }
    } catch (saveError) {
      notify(saveError instanceof Error ? saveError.message : t("lcErrorAccept"), "error");
    } finally {
      await load();
      setSavingCodes((current) => Object.fromEntries(Object.entries(current).filter(([fileId]) => fileId !== target.fileId)));
    }
  };

  /** Chọn loại cho file từ máy là tải lên ngay (chạy nền qua hàng đợi upload chung); xong thì tải lại hợp đồng. */
  const uploadLocalPick = (pick: LocalPick, code: string) => {
    if (!canAccept || !code || recorded.has(code) || busyCodes.has(code)) return;
    setLocalPicks((current) => current.filter((item) => item.key !== pick.key));
    setUploadingCodes((current) => [...new Set([...current, code])]);
    const startedAt = startActivityTimer();
    enqueueUploadTask({
      title: `${orderCode} · ${code}`,
      items: [{ name: pick.file.name, size: pick.file.size }],
      successMessage: t("lcUploaded", { codes: code, orderCode }),
      run: async (_indexes, report) => {
        try {
          const uploaded = await report.limit((releaseSlot) => uploadLegacyDocument(orderCode, code, pick.file, {
            onProgress: (progress) => report.progress(0, progress.loaded),
            onBytesUploaded: releaseSlot,
          }));
          recordActivity(user, {
            startedAt,
            action: "LEGACY_CONTRACT_UPLOAD",
            location: `Support/LegacyContracts/${orderCode}/${code}`,
            detail: t("lcActivityUpload", { orderCode, code, file: uploaded.fileName }),
          });
          report.done(0);
        } catch (uploadError) {
          report.fail(0, uploadError);
        }
      },
      onSettled: async () => {
        setUploadingCodes((current) => current.filter((item) => item !== code));
        await load();
      },
    });
    notify(t("uploadQueuedBackground", { count: 1 }), "info");
  };

  /** Nút Sửa: bỏ ghi nhận một chứng từ (chọn nhầm) — chỉ gỡ khỏi hệ thống, file trên Drive giữ nguyên để chọn lại. */
  const editRecorded = async (code: string, fileName: string) => {
    if (!canAccept || editingCode) return;
    const approved = await confirm({
      title: t("lcEditTitle", { code }),
      message: t("lcEditMessage", { code: codeLabel(code), file: fileName }),
      confirmText: t("lcEditConfirm"),
      cancelText: t("goBack"),
    });
    if (!approved) return;
    setEditingCode(code);
    const startedAt = startActivityTimer();
    try {
      await unrecordLegacyDocument(orderCode, code);
      recordActivity(user, {
        startedAt,
        action: "LEGACY_CONTRACT_UNRECORD",
        location: `Support/LegacyContracts/${orderCode}/${code}`,
        detail: t("lcActivityUnrecord", { orderCode, code, file: fileName }),
      });
      await load();
    } catch (editError) {
      notify(editError instanceof Error ? editError.message : t("lcErrorEdit"), "error");
    } finally {
      setEditingCode(null);
    }
  };

  if (loading) return <p className="border-t border-gray-100 px-4 py-4 text-sm text-gray-500 dark:border-gray-800">{t("lcFolderLoading")}</p>;
  if (error || !folder) return <p className="border-t border-gray-100 px-4 py-4 text-sm text-error-600 dark:border-gray-800">{error || t("lcErrorFolder")}</p>;

  return (
    <div className="space-y-3 border-t border-gray-100 bg-gray-50/60 px-3 py-3 dark:border-gray-800 dark:bg-white/[0.02] sm:px-4">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={DOCUMENT_FILE_ACCEPT}
        className="hidden"
        onChange={(event) => {
          addLocalFiles(event.target.files);
          event.target.value = "";
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
        {folder.folder ? (
          <a href={folder.folder.url} target="_blank" rel="noreferrer" className="min-w-0 truncate text-brand-600 hover:underline dark:text-brand-300" title={folder.folder.name}>
            {folder.folder.name} · {t("lcOpenOnDrive")}
          </a>
        ) : (
          <span className="min-w-0 text-error-600">{t("lcNoFolderHint", { orderCode })}</span>
        )}
        <div className="flex items-center gap-3">
          <span>{t("lcRequiredProgress", { done: requiredCodes.length - missingCodes.length, total: requiredCodes.length })}</span>
          {canAccept && missingCodes.length > 0 && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-9 shrink-0 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-white/5"
            >
              {t("lcUploadLocal")}
            </button>
          )}
        </div>
      </div>
      {!canAccept && <p className="text-xs text-gray-500">{t("lcViewOnlyHint")}</p>}
      {missingCodes.length === 0 && (
        <p className="rounded-lg border border-gray-200 bg-white px-3 py-3 text-sm text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">{t("lcAllRequiredRecorded")}</p>
      )}

      {/* (1) Chứng từ đã ghi nhận: mỗi loại một dòng, nút Sửa nếu chọn nhầm. */}
      {recordedDocuments.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
          <p className="border-b border-gray-100 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-200">
            {t("lcRecordedTitle", { count: recordedDocuments.length })}
          </p>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {recordedDocuments.map((doc) => {
              const first = doc.files[0];
              const fileName = first?.fileName || first?.fileId || "";
              return (
                <li key={doc.documentCode} className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:gap-3">
                  <span className="text-sm font-semibold text-gray-800 dark:text-gray-200 sm:w-44 sm:shrink-0">{codeLabel(doc.documentCode)}</span>
                  <span className="min-w-0 flex-1 text-sm">
                    {doc.pass ? (
                      <span className="text-gray-500">PASS</span>
                    ) : (
                      <>
                        {first?.fileUrl
                          ? <a href={first.fileUrl} target="_blank" rel="noreferrer" className="break-all text-gray-700 hover:underline dark:text-gray-300">{fileName}</a>
                          : <span className="break-all text-gray-700 dark:text-gray-300">{fileName}</span>}
                        {first?.uploadedBy && <span className="block text-xs text-gray-500">{t("lcRecordedBy", { name: first.uploadedBy })}</span>}
                      </>
                    )}
                  </span>
                  {canAccept && doc.editable && (
                    <button
                      type="button"
                      onClick={() => void editRecorded(doc.documentCode, fileName)}
                      disabled={Boolean(editingCode)}
                      className="min-h-9 shrink-0 self-start rounded-lg border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/5 sm:self-auto"
                    >
                      {editingCode === doc.documentCode ? t("lcEditing") : t("lcEdit")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* (2) File chọn từ máy: mỗi file chọn một loại chứng từ, Lưu thì tải lên thư mục backup. */}
      {canAccept && localPicks.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
          <p className="border-b border-gray-100 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-200">
            {t("lcLocalTitle")}
          </p>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {localPicks.map((pick) => (
              <li key={pick.key} className="flex flex-col gap-1.5 px-3 py-2 sm:flex-row sm:items-center sm:gap-3">
                <span className="min-w-0 flex-1 break-all text-sm text-gray-900 dark:text-white">
                  {pick.file.name} <span className="text-xs text-gray-500">· {formatFileSize(pick.file.size)}</span>
                </span>
                <div className="flex items-center gap-2 sm:w-64 sm:shrink-0">
                  <select
                    value=""
                    onChange={(event) => uploadLocalPick(pick, event.target.value)}
                    aria-label={`${pick.file.name}: ${t("lcChooseCode")}`}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                  >
                    <option value="">{t("lcChooseCode")}</option>
                    {codeOptions}
                  </select>
                  <button
                    type="button"
                    onClick={() => setLocalPicks((current) => current.filter((item) => item.key !== pick.key))}
                    aria-label={`${t("lcRemoveLocal")} ${pick.file.name}`}
                    title={t("lcRemoveLocal")}
                    className="h-9 w-9 shrink-0 rounded-lg text-lg leading-none text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-gray-200"
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className="border-t border-gray-100 px-3 py-2 text-xs text-gray-500 dark:border-gray-800">{t("lcLocalHint")}</p>
        </div>
      )}

      {/* (3) File có sẵn trong thư mục backup: chọn mã còn thiếu cho file, bấm tên để xem trước. */}
      {folder.found && files.length === 0 && <p className="text-sm text-gray-500">{t("lcFolderEmpty")}</p>}
      {folder.found && files.length > 0 && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* Khung xem trước: dưới lg nằm trên danh sách, chỉ hiện khi đã chọn file; từ lg nằm bên phải, dính khi cuộn. */}
          <div className={`order-first lg:order-last ${previewIndex >= 0 ? "" : "max-lg:hidden"}`}>
            <div className="flex h-[60vh] flex-col overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 lg:sticky lg:top-[85px] lg:h-[75vh]">
              {previewIndex >= 0 ? (
                <>
                  <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 dark:border-gray-800">
                    <p className="min-w-0 truncate text-xs text-gray-600 dark:text-gray-300" title={files[previewIndex].fileName}>
                      {files[previewIndex].fileName}
                      {files[previewIndex].acceptedCode ? ` · ${t("lcAcceptedAs", { code: files[previewIndex].acceptedCode })}` : ""}
                    </p>
                    <a href={files[previewIndex].fileUrl} target="_blank" rel="noreferrer" className="shrink-0 text-xs text-brand-600 hover:underline dark:text-brand-300">{t("lcOpenOnDrive")}</a>
                  </div>
                  <div className="relative flex min-h-0 flex-1 bg-gray-100 p-2 dark:bg-gray-950">
                    <CachedFilePreview items={previewItems} index={previewIndex} />
                  </div>
                </>
              ) : (
                <p className="m-auto px-4 text-center text-sm text-gray-400">{t("lcPreviewHint")}</p>
              )}
            </div>
          </div>

          <div className="min-w-0 space-y-3">
            {canAccept && missingCodes.length > 0 && pendingFiles.length > 0 && <p className="text-xs text-gray-500">{t("lcAutoSaveHint")}</p>}
            {pendingFiles.length === 0 && <p className="rounded-lg border border-gray-200 bg-white px-3 py-4 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900">{t("lcAllAccepted")}</p>}
            {groups.map((group) => (
              <div key={group.path || "(root)"} className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
                {group.path && (
                  <p className="break-all border-b border-gray-100 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-200">
                    {group.path} · {t("lcFileCountShort", { count: group.files.length })}
                  </p>
                )}
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {group.files.map((file) => {
                    const active = file.fileId === previewId;
                    const savingCode = savingCodes[file.fileId] || "";
                    return (
                      <li key={file.fileId} className={`flex flex-col gap-1.5 px-3 py-2 sm:flex-row sm:items-center sm:gap-3 ${active ? "bg-brand-50/60 dark:bg-brand-500/10" : ""}`}>
                        <button
                          type="button"
                          onClick={() => setPreviewId(file.fileId)}
                          aria-current={active ? "true" : undefined}
                          className={`min-w-0 flex-1 break-all text-left text-sm hover:underline ${active ? "font-semibold text-brand-700 dark:text-brand-300" : "text-gray-900 dark:text-white"}`}
                        >
                          {file.fileName}
                        </button>
                        {canAccept && (savingCode || missingCodes.length > 0) && (
                          <div className="flex items-center gap-2 sm:w-56 sm:shrink-0">
                            <select
                              value={savingCode}
                              onChange={(event) => void saveFile(file, event.target.value)}
                              disabled={Boolean(savingCode)}
                              aria-label={`${file.fileName}: ${t("lcChooseCode")}`}
                              className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 text-sm disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                            >
                              <option value="">{t("lcChooseCode")}</option>
                              {savingCode && <option value={savingCode}>{codeLabel(savingCode)}</option>}
                              {codeOptions}
                            </select>
                            {savingCode && <span className="shrink-0 text-xs text-gray-500">{t("lcSaving")}</span>}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}

