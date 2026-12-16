"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { getSalesEmailDraft, sendSalesEmail } from "@/services/salesApi";

const INPUT = "w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

/**
 * Gửi email khách của đơn bán (BE GET / POST /api/ban-hang/email — Gmail của người bấm, người dùng chốt 05/12/2026: mỗi phần một email; khách lấy email trong
 * danh mục khách hàng). Khách chưa có email: báo ngay và cho gõ người nhận. Nội dung soạn sẵn (dòng hàng, tổng tiền) sửa được.
 * Mở từ bước ② "Gửi khách ký" của node 1 (người dùng duyệt bản vẽ 11/12/2026); dòng Đính kèm = file Word giấy tờ (bỏ tick thì gửi không kèm; thiếu thông tin → lý do).
 */
export default function SalesEmailDialog({ code, onClose, onSent }: { code: string; onClose: () => void; onSent?: () => void }) {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [noEmail, setNoEmail] = useState(false);
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState<{ fileName: string } | null>(null);
  const [attachReason, setAttachReason] = useState<string | null>(null);
  const [attach, setAttach] = useState(true);

  useEffect(() => {
    let active = true;
    getSalesEmailDraft(code)
      .then((draft) => {
        if (!active) return;
        setTo(draft.to); setSubject(draft.subject); setText(draft.text); setNoEmail(!draft.to);
        setAttachment(draft.dinh_kem || null); setAttachReason(draft.dinh_kem_ly_do || null);
      })
      .catch((error) => { if (active) notify(error instanceof Error ? error.message : t("slEmailError"), "error"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [code, notify, t]);

  const send = async () => {
    if (sending) return;
    if (!to.trim()) { notify(t("slEmailNoCustomerEmail"), "warning"); return; }
    setSending(true);
    try {
      const result = await sendSalesEmail(code, { to, subject, text, dinh_kem: Boolean(attachment) && attach });
      notify(t("slEmailSent", { to: result.to.join(", ") }), "success");
      onSent?.();
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : t("slEmailError"), "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[99999] flex items-end justify-center bg-gray-900/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={t("slEmailCustomer")}>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white dark:bg-gray-900 sm:rounded-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 dark:border-gray-800">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">{t("slEmailCustomer")}</h3>
          <button type="button" onClick={onClose} aria-label={t("cancel")} className="flex h-9 w-9 items-center justify-center rounded-lg text-xl text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">×</button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? <p className="text-sm text-gray-500">{t("dpLoading")}</p> : (
            <>
              {noEmail && <p className="rounded-lg bg-warning-50 px-3 py-2 text-sm text-warning-700 dark:bg-warning-500/10 dark:text-warning-300">{t("slEmailNoCustomerEmail")}</p>}
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t("slEmailTo")}
                <input type="email" value={to} onChange={(event) => setTo(event.target.value)} className={`mt-1 h-10 ${INPUT}`} />
              </label>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t("slEmailSubject")}
                <input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={250} className={`mt-1 h-10 ${INPUT}`} />
              </label>
              <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-white/[0.03]">
                <span className="text-xs font-semibold text-gray-500">{t("slEmailAttachment")}:</span>
                {attachment ? (
                  <label className="inline-flex min-w-0 items-center gap-2">
                    <input type="checkbox" checked={attach} onChange={(event) => setAttach(event.target.checked)} className="h-4 w-4" />
                    <span className="min-w-0 break-all rounded bg-white px-2 py-0.5 text-xs font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-200">📄 {attachment.fileName}</span>
                  </label>
                ) : <span className="text-xs text-gray-500">{attachReason || t("slEmailNoAttachment")}</span>}
              </div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t("slEmailBody")}
                <textarea value={text} onChange={(event) => setText(event.target.value)} rows={12} className={`mt-1 py-2 ${INPUT}`} />
              </label>
            </>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800">
          <button type="button" onClick={onClose} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
          <button type="button" onClick={() => void send()} disabled={loading || sending} className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">{sending ? t("slEmailSending") : t("slEmailSend")}</button>
        </div>
      </div>
    </div>
  );
}
