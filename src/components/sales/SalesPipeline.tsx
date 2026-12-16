"use client";

import { useLanguage } from "@/context/LanguageContext";
import { ProcessBar, ProcessRail, type ProcessStep } from "@/components/common/ProcessSteps";
import type { SalesOrderDetail, SalesPipelineNode } from "@/services/salesApi";

/**
 * Node mặc định khi mở đơn: node CHƯA XONG ĐẦU TIÊN theo thứ tự 0 → 5 (người dùng chốt 09/12/2026 — node 1 chưa xong thì mở node 1, không nhảy sang node 2 vì
 * node 1 "làm sau được"); bỏ qua node không áp dụng; xong hết → node cuối.
 */
export const defaultStage = (nodes: SalesPipelineNode[]): SalesPipelineNode["key"] =>
  (nodes.find((node) => !node.na && !node.done) || nodes[nodes.length - 1])?.key ?? "gio_hang";

/** Node kế tiếp (bỏ qua node không áp dụng) — nút "Tiếp: …" dưới panel. */
export const nextStage = (nodes: SalesPipelineNode[], key: SalesPipelineNode["key"]): SalesPipelineNode | null => {
  const index = nodes.findIndex((node) => node.key === key);
  return nodes.slice(index + 1).find((node) => !node.na) || null;
};

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Thanh ngang (màn hẹp) kèm dòng "Quy trình bán hàng · x/6 node" như bộ đếm của thanh dọc (người dùng chốt 09/12/2026: ghi rõ quy trình có 6 node, giao hàng
 * cũng là một node — không áp dụng thì tính là xong).
 */
function CountedBar({ steps, selected, onSelect, className, t }: {
  steps: ProcessStep<SalesPipelineNode["key"]>[];
  selected: SalesPipelineNode["key"];
  onSelect: (key: SalesPipelineNode["key"]) => void;
  className: string;
  t: Translate;
}) {
  const done = steps.filter((step) => step.status === "done" || step.status === "na").length;
  return (
    <div className={className}>
      <p className="mb-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400">{t("slProcess")} · {done}/{steps.length} {t("slNodeUnit")}</p>
      <ProcessBar label={t("slProcess")} steps={steps} selected={selected} onSelect={onSelect} />
    </div>
  );
}
/**
 * Node BE (`quy_trinh`) → node trạng thái chung (ProcessSteps): xong xanh lá · CHƯA XONG ĐỎ · không áp dụng mờ. Người dùng chốt 15/12/2026: mỗi node CHỈ hiện
 * nhãn (vòng số + tên) — bỏ dòng trạng thái, "Phụ trách", tóm tắt, nhãn "Cần làm" cho gọn; chi tiết xem trong khung node bên phải.
 */
const salesSteps = (detail: SalesOrderDetail, t: Translate): ProcessStep<SalesPipelineNode["key"]>[] => {
  // Các bước KHÔNG phụ thuộc nhau (mỗi node là việc của một bộ phận riêng). Người dùng chốt 09/12/2026: node nào chưa làm cứ hiện ĐỎ + "Cần làm" — kể cả node
  // "làm sau được" (hợp đồng / VAT) hay tuỳ chọn; không còn phân biệt xanh dương / xám cho node chưa xong.
  return detail.quy_trinh.map((node, index) => ({
    key: node.key,
    label: t(`slNode_${node.key}`),
    marker: index,
    status: node.na ? "na" : node.done ? "done" : "late",
  }));
};

/**
 * Các node của đơn ĐANG TẠO (chưa lưu, chưa có `quy_trinh` từ BE) — cùng danh sách / cờ với BE utils/salesOrder.salesPipeline (sửa BE thì sửa cả đây):
 * người dùng chốt 09/12/2026 (DEPLOY.md 8.83, bỏ hoá đơn nháp): trong kho 0 giỏ hàng → 1 đơn đặt hàng / hợp đồng → 2 YCX / UNC / giữ xe → 3 xuất kho →
 * 4 giao hàng (nếu có) → 5 VAT; trên biển 0 giỏ hàng → 1 đơn đặt hàng / hợp đồng → 2 UNC → 3 VAT.
 */
export const draftPipelineNodes = (atSea: boolean): SalesPipelineNode[] => (atSea
  ? [
    { key: "gio_hang", done: false },
    { key: "hop_dong", done: false, deferrable: true },
    { key: "nhan_tien", done: false },
    { key: "hoa_don_vat", done: false, deferrable: true },
  ]
  : [
    { key: "gio_hang", done: false },
    { key: "hop_dong", done: false, deferrable: true },
    { key: "ycx", done: false },
    { key: "xuat_kho", done: false },
    { key: "giao_hang", done: false },
    { key: "hoa_don_vat", done: false, deferrable: true },
  ]);

/**
 * Thanh node lúc TẠO đơn (người dùng chốt 09/12/2026 — như form tạo YCX): hiện đủ quy trình để biết đơn còn những giai đoạn nào; giỏ hàng = bước đang làm, các
 * bước sau khoá. Chỉ nhãn node (người dùng chốt 15/12/2026).
 */
export function SalesDraftPipeline({ atSea, variant = "bar", className = "" }: {
  atSea: boolean;
  variant?: "bar" | "rail";
  className?: string;
}) {
  const { t } = useLanguage();
  // Chỉ nhãn node (người dùng chốt 15/12/2026): giỏ hàng = bước đang làm, các bước sau khoá.
  const steps: ProcessStep<SalesPipelineNode["key"]>[] = draftPipelineNodes(atSea).map((node, index) => (node.key === "gio_hang"
    ? { key: node.key, label: t(`slNode_${node.key}`), marker: index, status: "current" }
    : { key: node.key, label: t(`slNode_${node.key}`), marker: index, status: "todo", disabled: true }));
  const noop = () => {};
  return variant === "rail"
    ? <ProcessRail title={t("slProcess")} steps={steps} selected="gio_hang" onSelect={noop} unit={t("slNodeUnit")} className={className} compact />
    : <CountedBar steps={steps} selected="gio_hang" onSelect={noop} className={className} t={t} />;
}

/**
 * Các node quy trình bán hàng (BE utils/salesOrder.salesPipeline — người dùng chốt 07/12/2026): giỏ hàng → 1 hợp đồng / đơn đặt hàng ký → 2 YCX + giữ
 * xe → 3 hoá đơn nháp (tuỳ chọn) → 4 xuất kho thành công → 5 giao hàng thành công (kèm biên bản) → 6 hoá đơn VAT. Thứ tự theo BE trả về. Mỗi node là nút: bấm để
 * xem / thao tác giai đoạn đó (SalesStagePanel). Cùng kiểu node trạng thái với YCN / YCX (người dùng chốt 09/12/2026): `variant="bar"` thanh ngang (màn hẹp),
 * `variant="rail"` thanh dọc bên trái panel (từ lg) có dòng trạng thái + tóm tắt từng node.
 */
export default function SalesPipeline({ detail, selected, onSelect, variant = "bar", className = "" }: {
  detail: SalesOrderDetail;
  selected: SalesPipelineNode["key"];
  onSelect: (key: SalesPipelineNode["key"]) => void;
  variant?: "bar" | "rail";
  className?: string;
}) {
  const { t } = useLanguage();
  const steps = salesSteps(detail, t);
  return variant === "rail"
    ? <ProcessRail title={t("slProcess")} steps={steps} selected={selected} onSelect={onSelect} unit={t("slNodeUnit")} className={className} compact />
    : <CountedBar steps={steps} selected={selected} onSelect={onSelect} className={className} t={t} />;
}
