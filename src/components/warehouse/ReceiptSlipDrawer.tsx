"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { useDocumentUploadQueue } from "@/context/DocumentUploadQueueContext";
import ProductCodeControl from "@/components/product/ProductCodeControl";
import { listCatalogRows } from "@/services/postgresShipmentApi";
import { confirmDomesticProductCode, confirmInternationalProductCode } from "@/services/productApi";
import {
  cancelSlip, confirmSlip, createReceipt, deleteSlip, deleteSlipAttachment, fetchSlipLabelsHtml, fetchSlipPrintHtml, getReceiptSource,
  fileKindOf, getSlip, getSourceLines, setContainerLineFactory, updateSlip, uploadSlipAttachments,
  type LineMissing, type ReceiptLineInput, type ReceiptSource, type SlipDetail, type SlipStatus, type SourceLineInfo, type WarehouseAttachment,
} from "@/services/warehouseApi";
import type { FactoryRecord } from "@/types/postgresShipment";
import { openHtmlTab } from "@/utils/openHtmlTab";
import { saveSignedSlipPdf } from "@/utils/warehouseSignedPdf";
import { formatViDateTime, formatViNumber } from "@/utils/warehouseFormat";
import { salesOrderPath } from "@/utils/salesOrder";
import SlipEmailDialog from "@/components/warehouse/SlipEmailDialog";
import { ProcessBar, ProcessRail, type ProcessStep } from "@/components/common/ProcessSteps";
import VehicleFields, { useTripSuggestions } from "@/components/warehouse/VehicleFields";
import { emptyTrip, tripFromSlip, tripPayload, type TripValue } from "@/utils/vehicleTrip";

/** Nguồn phiếu nhập: một container của đơn quốc tế, hoặc một đơn mua trong nước. */
export type ReceiptTarget = { containerId: string; label: string } | { contract: string; label: string };

interface Props {
  /** Mở theo nguồn: xem tiến độ + phiếu đã có, tạo phiếu cho phần còn lại… */
  target?: ReceiptTarget;
  /** …hoặc mở thẳng một phiếu (trang Kho › Phiếu kho). */
  slipCode?: string;
  onClose: () => void;
  /** Gọi sau khi tạo / sửa / xác nhận / huỷ (trang danh sách tải lại). */
  onChanged?: (slip: SlipDetail) => void;
  /** Mở theo nguồn: nguồn đã đọc sẵn (nút "Yêu cầu nhập kho") — hiện ngay, đọc lại nền. */
  initialSource?: ReceiptSource | null;
  /** Mỗi lần đọc được nguồn mới (mở bảng, sau khi tạo / xác nhận / huỷ) — nút đổi trạng thái theo đó, không đọc lại khi đóng. */
  onSourceChange?: (source: ReceiptSource) => void;
}

interface FormLine {
  key: string;
  id_lo: string | null;
  id_chi_tiet_container: string | null;
  id_chi_tiet_trong_nuoc: number | null;
  manual: boolean;
  vtf_itemcode: string | null;
  quy_cach: string[];
  ten_hang: string | null;
  name: string;
  /** Container / số HĐ của dòng (hiện khi dòng chưa có SKU; tiền tố "HĐ" dịch lúc hiển thị). */
  ma_container: string | null;
  ma_hop_dong: string | null;
  sku: string | null;
  docCartons: number | null;
  docKg: number | null;
  /** Tiến độ dòng nguồn (chỉ khi tạo phiếu mới từ container / đơn). */
  progress: { done: number; pending: number; left: number | null } | null;
  /** Kiểm dịch: thùng mở kiểm (vẫn nhập) / lấy mẫu (không về kho) của dòng container. */
  opened: number | null;
  sampled: number | null;
  /** Dữ liệu còn thiếu của dòng nguồn (null = chưa đọc / dòng nhập tay / phiếu xuất). */
  missing: LineMissing[] | null;
  itemCodeId: string | null;
  itemCode: string | null;
  factoryId: string | null;
  factoryName: string | null;
  so_thung: string;
  so_kg: string;
  ghi_chu: string;
}

/** Đầu yêu cầu: kho + ghi chú + chuyến xe (BE phần H + M — nhà xe, biển số bắt buộc, tài xế / SĐT / ghi chú xe). */
interface FormHeader {
  id_kho: string;
  ghi_chu: string;
  trip: TripValue;
}

const INPUT = "h-9 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2.5 text-[15px] text-gray-800 outline-none focus:border-brand-400 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:disabled:bg-white/[0.03]";
const LABEL = "block min-w-0 text-[13px] font-medium text-gray-500 dark:text-gray-400";
const num = (value: number | null | undefined, digits = 3) => (value === null || value === undefined ? "—" : formatViNumber(Number(value), digits));
const proportionalKg = (cartons: number, documentCartons: number | null, documentKg: number | null) => (
  documentCartons && documentKg !== null && documentKg !== undefined && cartons > 0
    ? Math.round((documentKg * cartons / documentCartons) * 1000) / 1000
    : 0
);
/** Một file đang tải lên: loaded / size byte; failed = lỗi (thử lại ở thẻ tiến độ góc màn hình). */
interface UploadRow { id: string; code: string; name: string; size: number; loaded: number; failed?: string }

const emptyHeader = (): FormHeader => ({ id_kho: "", ghi_chu: "", trip: emptyTrip() });

const STATUS_STYLE: Record<SlipStatus, string> = {
  cho_xac_nhan: "bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-300",
  da_xac_nhan: "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-300",
  huy: "bg-gray-100 text-gray-500 dark:bg-white/[0.06] dark:text-gray-400",
};

/**
 * Yêu cầu có cần gửi email kho không: không với yêu cầu đã huỷ và yêu cầu hệ thống tự sinh mã `-KHAC-` — điều chỉnh kiểm kê `YCN-…-KHAC-<kho>`
 * (BE stocktakeService: xác nhận luôn, không email kho) và phiếu nhập mẫu về công ty `…-KHAC-CTY` (không kho).
 */
export const needsWarehouseEmail = (code: string, status: SlipStatus) => status !== "huy" && !/-KHAC-/.test(code);

/**
 * Nhãn "✉ Đã gửi email" của yêu cầu (BE phieu_kho.email_kho — DEPLOY.md 8.81, người dùng chốt 08/12/2026: kho chỉ cho nhập / xuất khi đã nhận email,
 * nhìn danh sách là biết yêu cầu nào đã báo kho). Rê chuột thấy giờ + người gửi.
 * Chưa gửi (người dùng chốt 09/12/2026 — email kho là một bước của quy trình, phải thấy được còn thiếu): truyền `code` + `status` thì hiện nhãn vàng
 * "✉ Chưa gửi email" cho yêu cầu cần gửi (`needsWarehouseEmail`); không truyền thì không hiện gì.
 */
export function EmailSentBadge({ at, by, code, status }: { at?: string | null; by?: string | null; code?: string; status?: SlipStatus }) {
  const { t } = useLanguage();
  if (!at) {
    if (!code || !status || !needsWarehouseEmail(code, status)) return null;
    return <span title={t("whEmailMissingHint")} className="inline-flex shrink-0 items-center rounded-full bg-warning-50 px-2 py-0.5 text-[12px] font-semibold text-warning-700 dark:bg-warning-500/15 dark:text-warning-300">✉ {t("whEmailMissingBadge")}</span>;
  }
  const detail = t("whEmailSentAt", { time: formatViDateTime(at), user: by || "—" });
  return <span title={detail} className="inline-flex shrink-0 items-center rounded-full bg-blue-light-50 px-2 py-0.5 text-[12px] font-semibold text-blue-light-700 dark:bg-blue-light-500/15 dark:text-blue-light-300">✉ {t("whEmailSentBadge")}</span>;
}

