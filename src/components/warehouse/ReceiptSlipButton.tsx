"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import ReceiptSlipDrawer, { type ReceiptTarget } from "@/components/warehouse/ReceiptSlipDrawer";
import { forgetReceiptSource, getReceiptSource, getRecentReceiptSource, rememberReceiptSource, type ReceiptSource } from "@/services/warehouseApi";

/** Trạng thái nhập kho của nguồn: none = chưa có / đang nhập; pending = có yêu cầu chờ xác nhận; done = mọi dòng đã nhập đủ (đã xác nhận). */
type ReceiveState = "none" | "pending" | "done";

// Nút được dựng lại mỗi lần vào tab Nhập kho / đổi container: nguồn vừa đọc trong 15 giây thì dùng lại (warehouseApi — theo token, xoá sau
// mọi thao tác ghi kho), không gọi API lần nữa.

const stateOf = (source: ReceiptSource): ReceiveState => {
  const pending = source.phieu.some((item) => item.trang_thai === "cho_xac_nhan");
  const done = source.lines.length > 0 && source.lines.every((line) => line.trang_thai_nhap === "da_nhap_du");
  return pending ? "pending" : done ? "done" : "none";
};

/**
 * Nút "Yêu cầu nhập kho" cạnh nút Tem phụ (tab Nhập kho của đơn quốc tế — theo container đang chọn) và ở chi tiết đơn mua trong nước.
 * Bấm → bảng trượt (danh sách yêu cầu + tạo mới). Nút đổi trạng thái theo tiến độ (người dùng chốt 20/11/2026): đã nhập đủ → "✓ Đã nhập kho xong"
 * (xanh lá); có yêu cầu chờ xác nhận → "chờ xác nhận" (vàng). Ẩn khi không có quyền xem Kho.
 * Tốc độ: nguồn đọc để tô màu nút được đưa luôn cho bảng trượt (hiện ngay, bảng tự đọc lại nền); bảng báo lại nguồn mới mỗi lần đọc
 * (`onSourceChange`) nên đóng bảng không phải đọc lại — chỉ đọc lại khi bảng chưa kịp báo.
 */
export default function ReceiptSlipButton({ target }: { target: ReceiptTarget | null }) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const canView = can("warehouse");
  // Giữ nguồn lúc bấm (đối tượng ổn định cho bảng trượt, không tải lại khi trang cha render lại).
  const [open, setOpen] = useState<ReceiptTarget | null>(null);
  const containerId = target && "containerId" in target ? target.containerId : null;
  const contract = target && "contract" in target ? target.contract : null;
  const sourceKey = containerId ? `c:${containerId}` : contract ? `h:${contract}` : "";
  // Kết quả đọc theo nguồn (đổi container thì kết quả cũ không dùng nữa); version tăng = đọc lại.
  const [result, setResult] = useState<{ key: string; state: ReceiveState; source: ReceiptSource | null } | null>(null);
  const [version, setVersion] = useState(0);
  // Bảng trượt đang mở đã báo nguồn mới chưa (chưa thì khi đóng đọc lại).
  const reported = useRef(false);

  useEffect(() => {
    if (!canView || !sourceKey) return;
    let alive = true;
    const recent = getRecentReceiptSource(sourceKey);
    const load = recent
      ? Promise.resolve(recent)
      : getReceiptSource(containerId ? { containerId } : { contract: contract as string }, { share: true })
        .then((source) => { rememberReceiptSource(sourceKey, source); return source; });
    load
      .then((source) => { if (alive) setResult({ key: sourceKey, state: stateOf(source), source }); })
      // Container chưa phân bổ hàng / lỗi mạng: giữ nút bình thường.
      .catch(() => { if (alive) setResult({ key: sourceKey, state: "none", source: null }); });
    return () => { alive = false; };
  }, [canView, sourceKey, containerId, contract, version]);
  const current = result?.key === sourceKey ? result : null;
  const state: ReceiveState = current?.state || "none";

  const openKey = open ? ("containerId" in open ? `c:${open.containerId}` : `h:${open.contract}`) : "";
  const onSourceChange = useCallback((source: ReceiptSource) => {
    reported.current = true;
    rememberReceiptSource(openKey, source);
    // Bảng đã đóng và người dùng đã chuyển sang container khác: không ghi đè kết quả của container mới.
    setResult((previous) => (previous && previous.key !== openKey ? previous : { key: openKey, state: stateOf(source), source }));
  }, [openKey]);
  const onClose = useCallback(() => {
    setOpen(null);
    if (!reported.current) {
      forgetReceiptSource(openKey);
      setVersion((value) => value + 1);
    }
  }, [openKey]);

  if (!canView) return null;
  // Hàng của container đã bán trên biển (BE phần I — người dùng chốt 05/12/2026): không nhập kho. BE đã bỏ dòng đã bán khỏi danh sách; bán hết (không còn
  // dòng) → nút mờ + nhãn "Hàng đã bán trên biển"; bán một phần → vẫn mở bảng nhập phần còn lại.
  const soldAtSea = current?.source?.ban_tren_bien || [];
  if (soldAtSea.length && !(current?.source?.lines?.length)) {
    return (
      <span title={t("whSoldAtSeaHint", { codes: soldAtSea.join(", ") })} className="inline-flex min-h-9 shrink-0 cursor-not-allowed items-center rounded-lg border border-gray-200 bg-gray-50 px-3 text-xs font-semibold text-gray-500 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-400">
        {t("whSoldAtSea", { codes: soldAtSea.join(", ") })}
      </span>
    );
  }
  const tone = state === "done"
    ? "border-success-300 bg-success-50 text-success-700 hover:bg-success-100 dark:border-success-500/40 dark:bg-success-500/10 dark:text-success-300"
    : state === "pending"
      ? "border-warning-300 bg-warning-50 text-warning-700 hover:bg-warning-100 dark:border-warning-500/40 dark:bg-warning-500/10 dark:text-warning-300"
      : "border-brand-200 bg-white text-brand-600 hover:bg-brand-50 dark:border-brand-500/40 dark:bg-transparent dark:text-brand-300 dark:hover:bg-brand-500/10";
  return (
    <>
      <button
        type="button"
        onClick={() => { if (!target) return; reported.current = false; setOpen(target); }}
        disabled={!target}
        title={t(state === "done" ? "whSlipButtonDoneHint" : "whSlipButtonHint")}
        className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold disabled:opacity-60 ${tone}`}
      >
        {state === "done" ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M12 18v-6" /><path d="m9 15 3 3 3-3" />
          </svg>
        )}
        {t(state === "done" ? "whSlipButtonDone" : state === "pending" ? "whSlipButtonPending" : "whSlipButton")}
      </button>
      {/* Nguồn đã đọc đưa luôn cho bảng (hiện ngay); bảng báo lại nguồn mới → nút đổi trạng thái không cần đọc lại khi đóng. */}
      {open && (
        <ReceiptSlipDrawer
          target={open}
          initialSource={current && openKey === current.key ? current.source : null}
          onSourceChange={onSourceChange}
          onClose={onClose}
        />
      )}
    </>
  );
}
