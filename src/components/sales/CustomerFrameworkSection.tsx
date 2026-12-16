"use client";

import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import ContractEditorDialog from "@/components/contract/ContractEditorDialog";
import FrameworkContractLink from "@/components/sales/FrameworkContractLink";
import { useAuth } from "@/context/AuthContext";
import { useDocumentUploadQueue } from "@/context/DocumentUploadQueueContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import {
  getFrameworkUsage,
  downloadFrameworkContract, getFrameworkContractEditor, removeFrameworkContract, resetFrameworkContractClauses, saveFrameworkContractClauses, updateFrameworkContract,
  uploadFrameworkContract, type FrameworkContract, type FrameworkContractInput,
} from "@/services/salesApi";
import { formatDate } from "@/utils/domesticPurchase";
import { DOCUMENT_FILE_ACCEPT, isSupportedDocumentFile } from "@/utils/documentFile";
import { defaultFrameworkEnd, suggestFrameworkNumber } from "@/utils/salesOrder";

const INPUT = "mt-1 h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm font-normal outline-none focus:border-brand-400 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const BUTTON = "min-h-9 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.03]";
const todayText = () => new Date().toLocaleDateString("sv-SE");
/** Ngày sau một ngày YYYY-MM-DD (HĐNT mới nối tiếp HĐNT cũ). */
const dayAfter = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

/**
 * Cho form khách hàng bao ngoài: bấm Lưu chung thì lưu luôn HĐNT đang sửa / đang thêm (false = HĐNT chưa hợp lệ, đừng đóng bảng).
 * Khách MỚI (chưa có mã — người dùng chốt 10/12/2026: thêm khách mới cũng nhập được HĐNT): form gọi validate() TRƯỚC khi tạo khách, tạo xong gọi
 * flush(<mã khách vừa tạo>) để upload HĐNT (chạy nền) cho khách đó.
 */
export type CustomerFrameworkHandle = { flush: (customerId?: string) => Promise<boolean>; validate: () => boolean };

/**
 * Mục "Hợp đồng nguyên tắc" trong bảng sửa khách hàng (Danh mục › Khách hàng — người dùng chốt 04–05/12/2026): khách có DANH SÁCH HĐNT, ký HĐNT mới thì
 * "Thêm HĐNT mới" (ghi thêm — HĐNT cũ giữ lại để đơn cũ vẫn khớp đúng HĐNT của nó). Mỗi HĐNT: link nhỏ file + trạng thái, Gia hạn / sửa (giữ file), Xoá
 * (chỉ HĐNT nhập nhầm). Upload chạy nền. Quyền: sửa danh mục khách hàng hoặc sửa đơn bán (BE chặn như vậy). Nằm trong form khách → mọi nút type="button".
 */
