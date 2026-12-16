"use client";

import { useState, type ReactNode } from "react";
import SalesIssueTable, { initialCartons, issueQuantities } from "@/components/sales/SalesIssueTable";
import SalesKindUploadButton from "@/components/sales/SalesKindUploadButton";
import VehicleFields, { useTripSuggestions } from "@/components/warehouse/VehicleFields";
import { useLanguage } from "@/context/LanguageContext";
import type { SalesLine, SalesOrderDetail, SalesPipelineNode } from "@/services/salesApi";
import type { ContractUpload } from "@/types/contract";
import { formatNumber } from "@/utils/domesticPurchase";
import { emailedIssueCodes, lotKey, type SalesLineDraft } from "@/utils/salesOrder";
import { emptyTrip, tripPayload, type TripValue } from "@/utils/vehicleTrip";
import { usePreviewClick } from "@/components/common/FilePreviewProvider";

const BUTTON = "min-h-9 rounded-lg border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/30 dark:text-brand-300";
const PRIMARY = "min-h-9 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50";
const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN") : "");

/** Giữ xe lúc tạo YCX (BE phieu_kho.thong_tin_xe): biển số bắt buộc, nhà xe / tài xế / SĐT / ghi chú tuỳ chọn — kho sửa tiếp được trên YCX. */
export type IssueTransport = ReturnType<typeof tripPayload>;