export function SlipStatusBadge({ status, loai }: { status: SlipStatus; loai?: string }) {
  const { t } = useLanguage();
  const labelKey = loai === "xuat"
    ? `whIssueStatus_${status}`
    : `whSlipStatus_${status}`;
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[13px] font-semibold ${STATUS_STYLE[status]}`}>{t(labelKey)}</span>;
}

const sourceKeyOf = (line: Pick<FormLine, "id_chi_tiet_container" | "id_chi_tiet_trong_nuoc">) => (
  line.id_chi_tiet_container ? `ctc:${line.id_chi_tiet_container}` : line.id_chi_tiet_trong_nuoc ? `tn:${line.id_chi_tiet_trong_nuoc}` : null
);
/** Thông tin dòng nguồn (mã SP / nhà máy / còn thiếu) ghép vào dòng phiếu. */
const sourceFields = (info: Omit<SourceLineInfo, "key" | "nguon">): Partial<FormLine> => ({
  vtf_itemcode: info.vtf_itemcode, quy_cach: info.quy_cach, name: info.name_vn || "", sku: info.sku, missing: info.thieu,
  opened: info.so_thung_mo_kiem ?? null, sampled: info.so_thung_lay_mau ?? null,
  itemCodeId: info.id_item_code, itemCode: info.item_code, factoryId: info.id_nha_may, factoryName: info.ten_nha_may,
});
const noSourceFields = { missing: null, itemCodeId: null, itemCode: null, factoryId: null, factoryName: null, opened: null, sampled: null };

/** Dòng mới từ nguồn: chỉ dòng còn được nhập; mặc định nhập hết phần còn lại (dòng "đã nhập đủ" để 0), kg chia theo tỉ lệ thùng. */
function linesFromSource(source: ReceiptSource): FormLine[] {
  // Dòng container chưa phân bổ số kiện (chưa có PKL) không nhập kho được — bỏ khỏi form (BE cũng chặn WAREHOUSE_NOT_ALLOCATED).
  return source.lines.filter((line) => (line.id_chi_tiet_container
    ? line.so_thung_chung_tu !== null && line.so_thung_chung_tu > 0 && (line.so_thung_con_lai ?? 0) > 0
    : line.so_thung_con_lai === null || line.so_thung_con_lai > 0)).map((line) => {
    const left = line.so_thung_con_lai;
    const cartons = line.trang_thai_nhap === "da_nhap_du" ? 0 : left ?? 0;
    const kg = proportionalKg(cartons, line.so_thung_chung_tu, line.so_kg_chung_tu);
    return {
      key: line.key, id_chi_tiet_container: line.id_chi_tiet_container, id_chi_tiet_trong_nuoc: line.id_chi_tiet_trong_nuoc, manual: false,
      id_lo: null,
      vtf_itemcode: line.vtf_itemcode, quy_cach: line.quy_cach, ten_hang: line.ten_hang,
      name: line.name_vn || "", ma_container: line.ma_container, ma_hop_dong: line.ma_hop_dong, sku: line.sku,
      docCartons: line.so_thung_chung_tu, docKg: line.so_kg_chung_tu,
      progress: { done: line.so_thung_da_nhap, pending: line.so_thung_cho_xac_nhan, left },
      ...noSourceFields,
      ...sourceFields(line),
      so_thung: String(cartons), so_kg: String(kg), ghi_chu: "",
    };
  });

}

/** Dòng form từ yêu cầu đã lưu. Yêu cầu nhập chờ xác nhận: BE trả kèm `nguon_dong` (mã SP / nhà máy / còn thiếu) → ghép luôn, không đọc thêm. */
function linesFromSlip(slip: SlipDetail): FormLine[] {
  const infos = new Map((slip.nguon_dong || []).map((info) => [info.key, info]));
  return slip.lines.map((line) => {
    const base: FormLine = {
      key: String(line.id_dong), id_chi_tiet_container: line.id_chi_tiet_container, id_chi_tiet_trong_nuoc: line.id_chi_tiet_trong_nuoc,
      id_lo: line.id_lo,
      manual: !line.id_chi_tiet_container && !line.id_chi_tiet_trong_nuoc,
      vtf_itemcode: line.vtf_itemcode, quy_cach: line.quy_cach, ten_hang: line.ten_hang,
      name: line.name_vn || "", ma_container: line.ma_container, ma_hop_dong: line.ma_hop_dong, sku: line.sku,
      docCartons: line.so_thung_chung_tu, docKg: line.so_kg_chung_tu, progress: null, ...noSourceFields,
      opened: line.so_thung_mo_kiem ?? null, sampled: line.so_thung_lay_mau ?? null,
      so_thung: String(line.so_thung), so_kg: String(line.so_kg), ghi_chu: line.ghi_chu || "",
    };
    const info = infos.get(sourceKeyOf(line) || "");
    return info ? { ...base, ...sourceFields(info) } : base;
  });
}
/** BE đã trả dòng nguồn kèm yêu cầu (bản BE cũ không có trường này → đọc riêng bằng getSourceLines). */
const hasSourceInfo = (slip: SlipDetail) => Array.isArray(slip.nguon_dong);

const headerFromSlip = (slip: SlipDetail): FormHeader => ({ id_kho: slip.id_kho || "", ghi_chu: slip.ghi_chu || "", trip: tripFromSlip(slip.thong_tin_xe) });

const toInput = (line: FormLine): ReceiptLineInput => ({
  ...(line.id_lo
    ? { id_lo: line.id_lo }
    : line.manual
    ? { vtf_itemcode: line.vtf_itemcode, quy_cach: line.quy_cach, ten_hang: line.ten_hang }
    : { id_chi_tiet_container: line.id_chi_tiet_container, id_chi_tiet_trong_nuoc: line.id_chi_tiet_trong_nuoc }),
  so_thung: line.so_thung, so_kg: line.so_kg, ghi_chu: line.ghi_chu,
});

/**
 * Bảng trượt yêu cầu nhập kho (người dùng chốt 18/11/2026; luồng gọn 20/11/2026): một yêu cầu một kho, một container (hoặc một đơn trong nước),
 * nhập nhiều đợt. Ít thao tác nhất:
 * - Mở theo container / đơn: DANH SÁCH yêu cầu đã có (tiến độ nhập của nguồn + từng yêu cầu) và nút "Tạo yêu cầu mới" (người dùng chốt
 *   20/11/2026: không tự mở). Tạo mới: số thùng = phần còn lại, kg tự tính, kho gợi ý. Xem / tạo có nút quay về danh sách.
 * - Thanh 3 bước: ① Số lượng → ② Chứng từ → ③ Xác nhận nhập kho (thay cho phân biệt tạo / xem).
 * - Không nhập NSX / HSD (người dùng chốt 25/11/2026: kho làm; tem phụ ghi "xem trên bao bì") — dòng gửi lại ngày đang có (yêu cầu cũ), mới thì
 *   trống. Chọn file ngay lúc tạo: "Tạo yêu cầu" lưu rồi tự upload; "Tạo & xác nhận"
 *   lưu + upload + xác nhận một lần (ai có quyền Kho cũng làm được — phân quyền làm sau).
 * Xác nhận: tạo lô, tính tồn, khoá; yêu cầu nhập cần ≥ 1 file chứng từ. Quyền warehouse:edit mới sửa được.
 */
export default function ReceiptSlipDrawer({ target, slipCode, onClose, onChanged, initialSource, onSourceChange }: Props) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { confirm } = useSystemConfirm();
  const { notify } = useSystemNotification();
  const { enqueueUploadTask } = useDocumentUploadQueue();
  const canEdit = can("warehouse", "edit");
  const [code, setCode] = useState<string | null>(slipCode || null);
  // Nguồn (tiến độ + yêu cầu đã có): nhận sẵn từ nút thì hiện ngay; sourceRef giữ bản mới nhất cho effect mở / quay về danh sách.
  const [source, setSource] = useState<ReceiptSource | null>(initialSource ?? null);
  const sourceRef = useRef<ReceiptSource | null>(initialSource ?? null);
  const onSourceChangeRef = useRef(onSourceChange);
  useEffect(() => { onSourceChangeRef.current = onSourceChange; }, [onSourceChange]);
  /** Nhận nguồn vừa đọc: cập nhật bảng + báo nút (kể cả khi bảng vừa đóng — nút vẫn nhận được trạng thái mới). */
  const applySource = useCallback((next: ReceiptSource) => {
    sourceRef.current = next;
    setSource(next);
    onSourceChangeRef.current?.(next);
  }, []);
  const [slip, setSlip] = useState<SlipDetail | null>(null);
  const [header, setHeader] = useState<FormHeader>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([]);
  const [warehouses, setWarehouses] = useState<Array<{ id_kho: string; ten_kho: string }>>([]);
  // Chuyến xe (BE phieu_kho.thong_tin_xe — không danh mục nhà xe): chỉ gợi ý từ dữ liệu cũ, không tự điền (VehicleFields); xe của chuyến vận chuyển
  // container (nguồn YCN) đứng đầu danh sách gợi ý.
  const tripSuggestions = useTripSuggestions();
  const [loading, setLoading] = useState(!(initialSource && target && !slipCode));
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  /** In phiếu / tem đang dựng trang (tab mới) — không khoá cả bảng trượt. */
  const [printing, setPrinting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [attachments, setAttachments] = useState<WarehouseAttachment[]>([]);
  /** File chọn lúc đang tạo (chưa có yêu cầu): tạo xong tự upload. */
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  // File đang tải lên (chạy nền) của các yêu cầu — hiện % ngay trong mục file; xong thì bỏ khỏi đây (đã có trong danh sách file).
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [factories, setFactories] = useState<FactoryRecord[]>([]);
  // Node của yêu cầu (người dùng chốt 09/12/2026): ① Tạo yêu cầu → ② Gửi email kho → ③ File xác nhận (có file = hoàn thành). Mở yêu cầu là tự tới
  // node cần làm tiếp (nodeFor: số yêu cầu đã đặt node — lưu / đọc lại cùng yêu cầu không đổi node người dùng đang xem).
  const [node, setNode] = useState<1 | 2 | 3>(1);
  const nodeFor = useRef<string | null>(null);
  /** Đang kéo file qua ô chọn file của node ③. */
  const [dragging, setDragging] = useState(false);
  /** "Tạo & xác nhận": yêu cầu đang chờ upload nền xong để tự xác nhận — khoá nút Xác nhận tay của yêu cầu đó. */
  const [autoConfirmCode, setAutoConfirmCode] = useState<string | null>(null);
  /** Mở theo nguồn: false = danh sách yêu cầu, true = đang tạo yêu cầu mới. */
  const [creating, setCreating] = useState(false);
  // Bổ sung mã SP / nhà máy ngay trên phiếu: quyền riêng receiptLineFix (logistic có sẵn) hoặc quyền sửa đơn tương ứng.
  const canFixContainer = can("receiptLineFix", "edit") || can("shipments", "edit");
  const canFixDomestic = can("receiptLineFix", "edit") || can("domesticPurchases", "edit");
  // Phiếu vừa lưu đã có sẵn dữ liệu: đổi `code` sang phiếu đó không cần tải lại.
  const loaded = useRef<SlipDetail | null>(null);

  const editable = canEdit && (!slip || slip.trang_thai === "cho_xac_nhan");
  const canManageAttachments = canEdit && Boolean(slip) && slip?.trang_thai !== "huy";
  const isIssue = slip?.loai === "xuat";

  const showSlip = useCallback((detail: SlipDetail) => {
    loaded.current = detail;
    setSlip(detail);
    setHeader(headerFromSlip(detail));
    setLines(linesFromSlip(detail));
    setAttachments(detail.tep_dinh_kem || []);
    setDirty(false);
    setCode(detail.so_phieu);
    if (nodeFor.current !== detail.so_phieu) {
      nodeFor.current = detail.so_phieu;
      // Chưa gửi email kho → ②; đã gửi / đã hoàn thành / không cần email (-KHAC-, không có node ②) → ③.
      setNode(detail.trang_thai === "da_xac_nhan" || detail.email_kho?.length || !needsWarehouseEmail(detail.so_phieu, detail.trang_thai) ? 3 : 2);
    }
  }, []);

  useEffect(() => {
    listCatalogRows<{ id_kho: string; ten_kho: string }>("kho").then(setWarehouses).catch((error) => notify(error instanceof Error ? error.message : String(error), "error"));
  }, [notify]);
  useEffect(() => {
    if (canFixContainer) listCatalogRows<FactoryRecord>("nha-may").then(setFactories).catch((error) => notify(error instanceof Error ? error.message : String(error), "error"));
  }, [canFixContainer, notify]);

  /** Đọc lại mã SP / nhà máy / dữ liệu còn thiếu của dòng nguồn (sau khi bổ sung, hoặc khi mở phiếu chờ xác nhận) — không đổi số lượng đã nhập. */
  const refreshSourceInfo = useCallback(async (target: FormLine[]) => {
    const containerLineIds = target.map((line) => line.id_chi_tiet_container).filter((id): id is string => Boolean(id));
    const domesticLineIds = target.map((line) => line.id_chi_tiet_trong_nuoc).filter((id): id is number => id !== null);
    if (!containerLineIds.length && !domesticLineIds.length) return;
    const infos = new Map((await getSourceLines({ containerLineIds, domesticLineIds })).map((info) => [info.key, info]));
    setLines((current) => current.map((line) => {
      const info = infos.get(sourceKeyOf(line) || "");
      return info ? { ...line, ...sourceFields(info) } : line;
    }));
  }, []);

  // Phiếu nhập chờ xác nhận: đọc trạng thái dữ liệu tem của các dòng để bổ sung trước khi lưu / xác nhận.
  const pendingReceipt = slip && slip.loai === "nhap" && slip.trang_thai === "cho_xac_nhan" ? slip.so_phieu : null;
  useEffect(() => {
    // BE mới trả sẵn dòng nguồn trong yêu cầu (`nguon_dong`, đã ghép ở linesFromSlip) → không gọi thêm.
    if (!pendingReceipt || !loaded.current || hasSourceInfo(loaded.current)) return;
    refreshSourceInfo(linesFromSlip(loaded.current)).catch((error) => notify(error instanceof Error ? error.message : String(error), "error"));
  }, [pendingReceipt, refreshSourceInfo, notify]);

  const sourceQuery = useMemo(() => (target ? ("containerId" in target ? { containerId: target.containerId } : { contract: target.contract }) : null), [target]);
  /** Đọc lại danh sách yêu cầu / phần còn lại của nguồn (sau khi tạo, xác nhận, huỷ) — không đụng form đang mở. */
  const reloadSource = useCallback(async () => {
    if (!sourceQuery) return;
    try { applySource(await getReceiptSource(sourceQuery)); } catch { /* menu "Yêu cầu khác" giữ bản cũ */ }
  }, [sourceQuery, applySource]);

  /** Dựng sẵn form tạo mới từ nguồn (số thùng = phần còn lại, kho gợi ý từ vận chuyển container; chuyến xe để trống — xe của vận chuyển container chỉ là gợi ý đầu danh sách). */
  const prepareCreate = useCallback((preview: ReceiptSource) => {
    setHeader({
      // Ghi chú để trống cho người dùng tự ghi (người dùng chốt 09/12/2026): container / HĐ đã có ở nhãn đầu bảng, email kho và bản in — không tự điền tên nguồn.
      ...emptyHeader(), id_kho: preview.id_kho || "",
    });
    setLines(linesFromSource(preview));
    setAttachments([]);
    setPendingFiles([]);
    setDirty(false);
  }, []);

  useEffect(() => {
    let alive = true;
    if (code && loaded.current?.so_phieu === code) { setLoading(false); return () => { alive = false; }; }
    if (!code && target && sourceQuery && sourceRef.current) {
      // Đã có nguồn (nút đọc sẵn / quay về danh sách): hiện ngay, đọc lại nền (không hiện "Đang tải…").
      setSlip(null);
      prepareCreate(sourceRef.current);
      setLoadError("");
      setLoading(false);
      getReceiptSource(sourceQuery, { share: true }).then(applySource).catch(() => { /* giữ bản đang hiện */ });
      return () => { alive = false; };
    }
    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        if (code) {
          const detail = await getSlip(code);
          if (alive) showSlip(detail);
        } else if (target && sourceQuery) {
          const preview = await getReceiptSource(sourceQuery, { share: true });
          if (!alive) return;
          applySource(preview);
          setSlip(null);
          prepareCreate(preview);
        }
      } catch (error) {
        if (alive) setLoadError(error instanceof Error ? error.message : String(error));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [code, target, sourceQuery, showSlip, prepareCreate, applySource]);

  const hasUnsaved = editable && (dirty || pendingFiles.length > 0);
  const confirmDiscard = useCallback(async () => (
    !hasUnsaved || confirm({ title: t("whSlipLeaveTitle"), message: t("whSlipLeaveMessage"), confirmText: t("whSlipLeaveConfirm"), tone: "danger" })
  ), [hasUnsaved, confirm, t]);

  const close = useCallback(async () => {
    if (busy) return;
    if (!(await confirmDiscard())) return;
    onClose();
  }, [busy, confirmDiscard, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Hộp gửi email đang mở: Esc đóng hộp đó, không đóng bảng trượt.
      if (event.key !== "Escape" || event.defaultPrevented || document.getElementById("system-confirm-title")) return;
      void close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  /** Danh sách → mở một yêu cầu. */
  const openRequest = (so: string) => {
    if (busy) return;
    loaded.current = null;
    nodeFor.current = null;
    setCode(so);
  };
  /** Danh sách → tạo yêu cầu mới (form dựng lại từ nguồn mới nhất). */
  const startCreate = () => {
    if (busy || !source) return;
    prepareCreate(source);
    setCreating(true);
  };
  /** Đang xem / tạo → về danh sách (có thay đổi chưa lưu thì hỏi). Đọc lại danh sách. */
  const backToList = async () => {
    if (busy || !(await confirmDiscard())) return;
    setCreating(false);
    nodeFor.current = null;
    if (slip) { loaded.current = null; setCode(null); } else void reloadSource();
  };

  const setLine = (key: string, patch: Partial<FormLine>) => {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    setDirty(true);
  };
  const setHead = (patch: Partial<FormHeader>) => {
    setHeader((current) => ({ ...current, ...patch }));
    setDirty(true);
  };
  /** Lưu (tạo mới hoặc sửa phiếu chờ xác nhận — thay toàn bộ dòng). Trả phiếu sau khi lưu. */
  const save = async (): Promise<SlipDetail | null> => {
    if (!header.id_kho) { notify(t("whSlipNeedWarehouse"), "warning"); return null; }
    const incomplete = lines.filter((line) => (Number(line.so_thung) > 0 || Number(line.so_kg) > 0) && line.missing && line.missing.length > 0);
    if (incomplete.length) { notify(t("whSlipLineIncomplete", { count: incomplete.length }), "warning"); return null; }
    // Biển số bắt buộc khi tạo mới, hoặc khi người dùng xoá biển của yêu cầu đã có (yêu cầu cũ chưa có biển vẫn sửa dòng được — BE cùng quy tắc).
    if (!header.trip.bien_so.trim() && (!slip || slip.thong_tin_xe?.bien_so)) { notify(t("tripPlateRequired"), "warning"); return null; }
    const input = { id_kho: header.id_kho, ghi_chu: header.ghi_chu, thong_tin_xe: tripPayload(header.trip), lines: lines.map(toInput) };
    const saved = slip ? await updateSlip(slip.so_phieu, input) : await createReceipt({ ...input, id_ncc: source?.id_ncc || null });
    showSlip(saved);
    onChanged?.(saved);
    // Yêu cầu nhập đã có, vẫn chờ xác nhận: effect theo số yêu cầu không chạy lại → đọc lại phần còn thiếu của dòng ở đây (BE cũ không trả
    // `nguon_dong` kèm yêu cầu; BE mới đã trả, showSlip ghép sẵn).
    if (slip && saved.loai === "nhap" && saved.trang_thai === "cho_xac_nhan" && !hasSourceInfo(saved)) {
      refreshSourceInfo(linesFromSlip(saved)).catch((error) => notify(error instanceof Error ? error.message : String(error), "error"));
    }
    return saved;
  };

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await work(); } catch (error) { notify(error instanceof Error ? error.message : String(error), "error"); } finally { setBusy(false); }
  };

  /**
   * Upload file chứng từ vào một yêu cầu đã lưu — chạy NỀN (người dùng chốt 30/11/2026): đưa vào hàng đợi upload chung rồi trả về
   * ngay, đóng bảng / sang trang khác vẫn chạy, tiến độ + Thử lại ở thẻ góc màn hình. Mỗi file xong thêm vào danh sách (nếu bảng
   * còn mở). afterAll: chạy một lần khi mọi file đã lên (kể cả sau Thử lại) — ví dụ xác nhận nhập kho (cần có file).
   */
  const uploadTo = (target: SlipDetail, files: File[], options: { confirmAfter?: boolean } = {}) => {
    if (!files.length) return;
    const code = target.so_phieu;
    const doneAll = new Set<number>();
    let finished = false;
    // Tiến độ hiện ngay trong mục file của bảng (người dùng chốt 08/12/2026) — ngoài thẻ tiến độ chung ở góc màn hình.
    const batch = `${code}-${Date.now()}`;
    const ids = files.map((_, index) => `${batch}-${index}`);
    setUploads((current) => [...current, ...files.map((file, index) => ({ id: ids[index], code, name: file.name, size: file.size, loaded: 0 }))]);
    const patch = (index: number, change: Partial<UploadRow> | null) => setUploads((current) => (change === null
      ? current.filter((row) => row.id !== ids[index])
      : current.map((row) => (row.id === ids[index] ? { ...row, ...change } : row))));
    if (options.confirmAfter) setAutoConfirmCode(code);
    enqueueUploadTask({
      title: code,
      items: files.map((file) => ({ name: file.name, size: file.size })),
      successMessage: t("whSlipUploaded", { count: files.length }),
      run: async (indexes, report) => {
        indexes.forEach((index) => patch(index, { loaded: 0, failed: undefined }));
        await uploadSlipAttachments(code, indexes.map((index) => files[index]), (position, progress) => {
          report.progress(indexes[position], progress.loaded);
          patch(indexes[position], { loaded: progress.loaded });
        }, {
          onFileDone: (position, attachment) => {
            report.done(indexes[position]);
            doneAll.add(indexes[position]);
            patch(indexes[position], null);
            setAttachments((current) => (current.some((item) => item.fileId === attachment.fileId) ? current : [...current, attachment]));
            setSlip((current) => (current && current.so_phieu === code && !current.tep_dinh_kem.some((item) => item.fileId === attachment.fileId)
              ? { ...current, tep_dinh_kem: [...current.tep_dinh_kem, attachment] }
              : current));
          },
          onFileFailed: (position, message) => {
            report.fail(indexes[position], new Error(message));
            patch(indexes[position], { failed: message });
          },
        });
      },
      onSettled: async ({ failed }) => {
        if (failed.length && options.confirmAfter) {
          notify(t("whConfirmSkippedUpload"), "warning");
          setAutoConfirmCode((current) => (current === code ? null : current));
        }
        else if (failed.length) notify(t("whReuploadHint"), "warning");
        // Có file lên là yêu cầu thành công (người dùng chốt 08/12/2026): yêu cầu đang chờ → đọc lại (đủ file vừa lên) rồi tạo phiếu ký + xác nhận.
        // Phiếu ký tạo SAU khi file đã lên vì phụ lục của phiếu ký liệt kê các file xác nhận.
        if (doneAll.size === files.length && options.confirmAfter && !finished) {
          finished = true;
          try {
            const latest = await getSlip(code);
            if (latest.trang_thai === "cho_xac_nhan") await confirmWithSignedForm(latest);
          } catch (error) {
            notify(error instanceof Error ? error.message : String(error), "error");
          } finally {
            setAutoConfirmCode((current) => (current === code ? null : current));
          }
        }
        void reloadSource();
      },
    });
  };

  /** Phiếu nhập mẫu về công ty BE vừa tự tạo (container nhập kho đủ): tạo PDF phiếu ký cho từng phiếu, chạy nền. */
  const signSamples = (codes: string[] = []) => {
    for (const sampleCode of codes) {
      notify(t("whSampleCreated", { code: sampleCode }), "info");
      saveSignedSlipPdf(sampleCode, t)
        .then(() => notify(t("whSignedSaved", { code: sampleCode }), "success"))
        .catch(() => notify(t("whSignedFailed", { code: sampleCode }), "warning"));
    }
  };

  /**
   * Xác nhận yêu cầu: chỉ cần ≥ 1 file xác nhận (bằng chứng). Phiếu ký (PDF bản in có chữ ký, loại phieu_ky) tạo nền SAU khi xác nhận — như giấy đề
   * nghị thanh toán đã ký sau khi có UNC (utils/paymentRequestSignedPdf.ts).
   */
  const confirmWithSignedForm = async (target: SlipDetail): Promise<SlipDetail> => {
    // Có file xác nhận là xác nhận NGAY (người dùng chốt 08/12/2026 — như đề nghị thanh toán: có UNC là xong); phiếu ký tạo NỀN sau khi xác nhận
    // (bản in lúc này đã là phiếu đã xác nhận, phụ lục đủ file), không chặn ai. Lỗi tạo phiếu ký → nhắc, có nút "Tạo phiếu có chữ ký" để làm lại.
    const done = await confirmSlip(target.so_phieu);
    showSlip(done);
    onChanged?.(done);
    notify(t("whSlipConfirmed", { code: done.so_phieu }), "success");
    signSamples(done.phieu_mau_moi);
    const code = done.so_phieu;
    saveSignedSlipPdf(code, t)
      .then((form) => {
        setAttachments((current) => (current.some((item) => item.fileId === form.fileId) ? current : [...current, form]));
        setSlip((current) => (current && current.so_phieu === code && !current.tep_dinh_kem.some((item) => item.fileId === form.fileId)
          ? { ...current, tep_dinh_kem: [...current.tep_dinh_kem, form] }
          : current));
      })
      .catch(() => notify(t("whSignedFailed", { code }), "warning"));
    return done;
  };

  /** Tạo yêu cầu (+ upload file đã chọn — có file thì lên xong tự xác nhận, kể cả khi đã đóng bảng). */
  const onCreate = () => run(async () => {
    const files = pendingFiles;
    const saved = await save();
    if (!saved) return;
    setCreating(false);
    notify(t("whSlipCreated", { code: saved.so_phieu }), "success");
    setPendingFiles([]);
    uploadTo(saved, files, { confirmAfter: true });
    void reloadSource();
  });

  const onSave = () => run(async () => {
    const saved = await save();
    if (saved) notify(t("whSlipSaved", { code: saved.so_phieu }), "success");
  });

  const onConfirm = () => run(async () => {
    const issue = slip?.loai === "xuat";
    if (!(await confirm({
      title: t(issue ? "whIssueConfirmTitle" : "whSlipConfirmTitle"),
      message: t(issue ? "whIssueConfirmMessage" : "whSlipConfirmMessage"),
      confirmText: t(issue ? "whIssueConfirmAction" : "whSlipConfirmAction"),
    }))) return;
    const saved = !slip || dirty ? await save() : slip;
    if (!saved) return;
    // Yêu cầu nhập và xuất đều cần bằng chứng (ảnh / file người dùng tải lên) + phiếu ký (tự tạo) mới xác nhận được (người dùng chốt 03/12/2026).
    if (!attachments.some((file) => fileKindOf(file) === "bang_chung")) {
      notify(t("whSlipAttachmentRequired"), "warning");
      return;
    }
    await confirmWithSignedForm({ ...saved, tep_dinh_kem: attachments });
    void reloadSource();
  });

  /** Yêu cầu đã xác nhận chưa có phiếu ký (phiếu nhập mẫu / điều chỉnh kiểm kê tạo phiếu ký lỗi, yêu cầu cũ): tạo lại. */
  const onCreateSigned = () => run(async () => {
    if (!slip) return;
    const form = await saveSignedSlipPdf(slip.so_phieu, t);
    setAttachments((current) => [...current, form]);
    setSlip((current) => (current ? { ...current, tep_dinh_kem: [...current.tep_dinh_kem, form] } : current));
    notify(t("whSignedSaved", { code: slip.so_phieu }), "success");
  });

  /** Chọn file: đang tạo → giữ lại, tạo xong tự upload; yêu cầu đã lưu → upload ngay. */
  const onPickFiles = (files: FileList | null) => {
    const selected = Array.from(files || []);
    if (!selected.length) return;
    if (!slip) {
      setPendingFiles((current) => [...current, ...selected.filter((file) => !current.some((item) => item.name === file.name && item.size === file.size))]);
      return;
    }
    if (slip.trang_thai === "da_xac_nhan") { uploadTo(slip, selected); return; }
    if (slip.trang_thai !== "cho_xac_nhan") return;
    // Yêu cầu đang chờ: có file là thành công → lưu phần đang sửa trước (xác nhận đọc lại từ máy chủ), upload xong tự xác nhận.
    void run(async () => {
      const saved = dirty ? await save() : slip;
      if (saved) uploadTo(saved, selected, { confirmAfter: true });
    });
  };

  const onDeleteAttachment = (file: WarehouseAttachment) => run(async () => {
    if (!slip) return;
    if (!(await confirm({ title: t("whFileDeleteTitle"), message: t("whFileDeleteMessage", { name: file.fileName }), confirmText: t("whSlipFileDelete"), tone: "danger" }))) return;
    const remaining = await deleteSlipAttachment(slip.so_phieu, file.fileId);
    setAttachments(remaining);
    setSlip((current) => current ? { ...current, tep_dinh_kem: remaining } : current);
    notify(t("whSlipAttachmentDeleted"), "success");
  });

  const onDeleteSlip = () => run(async () => {
    if (!slip || slip.trang_thai !== "huy") return;
    if (!(await confirm({ title: t("whSlipDeleteTitle"), message: t("whSlipDeleteMessage", { code: slip.so_phieu }), confirmText: t("whSlipDeleteAction"), tone: "danger" }))) return;
    await deleteSlip(slip.so_phieu);
    notify(t("whSlipDeleted", { code: slip.so_phieu }), "success");
    onChanged?.(slip);
    onClose();
  });

  const onCancelSlip = () => run(async () => {
    if (!slip) return;
    if (!(await confirm({ title: t("whSlipCancelTitle"), message: t(slip.loai === "xuat" ? "whIssueCancelMessage" : "whSlipCancelMessage", { code: slip.so_phieu }), confirmText: t("whSlipCancelAction"), tone: "danger" }))) return;
    const done = await cancelSlip(slip.so_phieu, "");
    showSlip(done);
    onChanged?.(done);
    notify(t("whSlipCancelled", { code: done.so_phieu }), "success");
    void reloadSource();
  });

  /** In phiếu / tem: cờ riêng (tab mới mở ngay, BE dựng trang) — không khoá các nút khác của bảng trượt. */
  const openPage = async (load: () => Promise<string>) => {
    if (printing || busy) return;
    setPrinting(true);
    try {
      if ((await openHtmlTab(load, t("whFormLoading"))) === "blocked") notify(t("prPrintBlocked"), "error");
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setPrinting(false);
    }
  };

  const totals = useMemo(() => lines.reduce((sum, line) => ({
    cartons: sum.cartons + Number(line.so_thung || 0), kg: sum.kg + Number(line.so_kg || 0),
  }), { cartons: 0, kg: 0 }), [lines]);
  // Phải nhập = chứng từ − thùng lấy mẫu kiểm dịch.
  const documentCartons = useMemo(() => lines.reduce((sum, line) => sum + Math.max(0, (line.docCartons || 0) - (line.sampled || 0)), 0), [lines]);
  const hasContainerLines = lines.some((line) => line.id_chi_tiet_container);
  const sourceDone = !slip && source && lines.length === 0;
  /** list = danh sách yêu cầu của nguồn; create = đang tạo mới; view = đang xem / sửa một yêu cầu. */
  const mode: "list" | "create" | "view" = slip || code ? "view" : target && !creating ? "list" : "create";
  // Các số của nguồn chỉ tính lại khi nguồn đổi (không tính lại theo từng phím gõ trong form).
  const requests = useMemo(() => [...(source?.phieu || [])].sort((a, b) => b.ngay_tao.localeCompare(a.ngay_tao)), [source]);
  const remainingLines = useMemo(() => (source ? linesFromSource(source).length : 0), [source]);
  // Dòng hàng của container chưa phân bổ số kiện (tab Chi tiết) — nhắc người dùng, không đưa vào yêu cầu.
  const unallocated = useMemo(() => (source?.lines || []).filter((line) => line.id_chi_tiet_container && !(Number(line.so_thung_chung_tu) > 0)).length, [source]);
  // Nguồn là container (hàng nhập khẩu, có PKL + lấy mẫu kiểm dịch) — ô tiến độ ghi rõ PKL − mẫu = thùng nhập kho.
  const isContainerSource = Boolean(target && "containerId" in target);
  // Tiến độ nhập của cả nguồn (thùng): chứng từ · đã nhập (xác nhận) · đang chờ · còn lại.
  const progress = useMemo(() => (source?.lines || []).reduce((sum, line) => ({
    sampled: sum.sampled + (line.so_thung_lay_mau || 0),
    doc: sum.doc + (line.so_thung_chung_tu || 0),
    done: sum.done + (line.so_thung_da_nhap || 0),
    pending: sum.pending + (line.so_thung_cho_xac_nhan || 0),
    left: sum.left + Math.max(0, line.so_thung_con_lai || 0),
  }), { sampled: 0, doc: 0, done: 0, pending: 0, left: 0 }), [source]);

  // Lần gửi email kho gần nhất (BE phieu_kho.email_kho) — nhãn ở đầu bảng + node ② + nút "Gửi lại email kho".
  const lastSent = slip?.email_kho?.length ? slip.email_kho[slip.email_kho.length - 1] : null;
  // Cần file BẰNG CHỨNG (phiếu ký tự tạo sau khi xác nhận, không tính).
  const needFiles = Boolean(slip && slip.trang_thai === "cho_xac_nhan" && !attachments.some((file) => fileKindOf(file) === "bang_chung"));
  const missingSigned = Boolean(slip && slip.trang_thai === "da_xac_nhan" && !attachments.some((file) => fileKindOf(file) === "phieu_ky"));
  const autoConfirming = Boolean(slip && autoConfirmCode === slip.so_phieu);
  // Phiếu nhập mẫu về công ty (không kho).
  const isSample = Boolean(slip && slip.loai === "nhap" && !slip.id_kho);
  // Thanh 3 node (YCN + YCX): phiếu mẫu (không kho, không email) / đã huỷ hiện mọi mục như cũ, không node.
  const showNodes = mode !== "list" && !loading && !loadError && !sourceDone && slip?.trang_thai !== "huy" && !isSample;
  const activeNode: 1 | 2 | 3 = mode === "create" || !slip ? 1 : node;
  /** Mục của node n có hiện không (không có thanh node thì hiện hết). */
  const inNode = (n: 1 | 2 | 3) => !showNodes || activeNode === n;
  const slipUploads = slip ? uploads.filter((row) => row.code === slip.so_phieu) : [];
  const confirmed = slip?.trang_thai === "da_xac_nhan";
  const evidenceCount = attachments.filter((file) => fileKindOf(file) === "bang_chung").length;
  // Email kho: cần gửi (trừ yêu cầu hệ thống -KHAC-); đã hoàn thành mà chưa gửi = còn thiếu.
  const emailNeeded = Boolean(slip && needsWarehouseEmail(slip.so_phieu, slip.trang_thai));
  const emailMissing = emailNeeded && confirmed && !lastSent;
  // sub = trạng thái (một dòng); details = tóm tắt ngắn của node, chỉ hiện ở thanh dọc (từ lg).
  const nodes = [
    {
      n: 1 as const, title: "whNode1", done: Boolean(slip),
      sub: slip ? `${t("whNodeCreated")} · ${formatViDateTime(slip.ngay_tao)}` : t("whNode1Hint"),
      details: [
        slip?.ten_kho || warehouses.find((row) => row.id_kho === header.id_kho)?.ten_kho || "",
        header.trip.bien_so.trim() ? `🚚 ${header.trip.bien_so.trim()}${header.trip.nha_xe ? ` · ${header.trip.nha_xe}` : ""}` : t("whNodeNoPlate"),
        t("whNodeLines", { count: lines.length, cartons: num(totals.cartons, 0) }),
      ].filter(Boolean),
    },
    {
      n: 2 as const, title: "whNode2", done: Boolean(lastSent),
      sub: lastSent ? `${t("whEmailSentBadge")} · ${formatViDateTime(lastSent.luc)}` : !emailNeeded ? t("whNodeEmailNotNeeded") : emailMissing ? t("whNodeEmailMissing") : t("whNodeEmailNone"),
      details: lastSent
        ? [lastSent.ten_nguoi_gui || "", (slip?.email_kho?.length || 0) > 1 ? t("whEmailSentTimes", { count: slip?.email_kho?.length || 0 }) : ""].filter(Boolean)
        : [],
    },
    {
      n: 3 as const, title: "whNode3", done: confirmed,
      sub: confirmed ? t("whNodeDone") : autoConfirming || slipUploads.length ? t("whNodeUploading") : t("whNodeWaitFile"),
      details: [
        evidenceCount ? t("whNodeFileCount", { count: evidenceCount }) : "",
        confirmed && slip?.ngay_xac_nhan ? `${formatViDateTime(slip.ngay_xac_nhan)}${slip.nguoi_xac_nhan ? ` · ${slip.nguoi_xac_nhan}` : ""}` : "",
      ].filter(Boolean),
    },
  ];
  /**
   * Node đang cần làm theo trạng thái thật (node đầu tiên chưa xong) — tô xanh dương. Email kho là MỘT BƯỚC của quy trình (người dùng chốt 09/12/2026): yêu cầu
   * đã hoàn thành mà chưa gửi email → ② đỏ "Còn thiếu", vẫn tính vào x/y (vd 2/3), chân bảng có nút Gửi email kho. Riêng yêu cầu không cần email (mã -KHAC-:
   * điều chỉnh kiểm kê — hệ thống tự tạo, không qua kho) → BỎ HẲN node ② (người dùng chốt 10/12/2026), chỉ còn 2 node: Tạo yêu cầu → File xác nhận (x/2).
   */
  const currentNode = confirmed ? undefined : nodes.find((item) => !item.done && (item.n !== 2 || emailNeeded))?.n;
  const steps: ProcessStep<1 | 2 | 3>[] = nodes.filter((item) => item.n !== 2 || emailNeeded).map((item, index) => ({
    key: item.n, label: t(item.title), marker: index + 1, sub: item.sub, details: item.details,
    status: item.done ? "done" : item.n === 2 && !emailNeeded ? "na" : item.n === 2 && emailMissing ? "late" : item.n === currentNode ? "current" : "todo",
    badge: item.n === 2 && emailMissing ? t("whNodeMissing") : item.n === currentNode && slip ? t("whNodeTodo") : undefined,
    disabled: item.n > 1 && !slip,
  }));
  /** Ô bắt buộc còn thiếu khi tạo (cùng điều kiện với save()): kho · biển số · có số thùng. */
  const missingToCreate = [
    !header.id_kho && t("whSlipWarehouse"),
    !header.trip.bien_so.trim() && t("whSlipPlate"),
    !(totals.cartons > 0) && t("whFooterNoCartons"),
  ].filter((item): item is string => Boolean(item));
  const distinct = (values: Array<string | null | undefined>) => [...new Set(values.filter((value): value is string => Boolean(value)))];
  const headerChips: Array<[string, string]> = slip ? ([
    [t("whSlipWarehouse"), isSample ? t("whSampleWarehouse") : slip.ten_kho || slip.id_kho || ""],
    [t("whChipSupplier"), slip.ten_ncc || ""],
    [t("whChipCustomer"), slip.ten_khach_hang || ""],
    [t("whChipContract"), distinct(lines.map((line) => line.ma_hop_dong)).join(", ")],
    [t("whChipContainer"), distinct(lines.map((line) => line.ma_container)).join(", ")],
  ] as Array<[string, string]>).filter(([, value]) => value) : [];
  const who = (user: string | null | undefined, time: string | null | undefined) => [user || "—", time ? formatViDateTime(time) : ""].filter(Boolean).join(" · ");
  const history: Array<[string, string]> = slip ? ([
    [t("whHistCreated"), who(slip.nguoi_tao, slip.ngay_tao)],
    [t("whHistUpdated"), slip.nguoi_sua && slip.ngay_sua ? who(slip.nguoi_sua, slip.ngay_sua) : ""],
    [t("whHistEmailed"), lastSent ? `${who(lastSent.ten_nguoi_gui, lastSent.luc)}${(slip.email_kho?.length || 0) > 1 ? ` (${t("whEmailSentTimes", { count: slip.email_kho?.length || 0 })})` : ""}` : ""],
    [t("whHistConfirmed"), confirmed ? who(slip.nguoi_xac_nhan, slip.ngay_xac_nhan) : ""],
    [t("whHistCancelled"), slip.trang_thai === "huy" ? `${slip.nguoi_huy || "—"}${slip.ly_do_huy ? ` — ${slip.ly_do_huy}` : ""}` : ""],
  ] as Array<[string, string]>).filter(([, value]) => value) : [];
  /** Gửi email kho xong (node ②): đọc lại để hiện "Đã gửi email" (BE ghi phieu_kho.email_kho) rồi sang node ③. */
  const onEmailSent = () => {
    if (!slip) return;
    setNode(3);
    void getSlip(slip.so_phieu).then((updated) => { showSlip(updated); onChanged?.(updated); }).catch(() => {});
  };

  /** Giá trị chỉ xem (yêu cầu đã khoá / không quyền sửa): chữ thường thay ô nhập xám. */
  const readText = (value: string) => <span className="mt-1 block break-words text-[15px] font-normal text-gray-900 dark:text-white">{value || "—"}</span>;
  const noteField = editable ? (
    <label className={`min-w-0 ${LABEL}`}>{t("whSlipNote")}
      <input type="text" maxLength={2000} value={header.ghi_chu} disabled={busy} onChange={(event) => setHead({ ghi_chu: event.target.value })} className={`mt-1 ${INPUT}`} />
    </label>
  ) : <div className={`min-w-0 ${LABEL}`}>{t("whSlipNote")}{readText(header.ghi_chu)}</div>;
  // Khối của node ① (Thông tin yêu cầu · Xe vận chuyển · Dòng hàng) cùng một kiểu tiêu đề.
  const BLOCK = "rounded-xl border border-gray-200 p-3 dark:border-gray-700 sm:p-4";
  const BLOCK_TITLE = "text-[15px] font-semibold text-gray-800 dark:text-white";

  const numberField = (line: FormLine, key: "so_thung" | "so_kg", label: string, bare = false) => {
    // Chỉ xem: số dạng chữ (như kg) — không hiện ô nhập bị khoá.
    if (!editable) {
      const text = <span className="inline-flex min-h-10 items-center text-[15px] font-semibold tabular-nums text-gray-900 dark:text-white">{num(Number(line[key]) || 0, 0)}{key === "so_kg" ? " kg" : ""}</span>;
      return bare ? text : <div className={LABEL}>{label}<div>{text}</div></div>;
    }
    // Kg của dòng có nguồn (PKL / đơn trong nước): chỉ hiển thị số tròn, không sửa — BE tính lại từ DB khi lưu / xác nhận (đợt cuối lấy đúng phần
    // kg còn lại, không thừa / thiếu — người dùng chốt 21/11/2026). Dòng nhập tay (không có PKL) vẫn nhập kg.
    // Nguồn thiếu số kiện / kg chứng từ thì BE không tính được kg → cho nhập như dòng nhập tay.
    if (key === "so_kg" && !line.manual && line.docCartons && line.docKg !== null) {
      const text = <span className="inline-flex h-10 items-center text-[15px] tabular-nums text-gray-800 dark:text-gray-200">{num(Number(line.so_kg) || 0, 0)} kg</span>;
      return bare ? text : <div className={LABEL}>{label}<div className="mt-1">{text}</div></div>;
    }
    const input = <input type="number" min={0} step={key === "so_thung" ? 1 : "0.001"} inputMode={key === "so_thung" ? "numeric" : "decimal"} aria-label={label} value={line[key]} disabled={!editable || busy} onChange={(event) => {
      const value = event.target.value;
      const patch: Partial<FormLine> = { [key]: value };
      if (key === "so_thung" && line.docCartons && line.docKg !== null) {
        const cartons = Number(value);
        patch.so_kg = Number.isFinite(cartons)
          ? String(proportionalKg(cartons, line.docCartons, line.docKg))
          : "";
      }
      setLine(line.key, patch);
    }} className={`${bare ? "" : "mt-1 "}${INPUT} text-right`} />;
    return bare ? input : <label className={LABEL}>{label}{input}</label>;
  };
  /** Gắn nhà máy cho dòng container ngay trên phiếu → đọc lại xuất xứ / dữ liệu còn thiếu của dòng. */
  const onFactory = (line: FormLine, factoryId: string) => run(async () => {
    if (!factoryId || !line.id_chi_tiet_container) return;
    const info = await setContainerLineFactory(line.id_chi_tiet_container, factoryId);
    setLines((current) => current.map((item) => (sourceKeyOf(item) === info.key ? { ...item, ...sourceFields(info) } : item)));
    notify(t("whLineFactorySaved", { factory: info.ten_nha_may || factoryId }), "success");
  });

  /**
   * Trạng thái dữ liệu tem của dòng nguồn (người dùng chốt: lưu được phiếu là in được tem): đủ → dấu ✓ (dòng container); thiếu → nêu thiếu gì +
   * bổ sung ngay trên dòng (chọn mã SP; dòng container chọn nhà máy) khi có quyền receiptLineFix / sửa đơn.
   */
  const lineStatus = (line: FormLine) => {
    if (!line.missing || isIssue || slip?.trang_thai === "huy" || slip?.trang_thai === "da_xac_nhan") return null;
    if (!line.missing.length) {
      return line.id_chi_tiet_container ? <p className="mt-1 text-[13px] font-medium text-success-600 dark:text-success-400">✓ {t("whLineReady")}</p> : null;
    }
    const canFix = line.id_chi_tiet_container ? canFixContainer : canFixDomestic;
    return (
      <div className="mt-1.5 space-y-1.5 rounded-lg border border-warning-200 bg-warning-50/60 p-2 dark:border-warning-500/30 dark:bg-warning-500/10">
        <p className="text-[13px] text-warning-700 break-words dark:text-warning-300">{line.missing.map((key) => t(`whLineMissing_${key}`, { factory: line.factoryName || "" })).join(" · ")}</p>
        {!editable ? null : !canFix ? <p className="text-[13px] text-gray-500 dark:text-gray-400">{t("whLineFixNoRight")}</p> : (
          <>
            {line.missing.includes("ma_sp") && (
              <ProductCodeControl
                value={{ vtf_itemcode: line.vtf_itemcode, quy_cach: line.quy_cach }}
                // Hàng theo container: tên nhập kho = tên thú y (người dùng chốt 16/12/2026); đơn trong nước: tên bán hàng.
                nameKind={line.id_chi_tiet_container ? "quarantine" : "sales"}
                lineName={line.ten_hang || ""}
                source={line.id_chi_tiet_container ? { factoryName: line.factoryName, itemCode: line.itemCode } : undefined}
                canEdit={!busy}
                onConfirm={(choice) => (line.id_chi_tiet_container
                  ? confirmInternationalProductCode({ id_item_code: line.itemCodeId || undefined }, choice)
                  : confirmDomesticProductCode(line.id_chi_tiet_trong_nuoc as number, choice))}
                onSaved={() => refreshSourceInfo([line])}
              />
            )}
            {line.id_chi_tiet_container && (line.missing.includes("nha_may") || line.missing.includes("xuat_xu")) && (
              <select aria-label={t("whLineChooseFactory")} value={line.factoryId || ""} disabled={busy} onChange={(event) => void onFactory(line, event.target.value)} className={INPUT}>
                <option value="">{t("whLineChooseFactory")}</option>
                {factories.map((factory) => (
                  <option key={factory.id_nha_may} value={factory.id_nha_may}>
                    {factory.ten_nha_may}{factory.ma_nha_may ? ` · ${factory.ma_nha_may}` : ""} · {factory.quoc_gia || t("whLineNoCountry")}
                  </option>
                ))}
              </select>
            )}
          </>
        )}
      </div>
    );
  };

  const product = (line: FormLine, index: number) => (
    <div className="min-w-0">
      {/* Dòng 1: tên hàng (+ quy cách; tên gốc trên chứng từ xem khi rê chuột). Dòng 2 (người dùng chốt 21/11/2026): chỉ mã SKU — SKU đã có HĐ +
          container ở cuối; dòng chưa có SKU mới hiện container · HĐ. */}
      <p className="text-[15px] font-medium text-gray-900 break-words dark:text-white" title={line.name && line.ten_hang ? line.ten_hang : undefined}>
        <span className="mr-1 text-gray-400">{index + 1}.</span>{line.name || line.ten_hang || <span className="text-warning-600">{t("whSlipNoProductCode")}</span>}
        {line.quy_cach.length > 0 && <span className="ml-1 text-[13px] font-normal text-gray-500">({line.quy_cach.join(", ")})</span>}
      </p>
      {(line.sku || line.ma_container || line.ma_hop_dong) && (
        // SKU dài: chỉ xuống dòng sau dấu "/" (<wbr>), không cắt giữa mã (trước đây break-all làm rơi một ký tự xuống dòng).
        <p className="mt-0.5 break-words text-[13px] text-gray-500">
          {line.sku
            ? <span className="font-mono text-gray-600 dark:text-gray-300">{line.sku.split("/").map((part, index) => <Fragment key={index}>{index > 0 && <>/<wbr /></>}{part}</Fragment>)}</span>
            : [line.ma_container, line.ma_hop_dong && `${t("whSlipContract")} ${line.ma_hop_dong}`].filter(Boolean).join(" · ")}
        </p>
      )}
      {lineStatus(line)}
    </div>
  );
  const doc = (line: FormLine) => (
    <span>
      {line.id_chi_tiet_container && line.docCartons !== null ? (
        // Hàng theo container: LUÔN ghi rõ PKL − thùng lấy mẫu = thùng nhập kho (chưa ghi mẫu = 0) — người dùng chốt 21/11/2026.
        <span className="block text-balance text-[15px] font-semibold text-gray-900 dark:text-white">{t("whDueFormula", { doc: num(line.docCartons, 0), sample: num(line.sampled || 0, 0), due: num(Math.max(0, line.docCartons - (line.sampled || 0)), 0) })}</span>
      ) : <span className="block">{num(line.docCartons, 0)} {t("whSlipCartonsUnit")}</span>}
      {line.docKg !== null ? <span className="block">{num(line.docKg, 0)} kg</span> : null}
      {line.opened ? <span className="block font-medium text-gray-700 dark:text-gray-300">{t("whInspectionOpened", { count: line.opened })}</span> : null}{line.progress ? <span className="block text-gray-400">{t("whSlipProgress", { done: num(line.progress.done, 0), pending: num(line.progress.pending, 0), left: num(line.progress.left, 0) })}</span> : null}</span>
  );

  const BTN_PRIMARY = "min-h-9 rounded-lg bg-brand-500 px-5 py-2 text-[15px] font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50";
  // Việc còn thiếu (vd email kho sau khi đã hoàn thành): viền vàng — nổi hơn nút thường, không lấn nút chính.
  const BTN_WARN = "min-h-9 rounded-lg border border-warning-300 bg-warning-50 px-4 py-2 text-[15px] font-semibold text-warning-700 hover:bg-warning-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-warning-500/40 dark:bg-warning-500/10 dark:text-warning-300";
  const BTN_OUTLINE = "min-h-9 rounded-lg border border-brand-300 px-4 py-2 text-[15px] font-semibold text-brand-600 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-brand-500/40 dark:text-brand-300";
  // Huỷ / xoá yêu cầu: nút chữ đỏ, đứng riêng bên trái — ít dùng, tránh bấm nhầm cạnh nút chính.
  const BTN_DANGER = "min-h-9 rounded-lg px-3 py-2 text-[15px] font-medium text-error-600 hover:bg-error-50 disabled:opacity-50 dark:text-error-400 dark:hover:bg-error-500/10 mr-auto";
  const BTN_REMOVE = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-lg leading-none text-gray-400 hover:bg-error-50 hover:text-error-600 disabled:opacity-50 dark:hover:bg-error-500/10";
  const BTN_SMALL = "inline-flex min-h-8 items-center rounded-md border border-gray-200 px-2.5 py-1 text-[13px] font-medium text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]";
  const BTN_PLAIN = "min-h-9 rounded-lg border border-gray-200 px-4 py-2 text-[15px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300";

  return (
    <div className="fixed inset-0 z-99999 flex justify-end">
      <div className="absolute inset-0 bg-gray-900/40" onClick={() => void close()} />
      <div role="dialog" aria-modal="true" aria-label={slip ? slip.so_phieu : t("whNewRequestLabel")} className="relative flex h-full w-full flex-col bg-white shadow-xl dark:bg-gray-900 sm:max-w-3xl lg:max-w-6xl">
        {/* Đầu: danh sách yêu cầu của container / đơn, hoặc yêu cầu đang tạo / đang xem (có nút về danh sách) + thanh 3 bước. */}
        <div className="border-b border-gray-100 px-4 pb-3 pt-3 dark:border-gray-800 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {mode !== "list" && target && (
                <button type="button" onClick={() => void backToList()} disabled={busy} className="mb-1.5 inline-flex items-center gap-1 text-[15px] font-semibold text-brand-600 hover:underline disabled:opacity-50 dark:text-brand-300">
                  ‹ {t("whBackToList", { source: target.label })}
                </button>
              )}
              <p className={`text-[13px] font-semibold ${mode === "create" ? "text-brand-600 dark:text-brand-300" : "text-gray-500 dark:text-gray-400"}`}>
                {mode === "create" ? t("whNewRequestLabel") : t(isIssue ? "whIssueSlip" : "whSlipReceipt")}
              </p>
              <h3 className="mt-0.5 flex flex-wrap items-center gap-2">
                {slip ? (
                  <>
                    <span className="min-w-0 break-all text-base font-semibold text-gray-900 dark:text-white">{slip.so_phieu}</span>
                    <SlipStatusBadge status={slip.trang_thai} loai={slip.loai} />
                    <EmailSentBadge at={lastSent?.luc} by={lastSent?.ten_nguoi_gui} code={slip.so_phieu} status={slip.trang_thai} />
                  </>
                ) : code ? (
                  <span className="min-w-0 break-all text-base font-semibold text-gray-900 dark:text-white">{code}</span>
                ) : (
                  <>
                    <span className="min-w-0 break-words text-base font-semibold text-gray-900 dark:text-white">{target?.label || ""}</span>
                    {mode === "create" && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[13px] font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{t("whNotSaved")}</span>}
                  </>
                )}
              </h3>
              {/* Nhận diện yêu cầu: nhãn nhỏ Kho · NCC / Khách · HĐ · Cont (lấy từ dòng hàng — mở từ danh sách cũng đủ; container không còn ghi lẫn trong ghi chú). */}
              {slip && headerChips.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {headerChips.map(([label, value]) => (
                    <span key={label} title={`${label}: ${value}`} className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-md bg-gray-100 px-2 py-0.5 text-[13px] dark:bg-white/[0.06]">
                      <span className="shrink-0 text-gray-500 dark:text-gray-400">{label}</span>
                      <span className="min-w-0 truncate font-semibold text-gray-800 dark:text-gray-100">{value}</span>
                    </span>
                  ))}
                </div>
              )}
              {/* In phiếu (nhập 01-VT, xuất 02-VT) + In tem phụ (YCN có hàng container): ít dùng — người dùng chốt 08/12/2026 để nút nhỏ ở đầu bảng, không ở chân. */}
              {slip && slip.trang_thai !== "huy" && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => void openPage(() => fetchSlipPrintHtml(slip.so_phieu))} disabled={busy || printing || dirty} title={dirty ? t("whSlipSaveBeforePrint") : undefined} className={BTN_SMALL}>🖨 {t("whSlipPrint")}</button>
                  {slip.loai === "nhap" && hasContainerLines && (
                    <button type="button" onClick={() => void openPage(() => fetchSlipLabelsHtml(slip.so_phieu))} disabled={busy || printing || (slip.trang_thai === "cho_xac_nhan" && dirty)} title={slip.trang_thai === "cho_xac_nhan" && dirty ? t("whSlipSaveBeforePrint") : t("whSlipLabelsHint")} className={BTN_SMALL}>🏷 {t("whSlipLabels")}</button>
                  )}
                </div>
              )}
            </div>
            <button type="button" onClick={() => void close()} disabled={busy} aria-label={t("close")} className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xl leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">×</button>
          </div>

          {/* Node trạng thái (người dùng chốt 09/12/2026, components/common/ProcessSteps — cùng kiểu tạo YCX + quy trình bán hàng): điện thoại / tablet thanh ngang
              này; từ lg thanh dọc bên trái. Đang tạo chỉ có ①. */}
          {showNodes && <ProcessBar label={t("whNodesTitle")} steps={steps} selected={activeNode} onSelect={setNode} disabled={busy} mobileCols={3} className="mt-3 lg:hidden" />}
        </div>

        <div className="flex min-h-0 flex-1">
        {/* Thanh tiến trình dọc (từ lg, người dùng chốt 09/12/2026): bấm node nào thì nội dung bên phải đổi sang node đó. */}
        {showNodes && (
          <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-gray-100 bg-gray-50/70 px-3 py-4 dark:border-gray-800 dark:bg-white/[0.02] lg:block xl:w-72">
            <ProcessRail title={t("whNodesTitle")} steps={steps} selected={activeNode} onSelect={setNode} disabled={busy} />
          </aside>
        )}
        <div className="@container min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {loading ? (
            <p className="py-10 text-center text-[15px] text-gray-400">{t("whSlipLoading")}</p>
          ) : loadError ? (
            <p className="rounded-lg bg-error-50 px-3 py-2 text-[15px] text-error-700 dark:bg-error-500/10 dark:text-error-300">{loadError}</p>
          ) : mode === "list" ? (
            <>
              {/* Tiến độ nhập của container / đơn + nút tạo yêu cầu cho phần còn lại. */}
              <section className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {([
                    [isContainerSource ? "whProgressDocPkl" : "whProgressDoc", progress.doc, "text-gray-900 dark:text-white"],
                    ["whProgressDone", progress.done, "text-success-600 dark:text-success-400"],
                    ["whProgressPending", progress.pending, "text-warning-600 dark:text-warning-400"],
                    ["whProgressLeft", progress.left, "text-brand-600 dark:text-brand-300"],
                  ] as const).map(([key, value, tone]) => (
                    <div key={key} className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
                      <p className="text-[13px] text-gray-500 dark:text-gray-400">{t(key)}</p>
                      <p className={`text-base font-semibold tabular-nums ${tone}`}>{num(value, 0)} <span className="text-[13px] font-normal text-gray-400">{t("whSlipCartonsUnit")}</span></p>
                      {key === "whProgressDocPkl" && <p className="mt-0.5 text-[13px] font-medium text-gray-700 dark:text-gray-300">{t("whDueFormula", { doc: num(progress.doc, 0), sample: num(progress.sampled, 0), due: num(progress.doc - progress.sampled, 0) })}</p>}
                    </div>
                  ))}
                </div>
                {canEdit && (
                  <button type="button" onClick={startCreate} disabled={busy || remainingLines === 0} title={remainingLines === 0 ? t("whSlipAllReceived") : undefined} className="w-full rounded-lg bg-brand-500 px-4 py-2 text-[15px] font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
                    ＋ {t("whTabCreate")}{remainingLines === 0 ? ` — ${t("whSlipAllReceived")}` : ""}
                  </button>
                )}
                {unallocated > 0 && <p className="text-[13px] font-medium text-warning-700 dark:text-warning-400">{t("whUnallocatedLines", { count: unallocated })}</p>}
                {(source?.ban_tren_bien?.length ?? 0) > 0 && <p className="break-words text-[13px] font-medium text-gray-600 dark:text-gray-300">{t("whSoldAtSeaPartial", { codes: (source?.ban_tren_bien || []).join(", ") })}</p>}
              </section>
              {requests.length === 0 ? (
                <p className="rounded-lg border border-dashed border-gray-200 px-4 py-8 text-center text-[15px] text-gray-500 dark:border-gray-700">{t("whListEmpty")}</p>
              ) : (
                <section>
                  <h4 className="mb-2 text-[15px] font-semibold text-gray-800 dark:text-white">{t("whListTitle", { count: requests.length })}</h4>
                  <div className="space-y-2">
                    {requests.map((item) => (
                      <button key={item.so_phieu} type="button" onClick={() => openRequest(item.so_phieu)} disabled={busy} className="group flex w-full min-w-0 items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/30 dark:border-gray-700 dark:bg-gray-900 dark:hover:bg-brand-500/5">
                        <div className="min-w-0">
                          <p className="break-all text-[15px] font-semibold text-gray-900 dark:text-white">{item.so_phieu}</p>
                          <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">{[item.ten_kho, `${num(item.so_thung, 0)} ${t("whSlipCartonsUnit")}`, formatViDateTime(item.ngay_tao)].filter(Boolean).join(" · ")}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <SlipStatusBadge status={item.trang_thai} />
                          <span className="text-xl leading-none text-gray-300 group-hover:text-brand-500" aria-hidden="true">›</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : (
            <>
              {slip?.trang_thai === "da_xac_nhan" && (
                <p className="rounded-lg bg-success-50 px-3 py-2 text-[13px] text-success-700 dark:bg-success-500/10 dark:text-success-300">
                  {t("whSlipConfirmedNote", { user: slip.nguoi_xac_nhan || "—", time: slip.ngay_xac_nhan ? formatViDateTime(slip.ngay_xac_nhan) : "—" })}
                </p>
              )}
              {slip?.trang_thai === "huy" && (
                <p className="rounded-lg bg-gray-100 px-3 py-2 text-[13px] text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">
                  {t("whSlipCancelledNote", { user: slip.nguoi_huy || "—" })}{slip.ly_do_huy ? ` — ${slip.ly_do_huy}` : ""}
                </p>
              )}
              {sourceDone ? (
                <p className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-[15px] text-gray-500 dark:border-gray-700">{t("whSlipAllReceived")}</p>
              ) : (
                <>
                  {!slip && !canEdit && <p className="rounded-lg bg-gray-50 px-3 py-2 text-[13px] text-gray-500 dark:bg-white/[0.03]">{t("whSlipNoEditRight")}</p>}
                  {/* Node ①: kho · ghi chú · chuyến xe + dòng hàng. */}
                  {inNode(1) && (<>
                  {/* Một khối "Kho & xe vận chuyển" (người dùng chốt 09/12/2026 — ô bắt buộc lên trước, gọn để bảng Dòng hàng — việc chính — lên cao):
                      hàng chính Kho · Biển số · Nhà xe; "＋ Thông tin tài xế (nếu có)" thu gọn; ghi chú. YCX: thêm Khách · Số PO (chỉ xem) phía trên. */}
                  <section className={`@container space-y-3 ${BLOCK}`}>
                    <h4 className={BLOCK_TITLE}>{t("whKhoXeTitle")}</h4>
                    {isIssue && slip && (
                      <div className="grid grid-cols-1 gap-3 text-[15px] @xs:grid-cols-2">
                        {([["whSlipCustomer", slip.ten_khach_hang], ["whIssuePo", slip.so_don_hang]] as const).map(([key, value]) => (
                          <div key={key} className="min-w-0">
                            <p className={LABEL}>{t(key)}</p>
                            {/* Số PO / số HĐ bán: có quyền xem đơn bán thì là link (không phải đơn bán thì trang bán hàng tự báo không tìm thấy). */}
                            {key === "whIssuePo" && value && can("salesOrders", "view")
                              ? <Link href={salesOrderPath(value)} title={t("whIssueOpenSalesOrder", { code: value })} className="mt-0.5 inline-block break-all font-semibold text-brand-600 hover:underline dark:text-brand-300">{value}</Link>
                              : <p className="mt-0.5 break-words text-gray-900 dark:text-white">{value || "—"}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                    <VehicleFields suggestions={tripSuggestions} value={header.trip} readOnly={!editable} disabled={busy}
                      onChange={(patch) => setHead({ trip: { ...header.trip, ...patch } })} labelClass={LABEL} inputClass={INPUT}
                      lead={slip ? (
                        // Yêu cầu đã tạo không đổi kho (BE 409 WAREHOUSE_CHANGE_UNSUPPORTED) → chữ, không ô chọn khoá.
                        <div className={`min-w-0 ${LABEL}`}>{t("whSlipWarehouse")}<span className="mt-1 block break-words text-[15px] font-semibold text-gray-900 dark:text-white">{isSample ? t("whSampleWarehouse") : slip.ten_kho || slip.id_kho || "—"}</span></div>
                      ) : (
                        <label className={`min-w-0 ${LABEL}`}>{t("whSlipWarehouse")}<span className="text-error-500"> *</span>
                          <select value={header.id_kho} disabled={!editable || busy} onChange={(event) => setHead({ id_kho: event.target.value })} className={`mt-1 ${INPUT}`}>
                            <option value="">{t("whSlipChooseWarehouse")}</option>
                            {warehouses.map((row) => <option key={row.id_kho} value={row.id_kho}>{row.ten_kho}</option>)}
                          </select>
                        </label>
                      )} />
                    {noteField}
                  </section>

                  <section>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="text-[15px] font-semibold text-gray-800 dark:text-white">{t("whSlipLines", { count: lines.length })}</h4>
                      <p className="text-[13px] text-gray-500">{t(isIssue ? "whIssueTotals" : "whSlipTotalsReceived", { cartons: num(totals.cartons, 0), documentCartons: !isIssue && documentCartons > 0 ? `/${num(documentCartons, 0)}` : "", kg: num(totals.kg, 0) })}</p>
                    </div>
                    {/* Tiến độ so với chứng từ (PKL − mẫu) của các dòng trong yêu cầu: % thùng của yêu cầu này. */}
                    {!isIssue && documentCartons > 0 && (
                      <div className="mb-3 flex items-center gap-2">
                        <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                          <div className="h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${Math.min(100, (totals.cartons / documentCartons) * 100)}%` }} />
                        </div>
                        <span className="shrink-0 text-[13px] font-semibold tabular-nums text-gray-600 dark:text-gray-300">{Math.round((totals.cartons / documentCartons) * 100)}%</span>
                      </div>
                    )}
                    <div className="space-y-3 @3xl:hidden">
                      {lines.map((line, index) => (
                        <div key={line.key} className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                          {product(line, index)}
                          {!isIssue && <p className="mt-1.5 text-[13px] text-gray-500">{t("whSlipByDocument")}: {doc(line)}</p>}
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            {numberField(line, "so_thung", t("whSlipCartons"))}
                            {/* Yêu cầu xuất chỉ thùng (kho quản lý bằng thùng, không lưu kg). */}
                            {!isIssue && numberField(line, "so_kg", t("whSlipKg"))}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="hidden overflow-x-auto rounded-xl border border-gray-200 custom-scrollbar dark:border-gray-700 @3xl:block">
                      <table className={`w-full text-[15px] ${isIssue ? "min-w-[480px]" : "min-w-[700px]"}`}>
                        <thead className="bg-gray-50 text-[13px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                          <tr>
                            <th className="px-3 py-2 text-left font-medium">{t("whSlipProduct")}</th>
                            {!isIssue && <th className="px-2 py-2 text-left font-medium">{t("whSlipByDocument")}</th>}
                            <th className="w-24 px-2 py-2 text-left font-medium">{t("whSlipCartons")}</th>
                            {!isIssue && <th className="w-28 px-2 py-2 text-left font-medium">{t("whSlipKg")}</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                          {lines.map((line, index) => (
                            <tr key={line.key}>
                              <td className="px-3 py-2 align-top">{product(line, index)}</td>
                              {!isIssue && <td className="px-2 py-2 align-top text-[13px] text-gray-600 dark:text-gray-300">{doc(line)}</td>}
                              <td className="px-2 py-2 align-top">{numberField(line, "so_thung", t("whSlipCartons"), true)}</td>
                              {!isIssue && <td className="px-2 py-2 align-top">{numberField(line, "so_kg", t("whSlipKg"), true)}</td>}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  </>)}

                  {/* Node ②: soạn + gửi email cho kho ngay trong node; gửi xong tự sang ③. */}
                  {showNodes && activeNode === 2 && slip && (
                    <section className="space-y-3">
                      {/* Trạng thái bước email: đã gửi (xanh) · còn thiếu — đã hoàn thành mà chưa gửi (vàng) · không cần gửi (-KHAC-) · chưa gửi (xám). */}
                      <p className={`rounded-lg px-3 py-2 text-[13px] ${lastSent
                        ? "bg-blue-light-50 text-blue-light-700 dark:bg-blue-light-500/10 dark:text-blue-light-300"
                        : emailMissing ? "border border-warning-200 bg-warning-50 font-medium text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300"
                          : "bg-gray-50 text-gray-600 dark:bg-white/[0.03] dark:text-gray-300"}`}>
                        {lastSent
                          ? `✉ ${t("whEmailSentAt", { time: formatViDateTime(lastSent.luc), user: lastSent.ten_nguoi_gui || "—" })}${(slip.email_kho?.length || 0) > 1 ? ` · ${t("whEmailSentTimes", { count: slip.email_kho?.length || 0 })}` : ""}`
                          : emailMissing ? t("whNodeEmailMissingHint") : !emailNeeded ? t("whNodeEmailNotNeededHint") : t("whNodeEmailHint")}
                      </p>
                      {!canEdit ? null : dirty ? (
                        <p className="rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-[13px] font-medium text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300">{t("whEmailSaveFirst")}</p>
                      ) : (
                        <SlipEmailDialog key={slip.so_phieu} code={slip.so_phieu} inline sendLabel={lastSent ? t("whEmailResend") : undefined} onSent={onEmailSent} />
                      )}
                    </section>
                  )}

                  {/* Node ③ — File xác nhận nhập / xuất thành công (người dùng chốt 08/12/2026: có file là hoàn thành). Có thanh node: ô lớn chọn / kéo thả file.
                      Đang chờ mà chưa có file: viền vàng. */}
                  {(slip || canEdit) && inNode(3) && (
                    <section className={`rounded-xl border p-3 ${needFiles ? "border-warning-300 bg-warning-50/40 dark:border-warning-500/40 dark:bg-warning-500/5" : "border-gray-200 dark:border-gray-700"}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-[15px] font-semibold text-gray-800 dark:text-white">{t(isIssue ? "whSlipFilesIssue" : "whSlipFiles")}</h4>
                        {!showNodes && (canManageAttachments || (!slip && canEdit)) && <label className={`cursor-pointer ${BTN_SMALL}`}>
                          + {t("whSlipChooseFiles")}
                          <input type="file" multiple className="hidden" disabled={busy} onChange={(event) => { onPickFiles(event.target.files); event.currentTarget.value = ""; }} />
                        </label>}
                      </div>
                      {showNodes && canManageAttachments && slip && (
                        <label
                          onDragOver={(event) => { event.preventDefault(); if (!dragging) setDragging(true); }}
                          onDragLeave={() => setDragging(false)}
                          onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy) onPickFiles(event.dataTransfer.files); }}
                          className={`mt-2 flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-3 py-4 text-center transition ${dragging
                            ? "border-brand-400 bg-brand-50 dark:border-brand-500/60 dark:bg-brand-500/10"
                            : "border-gray-300 hover:border-brand-300 hover:bg-brand-50/40 dark:border-gray-600 dark:hover:bg-brand-500/5"}`}>
                          <span className="text-[15px] font-semibold text-brand-600 dark:text-brand-300">⬆ {t("whDropFiles")}</span>
                          <span className="text-[13px] text-gray-500 dark:text-gray-400">{t(slip.trang_thai === "da_xac_nhan" ? "whDropFilesMore" : "whDropFilesHint")}</span>
                          <input type="file" multiple className="sr-only" disabled={busy} onChange={(event) => { onPickFiles(event.target.files); event.currentTarget.value = ""; }} />
                        </label>
                      )}
                      {!slip ? (
                        pendingFiles.length === 0 ? null : (
                          <ul className="mt-2 space-y-1">
                            {pendingFiles.map((file) => <li key={`${file.name}-${file.size}`} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                              <span className="min-w-0 truncate text-gray-700 dark:text-gray-200">{file.name}</span>
                              <button type="button" onClick={() => setPendingFiles((current) => current.filter((item) => item !== file))} disabled={busy} aria-label={`${t("whSlipFileDelete")} ${file.name}`} title={t("whSlipFileDelete")} className={BTN_REMOVE}>×</button>
                            </li>)}
                          </ul>
                        )
                      ) : attachments.length === 0 ? (
                        needFiles && !(showNodes && canManageAttachments) ? <p className="mt-2 text-[13px] font-medium text-warning-700 dark:text-warning-300">{t(isIssue ? "whFilesRequiredHintIssue" : "whFilesRequiredHint")}</p> : null
                      ) : (
                        <ul className="mt-2 space-y-1">
                          {attachments.map((file) => <li key={file.fileId} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${fileKindOf(file) === "phieu_ky" ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "bg-gray-100 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300"}`}>{t(fileKindOf(file) === "phieu_ky" ? "whFileSigned" : "whFileEvidence")}</span>
                              <a href={file.fileUrl} target="_blank" rel="noreferrer" className="min-w-0 truncate text-brand-600 hover:underline dark:text-brand-300">{file.fileName}</a>
                            </span>
                            {canManageAttachments && <button type="button" onClick={() => void onDeleteAttachment(file)} aria-label={`${t("whSlipFileDelete")} ${file.fileName}`} title={t("whSlipFileDelete")} className={BTN_REMOVE}>×</button>}
                          </li>)}
                        </ul>
                      )}
                      {slip && uploads.some((row) => row.code === slip.so_phieu) && (
                        <ul className="mt-2 space-y-1.5" aria-live="polite">
                          {uploads.filter((row) => row.code === slip.so_phieu).map((row) => {
                            const percent = row.size > 0 ? Math.min(100, Math.round((row.loaded / row.size) * 100)) : 0;
                            return (
                              <li key={row.id} className="text-[13px]">
                                <div className="flex min-w-0 items-center justify-between gap-2">
                                  <span className="min-w-0 truncate text-gray-700 dark:text-gray-200" title={row.name}>{row.name}</span>
                                  <span className={`shrink-0 font-medium ${row.failed ? "text-error-600 dark:text-error-400" : "text-gray-500"}`} title={row.failed}>{row.failed ? t("whUploadFailedShort") : `${percent}%`}</span>
                                </div>
                                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                                  <div className={`h-full rounded-full transition-[width] ${row.failed ? "bg-error-500" : "bg-brand-500"}`} style={{ width: `${row.failed ? 100 : percent}%` }} />
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {missingSigned && (
                        <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px] font-medium text-warning-700 dark:text-warning-300">
                          {t("whSignedMissing")}
                          {canManageAttachments && <button type="button" onClick={() => void onCreateSigned()} disabled={busy} className={BTN_SMALL}>{t("whSignedCreate")}</button>}
                        </p>
                      )}
                    </section>
                  )}

                  {/* Lịch sử yêu cầu (người dùng chốt 09/12/2026): gom tạo · sửa · gửi email kho · xác nhận / huỷ một chỗ ở cuối — nhìn một lần là đủ. */}
                  {slip && history.length > 0 && (
                    <section className="rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-white/[0.03]">
                      <h4 className="text-[13px] font-semibold text-gray-500 dark:text-gray-400">{t("whSlipHistory")}</h4>
                      <dl className="mt-1.5 space-y-1">
                        {history.map(([label, value]) => (
                          <div key={label} className="flex flex-col gap-x-3 text-[13px] @md:flex-row">
                            <dt className="shrink-0 text-gray-500 dark:text-gray-400 @md:w-32">{label}</dt>
                            <dd className="min-w-0 break-words text-gray-800 dark:text-gray-200">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </div>
        </div>

        {/* Chân: nút chính đổi theo bước — Tạo yêu cầu (+ Tạo & xác nhận khi đã chọn file) → Xác nhận nhập kho. In phiếu / In tem phụ ít dùng → nút nhỏ ở đầu bảng. */}
        <div className="flex flex-row flex-wrap items-center justify-end gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          {slip?.trang_thai === "huy" && canEdit && <button type="button" onClick={() => void onDeleteSlip()} disabled={busy} className={BTN_DANGER}>{t("whSlipDeleteAction")}</button>}
          {slip?.trang_thai === "cho_xac_nhan" && canEdit && <button type="button" onClick={() => void onCancelSlip()} disabled={busy} className={BTN_DANGER}>{t("whSlipCancelAction")}</button>}
          {/* Đang tạo: tổng sẽ tạo + ô bắt buộc còn thiếu (người dùng thấy trước khi bấm, không phải bấm rồi mới bị báo). */}
          {mode === "create" && !loading && !loadError && !sourceDone && editable && (
            <p className="mr-auto w-full min-w-0 text-[13px] sm:w-auto">
              <span className="font-semibold text-gray-800 dark:text-gray-100">{t("whFooterTotals", { lines: lines.filter((line) => Number(line.so_thung) > 0).length, cartons: num(totals.cartons, 0), kg: num(totals.kg, 0) })}</span>
              {missingToCreate.length > 0 && <span className="block text-warning-700 dark:text-warning-400">{t("whFooterMissing", { fields: missingToCreate.join(" · ") })}</span>}
            </p>
          )}
          <button type="button" onClick={() => void close()} disabled={busy} className={BTN_PLAIN}>{t("close")}</button>

          {mode === "create" && !loading && !loadError && !sourceDone && editable && (
            // Một nút: có file đã chọn thì tạo xong tự tải lên + xác nhận (có file là thành công — người dùng chốt 08/12/2026).
            <button type="button" onClick={() => void onCreate()} disabled={busy} className={BTN_PRIMARY}>{busy ? t("saving") : t("whCreateAction")}</button>
          )}

          {/* Email kho gửi ở node ② (soạn ngay trong node) — không còn nút ở chân. */}
          {slip?.trang_thai === "cho_xac_nhan" && editable && (
            <>
              {dirty && <button type="button" onClick={() => void onSave()} disabled={busy} className={BTN_PRIMARY}>{busy ? t("saving") : t("save")}</button>}
              {inNode(3) && autoConfirming && <span className="text-[13px] text-gray-500 dark:text-gray-400">{t("whAutoConfirmPending")}</span>}
              {/* Thường không cần bấm: có file lên là tự xác nhận. Nút chỉ hiện khi đã có file mà chưa xác nhận (vd lần tự xác nhận trước bị lỗi). */}
              {inNode(3) && !needFiles && !autoConfirming && <button type="button" onClick={() => void onConfirm()} disabled={busy} className={BTN_PRIMARY}>{t(isIssue ? "whIssueConfirmAction" : "whSlipConfirmAction")}</button>}
            </>
          )}
          {/* Bước kế (người dùng chốt 09/12/2026): đang xử lý → "Tiếp: …"; đã hoàn thành mà còn thiếu email kho → "Gửi email kho (còn thiếu)" (email là một bước của
              quy trình); đã đủ → chỉ "Xem file xác nhận ›" (không còn bước cũ để bấm nhầm). */}
          {showNodes && slip && !dirty && confirmed && emailMissing && canEdit && activeNode !== 2 && (
            <button type="button" onClick={() => setNode(2)} disabled={busy} className={BTN_WARN}>✉ {t("whNodeSendMissing")} ›</button>
          )}
          {showNodes && slip && activeNode < 3 && !dirty && (confirmed
            ? <button type="button" onClick={() => setNode(3)} disabled={busy} className={BTN_OUTLINE}>{t("whNodeViewFiles")} ›</button>
            : <button type="button" onClick={() => setNode(activeNode === 1 && emailNeeded ? 2 : 3)} disabled={busy} className={BTN_OUTLINE}>{t("whNodeNext", { step: t(activeNode === 1 && emailNeeded ? "whNode2" : "whNode3") })} ›</button>)}
        </div>
      </div>
    </div>
  );
}
