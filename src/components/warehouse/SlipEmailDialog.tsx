"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { previewSlipEmail, sendSlipEmail, type SlipEmailPreview } from "@/services/warehouseApi";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const ROW = "flex items-center gap-2 border-b border-gray-200 dark:border-gray-700";
const LABEL = "w-14 shrink-0 text-sm text-gray-500 dark:text-gray-400";
const FIELD = "min-w-0 flex-1 bg-transparent py-2 text-sm text-gray-900 outline-none disabled:opacity-60 dark:text-white";

/**
 * Hộp soạn email gửi kho (người dùng chốt 20/11/2026: gọn như soạn email, công ty gửi email ngắn; không cần CC): Từ (Gmail người đăng nhập — BE gửi
 * qua Gmail API), Đến (email kho), Tiêu đề, Nội dung soạn sẵn theo mẫu ngắn và sửa trực tiếp. BE lọc HTML trước khi gửi.
 * `inline` (node ② "Gửi email kho" của bảng trượt yêu cầu — người dùng chốt 09/12/2026): soạn ngay trong node, không mở hộp thoại, không có Huỷ / ×.
 */
export default function SlipEmailDialog({ code, onClose, onSent, loadPreview, sendEmail, inline = false, sendLabel }: {
  code: string;
  onClose?: () => void;
  inline?: boolean;
  /** Chữ nút gửi (vd "Gửi lại email kho" khi đã gửi). */
  sendLabel?: string;
  onSent?: () => void;
  /** Màn Bán hàng: API theo quyền đơn bán (mặc định API màn Kho). */
  loadPreview?: () => Promise<SlipEmailPreview>;
  sendEmail?: (input: { to: string; subject: string; html: string }) => Promise<{ to: string[] }>;
}) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { notify } = useSystemNotification();
  const [from, setFrom] = useState(user?.email || "");
  const [to, setTo] = useState("");
  // Tiêu đề tách 2 phần: "[Vạn Tín Food] Yêu cầu nhập / xuất kho" (in đậm trong hộp soạn) + phần còn lại (số yêu cầu, cont…). Gửi đi là một dòng
  // chữ thường (tiêu đề email không in đậm được ở hộp thư người nhận).
  const [subjectHead, setSubjectHead] = useState("");
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  // Quyền Gmail của tài khoản gửi (kiểm khi mở) + lỗi lần gửi gần nhất: hiện ngay trong hộp để người dùng kiểm tra.
  const [gmailStatus, setGmailStatus] = useState<{ ready: boolean | null; code?: string; message?: string } | null>(null);
  const [sendError, setSendError] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);
  // Hàm API giữ trong ref (trang truyền hàm mới mỗi lần vẽ — không đọc lại bản nháp).
  const api = useRef({ loadPreview, sendEmail });

  useEffect(() => {
    let alive = true;
    (api.current.loadPreview ? api.current.loadPreview() : previewSlipEmail(code))
      .then((data) => {
        if (!alive) return;
        const parts = /^(\[[^\]]*\]\s*Yêu cầu (?:nhập|xuất) kho)\s+(.*)$/.exec(data.subject);
        setSubjectHead(parts ? parts[1] : "");
        setSubject(parts ? parts[2] : data.subject);
        setHtml(data.html);
        setTo(data.to.join(", "));
        if (data.from) setFrom(data.from);
        setGmailStatus(data.gmail || null);
      })
      .catch((loadError) => { if (alive) setError(messageOf(loadError)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [code]);

  // Nội dung soạn sẵn đặt một lần vào ô soạn (sau đó ô tự giữ chữ người dùng sửa).
  useEffect(() => {
    if (html && bodyRef.current && !bodyRef.current.innerHTML) bodyRef.current.innerHTML = html;
  }, [html, loading]);

  useEffect(() => {
    if (inline) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !sending && !document.getElementById("system-confirm-title")) { event.preventDefault(); onClose?.(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inline, onClose, sending]);

  const send = async () => {
    if (!to.trim()) { notify(t("whEmailNeedTo"), "warning"); return; }
    if (!bodyRef.current?.innerText.trim()) { notify(t("whEmailNeedBody"), "warning"); return; }
    setSending(true);
    setSendError("");
    try {
      const input = { to, subject: [subjectHead.trim(), subject.trim()].filter(Boolean).join(" "), html: bodyRef.current.innerHTML };
      const result = api.current.sendEmail ? await api.current.sendEmail(input) : await sendSlipEmail(code, input);
      notify(t("whEmailSent", { to: result.to.join(", ") }), "success");
      onSent?.();
      if (!inline) onClose?.();
    } catch (failure) {
      const code = failure instanceof Error && "code" in failure ? String((failure as { code?: unknown }).code || "") : "";
      setSendError(`${messageOf(failure)}${code ? ` [${code}]` : ""}`);
      notify(messageOf(failure), "error");
    } finally {
      setSending(false);
    }
  };

  const content = (
    <>
        {error ? (
          <p className="m-4 rounded-lg bg-error-50 px-3 py-2 text-sm text-error-700 dark:bg-error-500/10 dark:text-error-300">{error}</p>
        ) : loading ? (
          <p className="py-12 text-center text-sm text-gray-400">{t("whSlipLoading")}</p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col px-4">
            {gmailStatus?.ready === false && (
              <p className="mt-2 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
                <b>{t("whEmailNotReady")}</b> {gmailStatus.message}{gmailStatus.code ? ` [${gmailStatus.code}]` : ""}
              </p>
            )}
            {gmailStatus?.ready === null && gmailStatus.message && (
              <p className="mt-2 rounded-lg bg-warning-50 px-3 py-2 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-300">{gmailStatus.message}</p>
            )}
            <div className={ROW}><span className={LABEL}>{t("whEmailFromLabel")}</span><span className="min-w-0 flex-1 truncate py-2 text-sm text-gray-700 dark:text-gray-200">{from || "—"}</span></div>
            <label className={ROW}><span className={LABEL}>{t("whEmailTo")}</span><input value={to} onChange={(event) => setTo(event.target.value)} disabled={sending} className={FIELD} /></label>
            <label className={ROW}><span className={LABEL}>{t("whEmailSubject")}</span>{subjectHead && (
                // Ô in đậm rộng vừa đúng chữ: chữ ẩn cùng ô lưới đo độ rộng (không dư khoảng trống, gõ không làm nhảy giao diện).
                <span className="inline-grid min-w-0 max-w-[60%] shrink-0">
                  <span aria-hidden="true" className="invisible col-start-1 row-start-1 overflow-hidden whitespace-pre py-2 text-sm font-bold">{subjectHead}</span>
                  <input value={subjectHead} onChange={(event) => setSubjectHead(event.target.value)} disabled={sending} aria-label={t("whEmailSubject")} className="col-start-1 row-start-1 w-full min-w-0 bg-transparent py-2 text-sm font-bold text-gray-900 outline-none disabled:opacity-60 dark:text-white" />
                </span>
              )}<input value={subject} onChange={(event) => setSubject(event.target.value)} disabled={sending} maxLength={250} className={FIELD} /></label>
            {/* Nội dung như soạn thư (nền trắng như hộp thư), sửa trực tiếp. */}
            <div
              ref={bodyRef}
              contentEditable={!sending}
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label={t("whEmailBody")}
              className="min-h-56 flex-1 overflow-auto bg-white py-3 text-sm text-gray-900 outline-none [&_table]:max-w-full"
            />
          </div>
        )}

        {sendError && (
          <p role="alert" className="mx-4 mb-2 break-words rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
            <b>{t("whEmailSendFailed")}</b> {sendError}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800">
          {!inline && <button type="button" onClick={onClose} disabled={sending} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>}
          <button type="button" onClick={() => void send()} disabled={sending || loading || Boolean(error) || gmailStatus?.ready === false} title={gmailStatus?.ready === false ? gmailStatus.message : undefined} className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">
            {sending && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />}
            {sending ? t("whEmailSending") : `✉ ${sendLabel || t("whEmailSend")}`}
          </button>
        </div>
    </>
  );

  // Nhúng trong node: khung viền như hộp soạn thư, không nền mờ / không hộp thoại.
  if (inline) {
    return <section aria-label={t("whEmailTitle")} className="flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">{content}</section>;
  }

  return (
    <div className="fixed inset-0 z-[100000] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-gray-900/50" onClick={() => { if (!sending) onClose?.(); }} />
      <div role="dialog" aria-modal="true" aria-label={t("whEmailTitle")} className="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-gray-900 sm:max-w-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">{t("whEmailTitle")}</h3>
          <button type="button" onClick={onClose} disabled={sending} aria-label={t("close")} className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xl leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">×</button>
        </div>
        {content}
      </div>
    </div>
  );
}
