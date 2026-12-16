"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import ReceiptSlipDrawer from "@/components/warehouse/ReceiptSlipDrawer";
import {
  cancelStocktake, closeStocktake, fetchStocktakeCounts, fetchStocktakePrintHtml, getStocktake, saveStocktakeDriveFiles, updateStocktake,
  type StocktakeDetail, type StocktakeLineInput, type StocktakeReason, type StocktakeStatus,
} from "@/services/warehouseApi";
import { formatViNumber, formatViShortDateTime } from "@/utils/warehouseFormat";
import { hasSignedReport, saveSignedSlipPdf, saveSignedStocktakeReport } from "@/utils/warehouseSignedPdf";
import { openHtmlTab } from "@/utils/openHtmlTab";
import { lineParts } from "@/utils/stocktakeLine";

/** Lý do lỗi kèm vào thông báo việc chạy nền (vd chưa cấp quyền Google Drive) — " — <câu lỗi>" hoặc "". */
const reasonOf = (error: unknown) => (error instanceof Error && error.message ? ` — ${error.message}` : "");

interface Props {
  code: string;
  onClose: () => void;
  /** Gọi sau khi lấy số / lưu / chốt / huỷ (danh sách tải lại khi đóng). */
  onChanged?: () => void;
  /**
   * Mở ngay dưới dòng của danh sách (người dùng chốt 08/12/2026: bấm dòng kiểm kê mở ở dưới, không mở modal) — không nền mờ / không khung trượt;
   * nút đóng là "Thu gọn". Mặc định: bảng trượt như cũ.
   */
  inline?: boolean;
  /** Báo còn thay đổi chưa lưu (danh sách hỏi trước khi thu gọn / mở phiếu khác). */
  onDirtyChange?: (dirty: boolean) => void;
}

type LineEdit = { thung?: string; reason?: StocktakeReason | ""; note?: string };

const INPUT = "h-9 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2.5 text-[15px] text-gray-800 outline-none focus:border-brand-400 disabled:cursor-not-allowed disabled:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const num = (value: number | null | undefined) => (value === null || value === undefined ? "—" : formatViNumber(Number(value), 0));
const when = (value: string | null | undefined) => (value ? formatViShortDateTime(value) : "—");

const STATUS_STYLE: Record<StocktakeStatus, string> = {
  dang_kiem: "bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300",
  da_chot: "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-300",
  huy: "bg-gray-100 text-gray-500 dark:bg-white/[0.06] dark:text-gray-400",
};