/** File của đơn theo loại (chung_tu[].loai) — chỉ xem, xoá ở mục Chứng từ. */
function StageFiles({ detail, kind }: { detail: SalesOrderDetail; kind: string }) {
  const { t } = useLanguage();
  const previewClick = usePreviewClick();
  const files = detail.chung_tu.filter((file) => file.loai === kind);
  if (!files.length) return <p className="text-xs text-gray-400">{t("slStageNoFiles")}</p>;
  return (
    <ul className="space-y-1">
      {files.map((file) => (
        <li key={file.fileId} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
          <a href={file.fileUrl} onClick={previewClick(files, files.indexOf(file))} target="_blank" rel="noreferrer" title={file.fileName} className="min-w-0 truncate font-medium text-brand-600 hover:underline dark:text-brand-300">{file.fileName}</a>
          <span className="text-xs text-gray-400">{[file.uploadedBy, when(file.uploadedAt)].filter(Boolean).join(" · ")}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Khung thao tác của giai đoạn đang chọn trên thanh node (người dùng chốt 05/12/2026: bấm node để xem và thao tác giai đoạn đó). Mỗi giai đoạn: trạng thái, gợi ý,
 * file của giai đoạn, nút thao tác (upload đúng loại file — không phải chọn loại ở mục Chứng từ), "Gửi email khách" ở các giai đoạn gửi khách.
 * - hop_dong: khung Hợp đồng / đơn đặt hàng (ContractPanel do trang truyền vào).
 * - ycx (người dùng chốt 07/12/2026 — YCX + giữ xe): ô đơn vị vận chuyển + biển số rồi Tạo YCX (tạo xong trang tự mở hộp email gửi kho), mỗi YCX có "Gửi email
 *   kho" + nhãn đã gửi / chưa gửi, YCX đã huỷ (kể cả kho huỷ ở màn Kho) vẫn hiện mờ, bấm mã mở YCX (quyền Kho), Huỷ YCX chờ, Upload tiền hàng (UNC).
 * - giao_hang: xuất biên bản giao nhận (khi kho đã xuất xong) → upload biên bản khách ký → Xác nhận giao hàng thành công (bắt buộc có biên bản — gộp bước biên bản).
 * Người dùng chốt 09/12/2026: mỗi node ghi người phụ trách (slNodeOwner_*); node 0 / 1 có "Sửa giỏ hàng" (cùng một nguồn dữ liệu với node 0 / 2 — sửa ở đâu cũng là
 * sửa đơn); node 2 (YCX / UNC / giữ xe) chọn xe công ty / xe người mua (giao_hang) + kg cân theo loại hàng ở từng kho (WeightEditor — tiền = kg cân × đơn giá);
 * bỏ node hoá đơn nháp — nút "Gửi kế toán" ở đầu mục Quy trình của trang (15/12/2026), node VAT chỉ ghi lần gửi gần nhất.
 */
export default function SalesStagePanel({
  stage, detail, editable, busy, upload, onChanged, contractPanel, cartPanel, footer, onGoStage,
  onCreateIssues, onCancelIssues, onEmailIssue, onConfirmDelivered, onOpenDeliveryNote, onOpenIssue, onChangeDelivery, onSaveWeights,
  draftLines, onDraftLines, linesLocked = false,
}: {
  /**
   * Bản nháp dòng hàng của trang (chung với node 0 — người dùng chốt 15/12/2026: hai node nhập liệu như nhau). Có + đơn chưa khoá → số thùng / đơn giá ở bảng
   * hàng xuất đọc / ghi bản nháp (lưu bằng thanh lưu / Ctrl+S). Đơn đã ký / có YCX (linesLocked): giá chỉ xem, số thùng kho chưa có YCX đi theo nút Tạo YCX.
   */
  draftLines?: SalesLineDraft[];
  onDraftLines?: (lines: SalesLineDraft[]) => void;
  linesLocked?: boolean;
  stage: SalesPipelineNode;
  detail: SalesOrderDetail;
  editable: boolean;
  busy: boolean;
  upload: ContractUpload;
  onChanged: () => Promise<void> | void;
  contractPanel: ReactNode;
  /** Node 0: form giỏ hàng sửa thẳng (trang giữ bản nháp + thanh lưu / Ctrl+S như phần XNK). Gửi kế toán: đầu mục Quy trình của trang. */
  cartPanel: ReactNode;
  /** Nút "Tiếp: …" của trang — cùng hàng với nút thao tác nằm NGOÀI khung (Tạo YCX / Huỷ YCX chờ / Xác nhận giao hàng — người dùng chốt 11/12/2026). */
  footer?: ReactNode;
  /** Chuyển sang node khác (link "Đổi sang xe công ty ở node 2 ›" của node giao hàng khi xe người mua). */
  onGoStage?: (key: SalesPipelineNode["key"]) => void;
  /** Tạo YCX: chuyến xe + số thùng xuất từng dòng (giỏ hàng không có số lượng — BE DEPLOY.md 8.84). */
  onCreateIssues: (transport: IssueTransport, quantities: Array<{ id_dong: number; so_thung: number }>) => void;
  onCancelIssues: () => void;
  onEmailIssue: (slipCode: string) => void;
  /** Có = được bấm xác nhận giao (công ty giao + đã xuất kho, hoặc hàng trên biển). */
  onConfirmDelivered?: () => void;
  /** "Tạo BBGN": mở trang soạn biên bản giao nhận (như soạn hợp đồng — người dùng chốt 15/12/2026). */
  onOpenDeliveryNote: () => void;
  /** Có (người có quyền Kho xem) = bấm mã YCX mở bảng YCX. */
  onOpenIssue?: (slipCode: string) => void;
  /** Đổi cách giao: xe công ty (cong_ty) / xe người mua (khach_lay). */
  onChangeDelivery: (value: SalesOrderDetail["giao_hang"]) => void;
  onSaveWeights: (groups: Array<{ ids: number[]; so_kg_can: number | null }>) => void;
}) {
  const { t } = useLanguage();
  const previewClick = usePreviewClick();
  const tripSuggestions = useTripSuggestions();
  const [transport, setTransport] = useState<TripValue>(emptyTrip);
  // Số thùng của bảng hàng xuất (giữ ở đây vì nút Tạo YCX nằm ngoài khung). Dòng đơn / YCX đổi (sau khi tạo / huỷ YCX, sửa giỏ) → về số đã lưu — so chữ ký, không
  // dùng effect. Chữ ký số thùng KHÔNG gồm kg cân: kg tự lưu khi rời ô rồi tải lại đơn, số thùng đang nhập dở cho kho chưa có YCX phải giữ nguyên.
  const activeKhos = detail.yeu_cau_xuat.filter((issue) => issue.trang_thai !== "huy").map((issue) => issue.id_kho).join(",");
  const cartonSignature = detail.lines.map((line) => `${line.id_dong}:${line.so_thung}`).join(",") + "|" + activeKhos;
  // Bảng dựng lại (đọc lại kg cân đã lưu) khi dòng / kg / YCX đổi.
  const lineSignature = detail.lines.map((line) => `${line.id_dong}:${line.so_thung}:${line.so_kg_can ?? ""}`).join(",") + "|" + activeKhos;
  const [cartonDraft, setCartonDraft] = useState<{ sig: string; values: Record<number, string> } | null>(null);
  const localCartons = cartonDraft?.sig === cartonSignature ? cartonDraft.values : initialCartons(detail.lines);
  // Nối bảng hàng xuất với bản nháp của trang (khoá dòng = key của dòng nháp: kho|lô, hoặc bien|dòng container).
  const draftKey = (line: SalesLine) => (line.id_chi_tiet_container ? `bien|${line.id_chi_tiet_container}` : lotKey({ id_kho: line.id_kho || "", id_lo: line.id_lo || "" }));
  const draftByKey = new Map((draftLines || []).map((line) => [line.key, line]));
  const useDraft = Boolean(draftLines && onDraftLines) && !linesLocked;
  const savedLines = detail.lines.filter((line): line is SalesLine & { id_dong: number } => line.id_dong !== undefined && line.id_dong !== null);
  const patchDraft = (id: number, patch: Partial<SalesLineDraft>) => {
    const line = savedLines.find((item) => item.id_dong === id);
    if (!line || !draftLines || !onDraftLines) return;
    const key = draftKey(line);
    onDraftLines(draftLines.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };
  const cartons = useDraft
    ? Object.fromEntries(savedLines.map((line) => [line.id_dong, draftByKey.get(draftKey(line))?.so_thung ?? (line.so_thung > 0 ? String(line.so_thung) : "")]))
    : localCartons;
  const setCarton = (id: number, value: string) => (useDraft
    ? patchDraft(id, { so_thung: value })
    : setCartonDraft({ sig: cartonSignature, values: { ...localCartons, [id]: value } }));
  const prices = Object.fromEntries(savedLines.map((line) => [line.id_dong,
    draftByKey.get(draftKey(line))?.don_gia ?? (line.don_gia === null || line.don_gia === undefined ? "" : String(line.don_gia))]));
  const progress = detail.tien_trinh || {};
  const atSea = detail.hinh_thuc_ban === "tren_bien";
  const active = detail.yeu_cau_xuat.filter((issue) => issue.trang_thai !== "huy");
  const emailed = emailedIssueCodes(detail.tien_trinh);
  const needIssues = detail.trang_thai === "chua_ycx" || detail.trang_thai === "thieu_yeu_cau_xuat";
  const pendingIssues = active.some((issue) => issue.trang_thai === "cho_xac_nhan");
  const issuedKhos = new Set(active.map((issue) => issue.id_kho));
  const exported = atSea || detail.quy_trinh.find((node) => node.key === "xuat_kho")?.done;
  const hasNote = detail.chung_tu.some((file) => file.loai === "bien_ban_giao_nhan");
  const upButton = (kind: string, label: string) => (editable ? <SalesKindUploadButton orderCode={detail.ma_hop_dong} kind={kind} label={label} upload={upload} onChanged={onChanged} disabled={busy} /> : null);

  const issueTone = (status: string) => (status === "da_xac_nhan"
    ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400"
    : status === "huy" ? "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400" : "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300");
  const issueCode = (code: string) => (onOpenIssue
    ? <button type="button" onClick={() => onOpenIssue(code)} className="min-h-8 break-all text-left font-medium text-brand-600 hover:underline dark:text-brand-300">{code}</button>
    : <span className="break-all font-medium text-gray-800 dark:text-gray-200">{code}</span>);
  const emailChip = (code: string, status: string) => (emailed.has(code)
    ? <span className="rounded-full bg-success-50 px-2 py-0.5 text-[11px] font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-400">✉ {t("slIssueEmailed")}</span>
    : status === "cho_xac_nhan" ? <span className="rounded-full bg-warning-50 px-2 py-0.5 text-[11px] font-semibold text-warning-700 dark:bg-warning-500/10 dark:text-warning-300">{t("slIssueNotEmailed")}</span> : null);
  /** Node 2 sau khi tạo YCX (bản vẽ B1): mỗi YCX một hàng viền; chưa gửi kho → nút chính "✉ Gửi email kho", đã gửi → nút thường "Gửi lại email kho". */
  const issueRows = (
    <div className="space-y-2">
      <p className="text-sm font-bold text-gray-900 dark:text-white">{t("slIssuesCreatedTitle", { count: detail.yeu_cau_xuat.length })}</p>
      {detail.yeu_cau_xuat.map((issue) => (
        <div key={issue.so_phieu} className={`flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700 ${issue.trang_thai === "huy" ? "opacity-60" : ""}`}>
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
            {issueCode(issue.so_phieu)}
            <span className="text-xs text-gray-500">{[issue.ten_kho || issue.id_kho, issue.bien_so_xe].filter(Boolean).join(" · ")}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${issueTone(issue.trang_thai)}`}>{t(`slIssue_${issue.trang_thai}`)}</span>
            {issue.trang_thai !== "huy" && emailChip(issue.so_phieu, issue.trang_thai)}
          </div>
          {editable && issue.trang_thai === "cho_xac_nhan" && (
            <button type="button" onClick={() => onEmailIssue(issue.so_phieu)} disabled={busy} className={emailed.has(issue.so_phieu) ? BUTTON : PRIMARY}>
              {emailed.has(issue.so_phieu) ? t("slIssueEmailResend") : `✉ ${t("slIssueEmailButton")}`}
            </button>
          )}
        </div>
      ))}
    </div>
  );
  /** Node 3 (bản vẽ S6): bảng chứng từ kho — Mã YCX · Kho · Xe · Email kho · File xác nhận · Trạng thái + dòng "Đã xuất x/y". Chỉ xem (kho làm). */
  const docsTable = (() => {
    const counted = detail.yeu_cau_xuat.filter((issue) => issue.trang_thai !== "huy");
    const exportedCount = counted.filter((issue) => issue.trang_thai === "da_xac_nhan").length;
    const fileCount = detail.yeu_cau_xuat.reduce((sum, issue) => sum + (issue.tep?.length || 0), 0);
    const filesCell = (issue: (typeof detail.yeu_cau_xuat)[number]) => {
      const files = issue.tep || [];
      if (!files.length) return <span className="rounded-full bg-warning-50 px-2 py-0.5 text-[11px] font-semibold text-warning-700 dark:bg-warning-500/10 dark:text-warning-300">{t("slDocsNoFiles")}</span>;
      const last = files[files.length - 1];
      return (
        <a href={last.fileUrl || undefined} onClick={previewClick(files, files.length - 1)} target="_blank" rel="noreferrer" title={files.map((file) => file.fileName).filter(Boolean).join("\n")}
          className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("slDocsFiles", { count: files.length, time: when(last.uploadedAt) })}</a>
      );
    };
    if (!detail.yeu_cau_xuat.length) return <p className="text-xs text-gray-400">{t("slNoIssues")}</p>;
    const GRID = "@3xl:grid-cols-[minmax(0,1fr)_9rem_7rem_7rem_10rem_8rem]";
    const CELL = "@3xl:border-r @3xl:border-gray-200 @3xl:px-3 @3xl:py-2 @3xl:dark:border-gray-800";
    return (
      <div className="@container">
        <div className="rounded-[10px] border border-gray-300 dark:border-gray-700">
          <div className={`hidden rounded-t-[10px] border-b border-gray-300 bg-gray-100 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300 @3xl:grid ${GRID}`}>
            {["slDocsColCode", "slDocsColWarehouse", "slDocsColPlate", "slDocsColEmail", "slDocsColFiles", "slDocsColStatus"].map((key, index) => (
              <span key={key} className={`px-3 py-2.5 ${index < 5 ? "border-r border-gray-200 dark:border-gray-800" : ""}`}>{t(key)}</span>
            ))}
          </div>
          {detail.yeu_cau_xuat.map((issue, index) => (
            <div key={issue.so_phieu} className={`grid grid-cols-2 gap-2 p-3 text-sm @3xl:gap-0 @3xl:p-0 ${GRID} ${index ? "border-t border-gray-200 dark:border-gray-800" : ""} ${issue.trang_thai === "huy" ? "opacity-60" : ""}`}>
              <span className={`${CELL} col-span-2 flex min-w-0 items-center @3xl:col-span-1`}>{issueCode(issue.so_phieu)}</span>
              <span className={`${CELL} flex items-center text-gray-700 dark:text-gray-300`}>{issue.ten_kho || issue.id_kho}</span>
              <span className={`${CELL} flex items-center text-gray-700 dark:text-gray-300`}>{issue.bien_so_xe || "—"}</span>
              <span className={`${CELL} flex items-center`}>{issue.trang_thai !== "huy" ? emailChip(issue.so_phieu, issue.trang_thai) || "—" : "—"}</span>
              <span className={`${CELL} flex items-center`}>{filesCell(issue)}</span>
              <span className="col-span-2 flex items-center @3xl:col-span-1 @3xl:px-3 @3xl:py-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${issueTone(issue.trang_thai)}`}>{t(`slIssue_${issue.trang_thai}`)}</span></span>
            </div>
          ))}
          <div className={`grid grid-cols-2 gap-2 rounded-b-[10px] border-t border-gray-300 bg-gray-50 p-3 text-sm font-semibold text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white @3xl:gap-0 @3xl:p-0 ${GRID}`}>
            <span className="@3xl:col-span-4 @3xl:px-3 @3xl:py-2.5">{t("slDocsIssued", { done: exportedCount, total: counted.length })}</span>
            <span className="text-right @3xl:col-span-2 @3xl:px-3 @3xl:py-2.5 @3xl:text-left">{t("slDocsFileTotal", { count: fileCount })}</span>
          </div>
        </div>
      </div>
    );
  })();

  let body: ReactNode = null;
  let actions: ReactNode = null;
  /** Nút thao tác nằm ngoài khung (node 2: Huỷ YCX chờ · Tạo YCX). */
  let outside: ReactNode = null;
  switch (stage.key) {
    case "gio_hang":
      body = cartPanel;
      break;
    case "hop_dong":
      body = contractPanel;
      break;
    case "hoa_don_nhap":
      body = (
        <>
          {progress.gui_ke_toan?.luc && <p className="text-sm text-gray-700 dark:text-gray-300">{t("slAccountingSentAt", { time: when(progress.gui_ke_toan.luc), by: progress.gui_ke_toan.nguoi || "—" })}</p>}
          <StageFiles detail={detail} kind="hoa_don_nhap" />
        </>
      );
      actions = (
        <>
          {upButton("hoa_don_nhap", t("slUploadInvoiceDraft"))}
        </>
      );
      break;
    case "ycx":
      if (atSea) { body = <p className="text-sm text-gray-500">{t("slSeaNoIssue")}</p>; break; }
      // Node 2 (người dùng chốt 09/12/2026, bảng như giỏ hàng — duyệt bản vẽ 11/12/2026): xe công ty / xe người mua · xe · bảng hàng xuất SalesIssueTable (số thùng +
      // kg cân tự lưu + thành tiền) · YCX đã tạo; trong khung chỉ còn nút Upload UNC, Tạo YCX / Huỷ YCX chờ ra ngoài khung (người dùng chốt 11/12/2026).
      body = (
        <>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("slTruckBy")}>
            {(["cong_ty", "khach_lay"] as const).map((value) => (
              <button key={value} type="button" role="radio" aria-checked={detail.giao_hang === value} disabled={!editable || busy} onClick={() => { if (detail.giao_hang !== value) onChangeDelivery(value); }}
                className={`min-h-9 rounded-lg border px-3 py-1.5 text-sm font-semibold disabled:opacity-60 ${detail.giao_hang === value
                  ? "border-brand-400 bg-brand-50 text-brand-700 dark:border-brand-500/50 dark:bg-brand-500/10 dark:text-brand-300"
                  : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300"}`}>
                {t(`slTruck_${value}`)}
              </button>
            ))}
          </div>
          {editable && needIssues && (
            <VehicleFields suggestions={tripSuggestions} value={transport} disabled={busy}
              onChange={(patch) => setTransport((current) => ({ ...current, ...patch }))}
              labelClass="text-xs font-semibold text-gray-500" inputClass={INPUT} />
          )}
          {detail.lines.length > 0 && (
            <SalesIssueTable
              key={lineSignature}
              lines={detail.lines}
              issuedKhos={issuedKhos}
              editable={editable && !detail.is_deleted}
              busy={busy}
              canCreate={editable && needIssues}
              cartons={cartons}
              onCartonsChange={setCarton}
              prices={prices}
              onPriceChange={useDraft ? (id, value) => patchDraft(id, { don_gia: value }) : undefined}
              onSaveWeights={onSaveWeights}
            />
          )}
          {detail.yeu_cau_xuat.length > 0 && issueRows}
          {detail.chung_tu.some((file) => file.loai === "unc") && <StageFiles detail={detail} kind="unc" />}
        </>
      );
      actions = upButton("unc", t("slUploadPayment"));
      if (editable) {
        const { quantities, error } = issueQuantities(detail.lines, issuedKhos, cartons);
        const plateReady = Boolean(transport.bien_so.trim());
        // Đã có YCX ở vài kho: nút ghi rõ "cho kho còn thiếu (tên kho)" (bản vẽ B1).
        const missingKhos = active.length
          ? [...new Set(detail.lines.filter((line) => line.id_kho && !issuedKhos.has(line.id_kho)).map((line) => line.ten_kho || line.id_kho || ""))].filter(Boolean)
          : [];
        outside = (
          <>
            {needIssues && (
              <button type="button" className={PRIMARY} disabled={busy || error || !plateReady || !quantities.some((item) => item.so_thung > 0)}
                title={!plateReady ? t("tripPlateRequired") : error ? t("slCartonsInvalid") : undefined}
                onClick={() => onCreateIssues(tripPayload(transport), quantities)}>
                {missingKhos.length ? t("slCreateIssuesMissing", { khos: missingKhos.join(", ") }) : t("slCreateIssues")}
              </button>
            )}
            {pendingIssues && <button type="button" onClick={onCancelIssues} disabled={busy} className="min-h-9 rounded-lg border border-error-200 px-3 py-1.5 text-sm font-semibold text-error-600 hover:bg-error-50 disabled:opacity-50">{t("slCancelIssues")}</button>}
          </>
        );
      }
      break;
    case "xuat_kho":
      body = atSea ? <p className="text-sm text-gray-500">{t("slSeaNoIssue")}</p> : docsTable;
      break;
    case "nhan_tien":
      // Bán trên biển (người dùng chốt 09/12/2026): có UNC nhận tiền là bán xong — hàng không còn ở tab Hàng trên biển.
      body = (
        <>
          {!stage.done && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-50 px-3 py-2 text-sm text-warning-800 dark:bg-warning-500/10 dark:text-warning-300">
              <span>{t("slSeaHeldStrip", { lines: detail.lines.length, cartons: formatNumber(detail.lines.reduce((sum, line) => sum + (Number(line.so_thung) || 0), 0)) })}</span>
              <span className="rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-semibold dark:bg-white/10">{t("slSeaWaitUnc")}</span>
            </div>
          )}
          <StageFiles detail={detail} kind="unc" />
        </>
      );
      actions = upButton("unc", t("slUploadPayment"));
      break;
    case "hoa_don_vat":
      body = (
        <>
          {/* Nút "Gửi kế toán tạo hoá đơn nháp" đã lên đầu mục Quy trình (người dùng chốt 15/12/2026); ở đây chỉ còn lần gửi gần nhất. */}
          {progress.gui_ke_toan?.luc && (
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("slSendAccounting")} · {t("slAccountingSentShort", { time: when(progress.gui_ke_toan.luc), by: progress.gui_ke_toan.nguoi || "—" })}</p>
          )}
          <StageFiles detail={detail} kind="hoa_don_vat" />
        </>
      );
      actions = upButton("hoa_don_vat", t("slUploadVat"));
      break;
    case "giao_hang":
      if (stage.na) {
        // Xe người mua (bản vẽ C2): node không áp dụng — chỉ một ô giải thích + chỗ đổi sang xe công ty.
        body = (
          <div className="space-y-1 rounded-lg bg-gray-50 p-3 dark:bg-white/[0.03]">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">{t("slBuyerTruckTitle")}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("slBuyerTruckHint")}</p>
            {editable && onGoStage && <button type="button" onClick={() => onGoStage("ycx")} className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("slBuyerTruckSwitch")}</button>}
          </div>
        );
        break;
      }
      // Công ty giao (bản vẽ S8): trong khung chỉ chứng từ (xuất biên bản Word + upload bản ký); nút xác nhận ở ngoài khung.
      body = (
        <>
          {progress.giao_thanh_cong?.luc && <p className="text-sm text-gray-700 dark:text-gray-300">{t("slDeliveredAt", { time: when(progress.giao_thanh_cong.luc), by: progress.giao_thanh_cong.nguoi || "—" })}</p>}
          {!exported && <p className="text-sm text-gray-500">{t("slDeliveryNoteAfterExported")}</p>}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-gray-500">{t("slDocKind_bien_ban_giao_nhan")}:</span>
            {hasNote ? <StageFiles detail={detail} kind="bien_ban_giao_nhan" /> : <span className="text-sm text-gray-400">{t("slDeliveryNoteNone")}</span>}
          </div>
        </>
      );
      actions = exported ? (
        <>
          {editable && <button type="button" onClick={onOpenDeliveryNote} disabled={busy} className={BUTTON}>{t("slDeliveryNote")}</button>}
          {upButton("bien_ban_giao_nhan", t("slUploadDeliveryNote"))}
        </>
      ) : null;
      if (onConfirmDelivered) {
        outside = (
          <button type="button" onClick={onConfirmDelivered} disabled={busy || !hasNote} title={!hasNote ? t("slDeliveryNoteRequired") : undefined}
            className="min-h-9 rounded-lg bg-success-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-success-700 disabled:opacity-50">{t("slDeliverButton")}</button>
        );
      }
      break;
    default:
      break;
  }

  const showOutside = Boolean(outside) && !detail.is_deleted;
  return (
    <div className="space-y-3">
    <div className="space-y-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words text-sm font-semibold text-gray-900 dark:text-white">{t(`slNode_${stage.key}`)}</h3>
        <span className="text-xs text-gray-500 dark:text-gray-400">{t("slNodeOwnerLabel", { name: t(`slNodeOwner_${stage.key}`) })}</span>
      </div>
      {!stage.na && stage.key !== "gio_hang" && stage.key !== "hop_dong" && stage.key !== "ycx" && <p className="text-xs text-gray-500 dark:text-gray-400">{t(`slStageHint_${stage.key}`)}</p>}
      {body && <div className="space-y-2">{body}</div>}
      {actions && !detail.is_deleted && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
    {(showOutside || footer) && (
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center [&>button]:min-h-11 sm:[&>button]:min-h-9">
        {showOutside && outside}
        {footer && <div className="sm:ml-auto [&>button]:w-full sm:[&>button]:w-auto">{footer}</div>}
      </div>
    )}
    </div>
  );
}