export default function CustomerFrameworkSection({ customerId, customerName, frameworks, onChanged, handleRef }: {
  /** null = khách đang thêm mới (chưa có mã): chỉ nhập HĐNT, upload khi form lưu khách xong (handleRef.flush(mã mới)). */
  customerId: string | null;
  customerName: string;
  /** Mọi HĐNT của khách, mới nhất trước (utils/salesOrder.frameworkList). */
  frameworks: FrameworkContract[];
  onChanged: () => Promise<void> | void;
  /**
   * Mục này nằm trong form khách hàng (người dùng báo 09/12/2026: sửa HĐNT rồi bấm Lưu chung / Enter thì chỉ lưu khách, HĐNT mất) → form gọi flush() trước khi lưu khách.
   */
  handleRef?: RefObject<CustomerFrameworkHandle | null>;
}) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { notify } = useSystemNotification();
  const { confirm } = useSystemConfirm();
  const { enqueueUploadTask } = useDocumentUploadQueue();
  const fileRef = useRef<HTMLInputElement>(null);
  const [today] = useState(todayText);
  const canEdit = can("catalogCustomers", "edit") || can("salesOrders", "edit");
  // HĐNT đang dùng cho đơn đặt hàng chưa huỷ (BE so_hdnt — người dùng chốt 14/12/2026): khoá Gia hạn / Xoá, ghi "Đang dùng cho n ĐĐH". Lỗi đọc thì không khoá ở FE
  // (BE vẫn chặn 409 FRAMEWORK_CONTRACT_IN_USE).
  const [usage, setUsage] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!customerId || !frameworks.length) return undefined;
    let alive = true;
    getFrameworkUsage(customerId).then((data) => { if (alive) setUsage(data || {}); }).catch(() => {});
    return () => { alive = false; };
  }, [customerId, frameworks.length]);
  const usedBy = (number: string) => usage[number.replace(/\s+/g, " ").trim().toUpperCase()] || 0;
  /** Form trống cho HĐNT mới: bắt đầu ngay sau HĐNT mới nhất (không có → hôm nay), kết thúc 31/12 năm bắt đầu. */
  const blankForm = (): FrameworkContractInput => {
    const start = (frameworks[0]?.ngay_ket_thuc && dayAfter(frameworks[0].ngay_ket_thuc)) || todayText();
    return { so_hop_dong: "", ngay_bat_dau: start, ngay_ket_thuc: defaultFrameworkEnd(start) };
  };
  // Người dùng chốt 10/12/2026: khách CHƯA có HĐNT (thêm mới / khách cũ chưa có) → ô nhập HĐNT hiện sẵn, không phải bấm "Tải lên HĐNT" (thừa một bước).
  // Để trống (chưa gõ số, chưa chọn file) = không có HĐNT, vẫn lưu khách bình thường.
  const startInline = canEdit && frameworks.length === 0;
  const [mode, setMode] = useState<"view" | "upload" | "edit">(() => (startInline ? "upload" : "view"));
  const [editingFile, setEditingFile] = useState<string | null>(null);
  const [form, setForm] = useState<FrameworkContractInput>(() => (startInline ? blankForm() : { so_hop_dong: "", ngay_bat_dau: "", ngay_ket_thuc: "" }));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  /** Đang soạn HĐNT (số + ngày ký lấy từ ô nhập lúc bấm) — BE DEPLOY.md 8.107: chỉ điều khoản sửa được, lưu theo số HĐNT. */
  const [drafting, setDrafting] = useState<{ customerId: string; number: string; day: string } | null>(null);
  /** Ô nhập HĐNT đang hiện sẵn cho khách chưa có HĐNT (không có nút Huỷ — không có gì để quay lại). */
  const inline = mode === "upload" && frameworks.length === 0;
  // Số HĐNT điền sẵn (người dùng chốt 14/12/2026): HĐNT mới gợi ý <STT>-HDNT-VTF-<KHÁCH>-<năm> theo tên khách + năm bắt đầu, tự đổi khi đổi tên khách / ngày
  // tới khi người dùng sửa ô số (numberEdited) — sửa rồi thì giữ đúng số người dùng gõ.
  const [numberEdited, setNumberEdited] = useState(false);
  const suggestedNumber = suggestFrameworkNumber(frameworks.map((framework) => framework.so_hop_dong), customerName, form.ngay_bat_dau);
  const numberValue = mode === "upload" && !numberEdited ? suggestedNumber : form.so_hop_dong;
  /** Chưa nhập gì vào ô HĐNT mới (số gợi ý sẵn + ngày tự điền không tính) → không có HĐNT để lưu. */
  const pristine = mode === "upload" && !file && (!numberEdited || !form.so_hop_dong.trim());

  const openNew = () => {
    setForm(blankForm());
    setNumberEdited(false);
    setFile(null);
    setEditingFile(null);
    setMode("upload");
  };
  const openEdit = (framework: FrameworkContract) => {
    setForm({ so_hop_dong: framework.so_hop_dong, ngay_bat_dau: framework.ngay_bat_dau || "", ngay_ket_thuc: framework.ngay_ket_thuc });
    setEditingFile(framework.fileId);
    setMode("edit");
  };
  // Đổi ngày bắt đầu: ngày kết thúc còn trống / còn là mặc định của ngày cũ thì đổi theo.
  const setSignedOn = (value: string) => setForm((current) => ({
    ...current,
    ngay_bat_dau: value,
    ngay_ket_thuc: !current.ngay_ket_thuc || current.ngay_ket_thuc === defaultFrameworkEnd(current.ngay_bat_dau) ? defaultFrameworkEnd(value) : current.ngay_ket_thuc,
  }));

  const validate = (needFile: boolean) => {
    if (!numberValue.trim()) return t("fcErrNumber");
    if (!form.ngay_bat_dau || !form.ngay_ket_thuc || form.ngay_ket_thuc < form.ngay_bat_dau) return t("fcErrDates");
    if (needFile && !file) return t("fcErrFile");
    return "";
  };

  /** HĐNT đang nhập dở có hợp lệ không (không có gì đang nhập = hợp lệ); sai thì báo. Khách mới gọi trước khi tạo khách. */
  const checkPending = (): boolean => {
    if (mode === "view" || pristine) return true;
    const problem = validate(mode === "upload") || (mode === "upload" && file && !isSupportedDocumentFile(file) ? t("dpUnsupportedFiles", { files: file.name }) : "");
    if (problem) notify(problem, "warning");
    return !problem;
  };

  /** Lưu HĐNT đang sửa / thêm; true = xong (hoặc không có gì để lưu). targetId: mã khách vừa tạo (khách mới). */
  const submit = async (targetId?: string): Promise<boolean> => {
    if (mode === "view" || pristine) return true;
    if (busy) return false;
    if (!checkPending()) return false;
    const owner = targetId || customerId;
    if (!owner) return true; // khách mới chưa lưu: giữ phần đang nhập, upload sau khi form tạo khách
    const input = { ...form, so_hop_dong: numberValue.trim() };
    if (mode === "edit") {
      if (!editingFile) return false;
      setBusy(true);
      try {
        await updateFrameworkContract(owner, editingFile, input);
        notify(t("fcUpdated"), "success");
        setMode("view");
        await onChanged();
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : t("fcSaveError"), "error");
        return false;
      } finally {
        setBusy(false);
      }
    }
    if (!file) return false;
    // Upload chạy nền (người dùng chốt: mọi upload đều chạy nền) — xong mới ghi thêm HĐNT, rồi tải lại danh mục.
    const selected = file;
    enqueueUploadTask({
      title: `${customerName} · ${t("fcTitle")}`,
      items: [{ name: selected.name, size: selected.size }],
      successMessage: t("fcUploaded"),
      run: async (indexes, report) => {
        try {
          await uploadFrameworkContract(owner, selected, input, (progress) => report.progress(0, progress.loaded));
          report.done(0);
        } catch (error) {
          report.fail(0, error);
        }
      },
      onSettled: async ({ done }) => { if (done.length) await onChanged(); },
    });
    notify(t("uploadQueuedBackground", { count: 1 }), "info");
    setMode("view");
    return true;
  };
  useImperativeHandle(handleRef, () => ({ flush: submit, validate: checkPending }));
  // Enter trong ô HĐNT = lưu HĐNT (không để nổi lên form khách hàng — form đó sẽ lưu khách rồi đóng bảng).
  const onEditKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    // Khách mới: Enter không lưu riêng HĐNT (chưa có mã khách) — HĐNT lưu cùng lúc bấm Lưu khách hàng.
    if (customerId) void submit();
  };

  const remove = async (framework: FrameworkContract) => {
    if (busy || !framework.fileId || !customerId) return;
    const approved = await confirm({
      title: t("fcRemoveTitle"),
      message: t("fcRemoveMessage", { file: framework.fileName || framework.so_hop_dong }),
      confirmText: t("fcRemove"),
      tone: "danger",
    });
    if (!approved) return;
    setBusy(true);
    try {
      await removeFrameworkContract(customerId, framework.fileId);
      notify(t("fcRemoved"), "success");
      await onChanged();
    } catch (error) {
      notify(error instanceof Error ? error.message : t("fcSaveError"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 border-t border-gray-100 pt-4 dark:border-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t("fcTitle")}</h4>
      </div>

      {mode === "view" ? (
        <>
          {frameworks.length ? (
            <ul className="mt-2 space-y-2">
              {frameworks.map((framework) => (
                <li key={framework.fileId || framework.fileUrl} className="space-y-1 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-900/60">
                  <FrameworkContractLink framework={framework} date={today} />
                  <p className="break-words text-xs text-gray-500">
                    {t("fcSignedOn")}: {formatDate(framework.ngay_bat_dau)} · {t("fcValidTo")}: {formatDate(framework.ngay_ket_thuc)}
                    {framework.fileName ? <span className="break-all"> · {framework.fileName}</span> : null}
                  </p>
                  {usedBy(framework.so_hop_dong) > 0 && <p className="text-xs font-medium text-gray-600 dark:text-gray-300">{t("fcInUse", { count: usedBy(framework.so_hop_dong) })}</p>}
                  {canEdit && framework.fileId && !usedBy(framework.so_hop_dong) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button type="button" onClick={() => openEdit(framework)} disabled={busy} className={BUTTON}>{t("fcRenew")}</button>
                      <button type="button" onClick={() => void remove(framework)} disabled={busy} className={`${BUTTON} border-error-200 text-error-600 hover:bg-error-50 dark:border-error-500/30 dark:text-error-300`}>{t("fcRemove")}</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-gray-500">{t("fcNone")}</p>}
          <p className="mt-1 text-xs text-gray-400">{t("fcHint")}</p>
          {canEdit && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={openNew} disabled={busy} className="min-h-9 rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/30 dark:text-brand-300">
                {frameworks.length ? t("fcAddNew") : t("fcUpload")}
              </button>
            </div>
          )}
        </>
      ) : (
        <div onKeyDown={onEditKeyDown} className="mt-2 grid grid-cols-1 gap-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700 sm:grid-cols-3">
          {inline && <p className="text-xs text-gray-500 dark:text-gray-400 sm:col-span-3">{t("fcInlineHint")}</p>}
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 sm:col-span-3">
            {t("fcNumber")} <span className="font-normal text-gray-400">({t("fcNumberExample")})</span> <span className="text-error-500">*</span>
            <input value={numberValue} onChange={(event) => { const value = event.target.value; setNumberEdited(true); setForm((current) => ({ ...current, so_hop_dong: value })); }}
              maxLength={100} placeholder={t("fcNumberExample")} className={INPUT} />
          </label>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">
            {t("fcSignedOn")} <span className="text-error-500">*</span>
            <input type="date" value={form.ngay_bat_dau} onChange={(event) => setSignedOn(event.target.value)} className={INPUT} />
          </label>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">
            {t("fcValidTo")} <span className="text-error-500">*</span>
            <input type="date" value={form.ngay_ket_thuc} onChange={(event) => setForm((current) => ({ ...current, ngay_ket_thuc: event.target.value }))} className={INPUT} />
          </label>
          {mode === "upload" && (
            <div className="min-w-0 text-xs font-medium text-gray-600 dark:text-gray-300">
              <span>{t("fcFile")} <span className="text-error-500">*</span></span>
              <input ref={fileRef} type="file" accept={DOCUMENT_FILE_ACCEPT} className="hidden" onChange={(event) => setFile(event.target.files?.[0] || null)} />
              <button type="button" onClick={() => fileRef.current?.click()} title={file?.name} className="mt-1 flex h-10 w-full min-w-0 items-center rounded-xl border border-dashed border-gray-300 px-3 text-left text-sm font-normal text-gray-600 hover:border-brand-400 dark:border-gray-600 dark:text-gray-300">
                <span className="truncate">{file ? file.name : t("fcChooseFile")}</span>
              </button>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2 sm:col-span-3">
            {/* Không có nút lưu riêng (người dùng chốt 14/12/2026): HĐNT lưu cùng nút Lưu của bảng khách hàng / Ctrl + S. */}
            <p className="mr-auto self-center text-xs text-gray-500 dark:text-gray-400">{t("fcSaveWithCustomer")}</p>
            {/* Soạn HĐNT từ mẫu (chỉ sửa điều khoản, lưu theo số) — cần khách đã có mã + số HĐNT. */}
            {customerId && mode === "upload" && (
              <button type="button" onClick={() => setDrafting({ customerId, number: numberValue.trim(), day: form.ngay_bat_dau })} disabled={busy || !numberValue.trim()}
                title={numberValue.trim() ? undefined : t("fcDraftNeedNumber")} className={`${BUTTON} border-brand-200 text-brand-600 hover:bg-brand-50 dark:border-brand-500/30 dark:text-brand-300`}>
                {t("fcDraft")}
              </button>
            )}
            {!inline && <button type="button" onClick={() => setMode("view")} disabled={busy} className={BUTTON}>{t("cancel")}</button>}
          </div>
        </div>
      )}
      {drafting && (
        <ContractEditorDialog
          load={() => getFrameworkContractEditor(drafting.customerId, drafting.number, drafting.day)}
          save={(blocks) => saveFrameworkContractClauses(drafting.customerId, drafting.number, blocks)}
          reset={() => resetFrameworkContractClauses(drafting.customerId, drafting.number)}
          downloadWord={() => downloadFrameworkContract(drafting.customerId, drafting.number, drafting.day)}
          onClose={() => setDrafting(null)}
        />
      )}
    </div>
  );
}