export function StocktakeStatusBadge({ status }: { status: StocktakeStatus }) {
  const { t } = useLanguage();
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[13px] font-semibold ${STATUS_STYLE[status]}`}>{t(`stStatus_${status}`)}</span>;
}

export function StocktakeKindBadge({ first }: { first: boolean }) {
  const { t } = useLanguage();
  if (!first) return null;
  return <span className="inline-flex shrink-0 items-center rounded-full bg-brand-50 px-2 py-0.5 text-[13px] font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{t("stFirst")}</span>;
}

/**
 * Bảng trượt phiếu kiểm kê — bản gọn (người dùng chốt 03/12/2026: ít nút, dễ dùng). Số đã lấy từ BigQuery ngay khi tạo lệnh; ở đây chỉ còn:
 * sửa số thực tế (khác số kho báo phải ghi chú), lý do cho hàng lệch (phiếu định kỳ), biên bản, Chốt. Mặc định chỉ hiện hàng lệch.
 * Phiếu đầu kỳ: tin hoàn toàn số kiểm kê, không hỏi lý do.
 */
export default function StocktakeDrawer({ code, onClose, onChanged, inline = false, onDirtyChange }: Props) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { confirm } = useSystemConfirm();
  const { notify } = useSystemNotification();
  const canEdit = can("warehouseStocktake", "edit");
  const canOpenSlips = can("warehouse");
  const [detail, setDetail] = useState<StocktakeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [edits, setEdits] = useState<Record<number, LineEdit>>({});
  const [showAll, setShowAll] = useState(false);
  const [openSlip, setOpenSlip] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  const show = useCallback((next: StocktakeDetail) => { setDetail(next); setEdits({}); }, []);

  useEffect(() => {
    let active = true;
    getStocktake(code)
      .then((loaded) => { if (active) show(loaded); })
      .catch((error) => { if (active) setLoadError(error instanceof Error ? error.message : String(error)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [code, show]);

  const editable = Boolean(detail && detail.trang_thai === "dang_kiem" && canEdit);
  const fetched = Boolean(detail?.ngay_lay_so);
  const first = Boolean(detail?.dau_ky);

  const rows = useMemo(() => (detail?.lines || []).map((line) => {
    const edit = edits[line.id_dong] || {};
    const text = edit.thung !== undefined ? edit.thung : String(line.so_thung_thuc_te);
    const actual = text.trim() !== "" && Number.isFinite(Number(text)) ? Math.max(0, Math.round(Number(text))) : line.so_thung_thuc_te;
    return {
      line,
      text,
      actual,
      diff: actual - line.so_thung_ke_toan,
      reason: (edit.reason !== undefined ? edit.reason : line.ly_do_chenh_lech || "") as StocktakeReason | "",
      note: edit.note !== undefined ? edit.note : line.ghi_chu || "",
      edited: line.so_thung_kho_bao !== null && fetched && actual !== line.so_thung_kho_bao,
      // Kho báo theo kg chưa quy đổi được ra thùng → người kiểm nhập số thùng + ghi chú (BE chặn chốt nếu thiếu ghi chú).
      unconverted: fetched && line.so_thung_kho_bao === null,
    };
  }), [detail, edits, fetched]);
  type Row = (typeof rows)[number];
  const diffRows = rows.filter((row) => row.diff !== 0 || !row.line.id_lo);
  const shown = showAll || diffRows.length === 0 ? rows : diffRows;
  const dirty = Object.keys(edits).length > 0;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  // Mở tại chỗ: cuộn tới phần vừa mở (phiếu ở cuối danh sách / vừa tạo lệnh).
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inline) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [inline, code]);
  const shortCartons = rows.reduce((sum, row) => sum + (row.line.id_lo && row.diff < 0 ? -row.diff : 0), 0);
  const extraCartons = rows.reduce((sum, row) => sum + (row.diff > 0 ? row.diff : 0), 0);
  const actualTotal = rows.reduce((sum, row) => sum + row.actual, 0);
  const movesByLot = useMemo(() => {
    const map = new Map<string, StocktakeDetail["giao_dich"]>();
    for (const move of detail?.giao_dich || []) map.set(move.id_lo, [...(map.get(move.id_lo) || []), move]);
    return map;
  }, [detail]);
  const files = detail?.tep_dinh_kem || [];
  // Không bắt buộc file (người dùng chốt 08/12/2026): người xác nhận bấm Chốt là xong — biên bản 05-VT ghi thời gian ký trên hệ thống + thẻ kho đối chiếu.

  const setEdit = (id: number, patch: LineEdit) => setEdits((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setActionError("");
    try {
      await work();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setActionError(message);
      // Khung lỗi nằm đầu vùng cuộn (dễ bị khuất khi đang ở cuối bảng) → báo thêm thông báo nổi.
      notify(message, "error");
    } finally { setBusy(false); }
  };

  const saveEdits = async (): Promise<StocktakeDetail | null> => {
    if (!detail) return null;
    if (!dirty) return detail;
    const payload: StocktakeLineInput[] = [];
    for (const [id, edit] of Object.entries(edits)) {
      const line = detail.lines.find((item) => item.id_dong === Number(id));
      if (!line) continue;
      const input: StocktakeLineInput = { id_dong: line.id_dong };
      if (edit.thung !== undefined) {
        const value = Number(edit.thung);
        if (edit.thung.trim() === "" || !Number.isInteger(value) || value < 0) throw new Error(t("stInvalidCartons", { item: line.vtf_itemcode || line.ten_hang || line.id_dong }));
        if (value !== line.so_thung_thuc_te) input.so_thung_thuc_te = value;
      }
      if (edit.reason !== undefined) input.ly_do_chenh_lech = edit.reason || null;
      if (edit.note !== undefined) input.ghi_chu = edit.note;
      payload.push(input);
    }
    const saved = await updateStocktake(detail.so_kiem_ke, { lines: payload });
    show(saved);
    onChanged?.();
    return saved;
  };

  const close = async () => {
    if (busy) return;
    if (dirty && !(await confirm({ title: t("whSlipLeaveTitle"), message: t("whSlipLeaveMessage"), confirmText: t("whSlipLeaveConfirm"), tone: "danger" }))) return;
    onClose();
  };

  const onFetch = () => run(async () => {
    if (!detail) return;
    if (fetched && !(await confirm({ title: t("stRefetchTitle"), message: t("stRefetchMessage"), confirmText: t("stRefetch") }))) return;
    if (dirty) await saveEdits();
    const next = await fetchStocktakeCounts(detail.so_kiem_ke);
    show(next);
    onChanged?.();
    notify(t("stFetched", { file: next.ten_file_the_kho || "—" }), "success");
  });

  const onSave = () => run(async () => { if (await saveEdits()) notify(t("stSaved"), "success"); });

  const onCloseStocktake = () => run(async () => {
    if (!detail) return;
    const message = first ? t("stCloseFirstMessage", { actual: num(actualTotal) }) : t("stCloseMessage", { short: num(shortCartons), extra: num(extraCartons) });
    if (!(await confirm({ title: t("stCloseTitle"), message, confirmText: t("stCloseAction") }))) return;
    const saved = await saveEdits();
    if (!saved) return;
    const done = await closeStocktake(saved.so_kiem_ke);
    show(done);
    onChanged?.();
    notify(t("stClosed", { code: done.so_kiem_ke }), "success");
    if (done.yeu_cau_thieu_bien_ban?.length) notify(t("stDriveMissing", { codes: done.yeu_cau_thieu_bien_ban.join(", ") }), "warning");
    // Chạy nền (người dùng chốt 10/12/2026): (1) biên bản kiểm kê 05-VT có chữ ký → PDF lưu vào phiếu + chép sang YCN / YCX điều chỉnh làm file xác nhận;
    // (2) SAU ĐÓ phiếu có chữ ký của YCN / YCX (03/12/2026) — phụ lục liệt kê được biên bản vừa chép, ghi rõ mốc / giờ chốt kiểm kê.
    const stocktakeCode = done.so_kiem_ke;
    void (async () => {
      try {
        await saveSignedStocktakeReport(stocktakeCode, t);
        notify(t("stSignedReportSaved", { code: stocktakeCode }), "success");
        show(await getStocktake(stocktakeCode));
      } catch (error) {
        notify(`${t("stSignedReportFailed", { code: stocktakeCode })}${reasonOf(error)}`, "warning");
      }
      for (const slipCode of [done.so_yeu_cau_nhap, done.so_yeu_cau_xuat].filter((value): value is string => Boolean(value))) {
        await saveSignedSlipPdf(slipCode, t)
          .then(() => notify(t("whSignedSaved", { code: slipCode }), "success"))
          .catch((error) => notify(`${t("whSignedFailed", { code: slipCode })}${reasonOf(error)}`, "warning"));
      }
    })();
  });

  // Phiếu đã chốt chưa có biên bản ký (chốt trước khi có chức năng này / lần tạo nền lỗi): tạo lại bằng tay.
  const onCreateSignedReport = () => run(async () => {
    if (!detail) return;
    await saveSignedStocktakeReport(detail.so_kiem_ke, t);
    show(await getStocktake(detail.so_kiem_ke));
    onChanged?.();
    notify(t("stSignedReportSaved", { code: detail.so_kiem_ke }), "success");
  });

  const onSaveDrive = () => run(async () => {
    if (!detail) return;
    const next = await saveStocktakeDriveFiles(detail.so_kiem_ke);
    show(next);
    notify(t(next.yeu_cau_thieu_bien_ban?.length ? "stDriveMissing" : "stDriveSaved", { codes: next.yeu_cau_thieu_bien_ban.join(", ") }), next.yeu_cau_thieu_bien_ban?.length ? "warning" : "success");
  });

  const onCancel = () => run(async () => {
    if (!detail) return;
    if (!(await confirm({ title: t("stCancelTitle"), message: t("stCancelMessage", { code: detail.so_kiem_ke }), confirmText: t("stCancelAction"), tone: "danger" }))) return;
    show(await cancelStocktake(detail.so_kiem_ke, ""));
    onChanged?.();
    notify(t("stCancelled", { code: detail.so_kiem_ke }), "success");
  });

  // Biên bản 05-VT điền từ phiếu (tab mới, In / Tải PDF) — in, ký rồi tải lên làm biên bản.
  const openReport = async () => {
    if (!detail || printing) return;
    setPrinting(true);
    try {
      if ((await openHtmlTab(() => fetchStocktakePrintHtml(detail.so_kiem_ke), t("whFormLoading"))) === "blocked") notify(t("prPrintBlocked"), "error");
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setPrinting(false);
    }
  };

  const slipLink = (slipCode: string) => (canOpenSlips
    ? <button key={slipCode} type="button" onClick={() => setOpenSlip(slipCode)} className="break-all text-left font-semibold text-brand-600 hover:underline dark:text-brand-300">{slipCode}</button>
    : <span key={slipCode} className="break-all font-semibold">{slipCode}</span>);

  // ---------- Ô của một dòng ----------
  /** Giao dịch của lô lệch (tra nguyên nhân) — thu gọn trong <details>. */
  const movesBlock = (row: Row) => {
    const moves = row.line.id_lo && row.diff !== 0 ? movesByLot.get(row.line.id_lo) || [] : [];
    if (!moves.length) return null;
    return (
          <details className="mt-1 text-[12px] text-gray-500">
            <summary className="cursor-pointer select-none">{t("stMovesCount", { count: moves.length })}</summary>
            <ul className="mt-0.5 space-y-0.5">
              {moves.map((move, index) => (
                <li key={`${move.so_phieu}-${index}`} className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="tabular-nums text-gray-400">{when(move.ngay_xac_nhan)}</span>
                  {slipLink(move.so_phieu)}
                  <span className={move.loai === "xuat" ? "text-error-600" : "text-success-700"}>{move.loai === "xuat" ? "−" : "+"}{num(move.so_thung)}</span>
                </li>
              ))}
            </ul>
          </details>
    );
  };
  const productCell = (row: Row) => {
    const { line } = row;
    return (
      <div className="min-w-0">
        <p className="break-words font-semibold text-gray-900 dark:text-white">{line.ten_hang || line.vtf_itemcode || t("stNoCode")}</p>
        {/* Mô tả dòng dùng chung với cách xem theo sản phẩm (utils/stocktakeLine): mã · quy cách · HĐ · cont, rê chuột thấy SKU. */}
        <p className="break-all text-[13px] text-gray-500" title={line.sku || ""}>{lineParts(line, t("whSlipContract")).join(" · ")}</p>
        {movesBlock(row)}
      </div>
    );
  };

  // Giao diện gọn (người dùng chốt 08/12/2026: không dòng ghi chú) — số kho báo / chưa quy đổi được ra thùng chỉ hiện khi rê chuột (title) + viền vàng.
  // Phiếu kiểm kê chỉ xem (người dùng chốt 08/12/2026: không sửa gì, chỉ nhập ghi chú): thực tế = số kho báo trên BigQuery. Số kho báo / chưa quy đổi
  // được ra thùng chỉ hiện khi rê chuột (title), ô chưa quy đổi tô vàng.
  const actualCell = (row: Row) => {
    const hint = row.unconverted ? `${t("stNotConverted")}: ${row.line.dong_bigquery.map((item) => `${item.so_luong_ton} ${item.don_vi || ""}`).join(", ")}` : undefined;
    return <span title={hint} className={`font-semibold tabular-nums ${row.unconverted ? "rounded bg-warning-50 px-1 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300" : "text-gray-900 dark:text-white"}`}>{fetched ? num(row.actual) : "—"}</span>;
  };

  const diffValue = (diff: number) => (
    <span className={`font-semibold tabular-nums ${diff < 0 ? "text-error-600 dark:text-error-400" : diff > 0 ? "text-warning-700 dark:text-warning-400" : "text-success-700 dark:text-success-400"}`}>
      {!fetched ? "—" : diff === 0 ? t("stMatch") : diff > 0 ? `+${num(diff)}` : num(diff)}
    </span>
  );
  const diffCell = (row: Row) => diffValue(row.diff);

  /** Ô ghi chú — thứ duy nhất nhập được trên phiếu (có lỗi / sai lệch thì ghi vào đây). Lý do cũ (phiếu trước 08/12/2026) vẫn hiện khi chỉ xem. */
  const noteCell = (row: Row) => {
    if (!editable) {
      const text = [row.reason && t(`stReason_${row.reason}`), row.note].filter(Boolean).join(" — ");
      return <span className="break-words text-[13px] text-gray-700 dark:text-gray-300">{text || "—"}</span>;
    }
    return <input type="text" maxLength={1000} value={row.note} disabled={busy} aria-label={t("stColNote")} placeholder={t("stColNote")} onChange={(event) => setEdit(row.line.id_dong, { note: event.target.value })} className={INPUT} />;
  };

  // Giao diện gọn (người dùng chốt 08/12/2026): bỏ các dòng ghi chú / cảnh báo giải thích; chỉ giữ việc cần làm — biên bản chưa chép sang YCN / YCX điều chỉnh.
  const driveMissing = detail?.trang_thai === "da_chot" && (detail.yeu_cau_thieu_bien_ban?.length || 0) > 0;
  // Ô số liệu tóm tắt: tổng dòng · lệch · thiếu · thừa (thùng).
  const stats: Array<{ label: string; value: string; tone?: string }> = [
    { label: t("stStatLines"), value: num(rows.length) },
    { label: t("stStatDiff"), value: num(diffRows.length), tone: diffRows.length ? "text-warning-700 dark:text-warning-400" : undefined },
    { label: t("stStatShort"), value: num(shortCartons), tone: shortCartons ? "text-error-600 dark:text-error-400" : undefined },
    { label: t("stStatExtra"), value: num(extraCartons), tone: extraCartons ? "text-warning-700 dark:text-warning-400" : undefined },
  ];

  return (
    <div ref={panelRef} className={inline ? "border-y-2 border-brand-200 bg-gray-50/70 dark:border-brand-500/30 dark:bg-white/[0.02]" : "fixed inset-0 z-99999 flex justify-end"}>
      {!inline && <div className="absolute inset-0 bg-gray-900/40" onClick={() => void close()} />}
      <div
        role={inline ? "region" : "dialog"}
        aria-modal={inline ? undefined : true}
        aria-label={code}
        className={inline ? "flex min-w-0 flex-col" : "relative flex h-full w-full flex-col bg-white shadow-xl dark:bg-gray-900 sm:max-w-3xl lg:max-w-5xl"}
      >
        <div className={`flex items-start justify-between gap-3 border-b border-gray-100 dark:border-gray-800 ${inline ? "px-3 py-2 sm:px-4" : "px-4 py-3 sm:px-5"}`}>
          <div className="min-w-0">
            {/* Mở tại chỗ: mã / trạng thái đã có ở dòng phía trên, chỉ giữ dòng thông tin. */}
            {!inline && (
              <h3 className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-all text-base font-semibold text-gray-900 dark:text-white">{code}</span>
                {detail && <StocktakeStatusBadge status={detail.trang_thai} />}
                {detail && <StocktakeKindBadge first={first} />}
              </h3>
            )}
            {detail && (
              <p className={`text-[13px] text-gray-500 ${inline ? "" : "mt-0.5"}`}>
                {[detail.ten_kho || detail.id_kho, `${t("stMark")} ${when(detail.moc_kiem_ke)}`, fetched ? `${t("stFileShort")} ${when(detail.thoi_diem_file)}` : t("stNotFetched")].join(" · ")}
                {editable && <> · <button type="button" onClick={() => void onFetch()} disabled={busy} className="font-semibold text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-300">{t(fetched ? "stRefetch" : "stFetch")}</button></>}
              </p>
            )}
          </div>
          {inline ? (
            <button type="button" onClick={() => void close()} disabled={busy} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-gray-500 hover:text-gray-800 disabled:opacity-50 dark:hover:text-gray-200">
              {t("stCollapse")} <span aria-hidden="true">▴</span>
            </button>
          ) : (
            <button type="button" onClick={() => void close()} disabled={busy} aria-label={t("close")} className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xl leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">×</button>
          )}
        </div>

        <div className={inline ? "space-y-3 px-3 py-3 sm:px-4" : "min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 sm:px-5"}>
          {loading ? (
            <p className="py-10 text-center text-[15px] text-gray-400">{t("whSlipLoading")}</p>
          ) : loadError || !detail ? (
            <p className="rounded-lg bg-error-50 px-3 py-2 text-[15px] text-error-700 dark:bg-error-500/10 dark:text-error-300">{loadError}</p>
          ) : (
            <>
              {detail.trang_thai === "da_chot" && (
                <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg bg-success-50 px-3 py-2 text-[13px] text-success-700 dark:bg-success-500/10 dark:text-success-300">
                  <span>{t("stClosedNote", { user: detail.nguoi_chot || "—", time: when(detail.ngay_chot) })}</span>
                  {detail.so_yeu_cau_nhap || detail.so_yeu_cau_xuat
                    ? [detail.so_yeu_cau_nhap, detail.so_yeu_cau_xuat].filter((value): value is string => Boolean(value)).map(slipLink)
                    : <span>{t("stNoAdjust")}</span>}
                </p>
              )}
              {detail.trang_thai === "huy" && (
                <p className="rounded-lg bg-gray-100 px-3 py-2 text-[13px] text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">
                  {t("stCancelledNote", { user: detail.nguoi_huy || "—", time: when(detail.ngay_huy) })}{detail.ly_do_huy ? ` — ${detail.ly_do_huy}` : ""}
                </p>
              )}
              {driveMissing && canEdit && (
                <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-warning-800 dark:text-warning-200">
                  <span>{t("stDriveMissingShort", { codes: detail.yeu_cau_thieu_bien_ban.join(", ") })}</span>
                  <button type="button" onClick={() => void onSaveDrive()} disabled={busy} className="font-semibold text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-300">{t("stDriveSave")}</button>
                </p>
              )}
              {actionError && <p role="alert" className="whitespace-pre-line rounded-lg bg-error-50 px-3 py-2 text-[13px] text-error-700 dark:bg-error-500/10 dark:text-error-300">{actionError}</p>}

              {fetched && (
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <dl className="grid grid-cols-4 gap-2 sm:flex sm:gap-5">
                    {stats.map((item) => (
                      <div key={item.label} className="min-w-0">
                        <dt className="truncate text-[12px] text-gray-500">{item.label}</dt>
                        <dd className={`text-lg font-semibold tabular-nums ${item.tone || "text-gray-900 dark:text-white"}`}>{item.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {diffRows.length > 0 && diffRows.length < rows.length && (
                    <button type="button" onClick={() => setShowAll((value) => !value)} className="text-[13px] font-semibold text-brand-600 hover:underline dark:text-brand-300">{t(showAll ? "stShowDiffOnly" : "stShowAll")}</button>
                  )}
                </div>
              )}

              {rows.length === 0 ? (
                <p className="rounded-lg border border-dashed border-gray-200 px-4 py-8 text-center text-[15px] text-gray-500 dark:border-gray-700">{t("stNoLines")}</p>
              ) : (
                <>
                  <div className="space-y-2 md:hidden">
                    {shown.map((row) => (
                      <div key={row.line.id_dong} className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                        {productCell(row)}
                        <div className="mt-2 grid grid-cols-3 items-start gap-2 text-[13px]">
                          <div><p className="text-gray-500">{t("stColBook")}</p><p className="font-semibold tabular-nums">{num(row.line.so_thung_ke_toan)}</p></div>
                          <div><p className="text-gray-500">{t("stColActual")}</p>{actualCell(row)}</div>
                          <div><p className="text-gray-500">{t("stColDiff")}</p>{diffCell(row)}</div>
                        </div>
                        <div className="mt-2">{noteCell(row)}</div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700 md:block">
                    <table className="w-full min-w-[760px] text-[15px]">
                      <thead className="bg-gray-50 text-[13px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">{t("stColProduct")}</th>
                          <th className="w-24 px-2 py-2 text-right font-medium">{t("stColBook")}</th>
                          <th className="w-32 px-2 py-2 text-left font-medium">{t("stColActual")}</th>
                          <th className="w-24 px-2 py-2 text-right font-medium">{t("stColDiff")}</th>
                          <th className="w-64 px-2 py-2 text-left font-medium">{t("stColNote")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {shown.map((row) => (
                          <tr key={row.line.id_dong}>
                            <td className="px-3 py-2 align-top">{productCell(row)}</td>
                            <td className="px-2 py-2 text-right align-top font-semibold tabular-nums">{num(row.line.so_thung_ke_toan)}</td>
                            <td className="px-2 py-2 align-top">{actualCell(row)}</td>
                            <td className="px-2 py-2 text-right align-top">{diffCell(row)}</td>
                            <td className="px-2 py-2 align-top">{noteCell(row)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {detail.trang_thai !== "huy" && (
                <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-[13px] border-gray-200 dark:border-gray-700`}>
                  <span className="font-semibold text-gray-700 dark:text-gray-200">{t("stFiles")}:</span>
                  {files.map((file) => (
                    <span key={file.fileId} className="inline-flex min-w-0 items-center gap-1">
                      <a href={file.fileUrl} target="_blank" rel="noreferrer" className="max-w-[16rem] truncate text-brand-600 hover:underline dark:text-brand-300">{file.fileName}</a>
                    </span>
                  ))}
                  {/* Biên bản 05-VT điền sẵn từ phiếu (bieu-mau/bien-ban-kiem-ke.html) — người dùng chốt 08/12/2026: chỉ cần biên bản, không tải file; file cũ (nếu có) chỉ xem.
                      Chốt xong hệ thống tự lưu bản có chữ ký (<mã>_bien-ban-ky.pdf, 10/12/2026); thiếu thì có nút tạo. */}
                  <button type="button" onClick={() => void openReport()} disabled={printing} className="font-semibold text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-300">{t("stPrintReport")}</button>
                  {detail.trang_thai === "da_chot" && canEdit && !hasSignedReport(files, detail.so_kiem_ke) && (
                    <button type="button" onClick={() => void onCreateSignedReport()} disabled={busy} className="font-semibold text-warning-700 hover:underline disabled:opacity-50 dark:text-warning-300">{t("stSignedReportCreate")}</button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {editable && (
          <div className={`flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 dark:border-gray-800 ${inline ? "px-3 py-2.5 sm:px-4" : "px-4 py-3 sm:px-5"}`}>
            <button type="button" onClick={() => void onCancel()} disabled={busy} className="text-[13px] font-semibold text-error-600 hover:underline disabled:opacity-50">{t("stCancelAction")}</button>
            <div className="flex flex-wrap gap-2">
              {dirty && <button type="button" onClick={() => void onSave()} disabled={busy} className="rounded-lg border border-gray-200 px-4 py-2 text-[15px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200">{busy ? t("saving") : t("stSaveShort")}</button>}
              <button type="button" onClick={() => void onCloseStocktake()} disabled={busy || !fetched} title={!fetched ? t("stNotFetched") : undefined} className="rounded-lg bg-brand-500 px-5 py-2 text-[15px] font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50">{t("stCloseAction")}</button>
            </div>
          </div>
        )}
      </div>
      {openSlip && <ReceiptSlipDrawer slipCode={openSlip} onClose={() => setOpenSlip(null)} />}
    </div>
  );
}
