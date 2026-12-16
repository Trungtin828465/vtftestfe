"use client";

import { useLanguage } from "@/context/LanguageContext";
import type { SalesOrderDetail } from "@/services/salesApi";
import { usePreviewClick } from "@/components/common/FilePreviewProvider";

/**
 * "Chứng từ theo node" trong bảng trượt Xem tất cả (bản vẽ S10 người dùng duyệt 12/12/2026): mỗi node có chứng từ một dòng — bản ký (node giấy tờ) · UNC
 * (node YCX / nhận tiền) · file xác nhận của kho (node xuất kho, từ YCX — BE DEPLOY.md 8.104) · biên bản giao nhận · hoá đơn VAT. Số đầu dòng = số node trên thanh.
 * Node không áp dụng (xe người mua) bỏ qua. Chỉ xem; upload / xoá vẫn ở danh sách file bên dưới (ContractDocuments).
 */
const NODE_KIND: Record<string, { label: string; kind?: string }> = {
  hop_dong: { label: "slDocsSigned", kind: "hop_dong_ky" },
  ycx: { label: "slDocsUnc", kind: "unc" },
  nhan_tien: { label: "slDocsUnc", kind: "unc" },
  xuat_kho: { label: "slDocsWarehouse" },
  giao_hang: { label: "slDocsDeliveryNote", kind: "bien_ban_giao_nhan" },
  hoa_don_vat: { label: "slDocsVat", kind: "hoa_don_vat" },
};

const LINK = "min-w-0 break-all font-medium text-brand-600 hover:underline dark:text-brand-300";

export default function SalesDocsByNode({ detail }: { detail: SalesOrderDetail }) {
  const { t } = useLanguage();
  const previewClick = usePreviewClick();
  const rows = detail.quy_trinh
    .map((node, index) => ({ node, index, meta: NODE_KIND[node.key] }))
    .filter((row) => row.meta && !row.node.na);
  const warehouseFiles = () => {
    const issues = detail.yeu_cau_xuat.filter((issue) => issue.trang_thai !== "huy");
    if (!issues.length) return <span className="text-gray-400">{t("slDocsNone")}</span>;
    const withFiles = issues.filter((issue) => issue.tep?.length);
    const without = issues.filter((issue) => !issue.tep?.length).map((issue) => issue.so_phieu);
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {withFiles.map((issue) => {
          const last = issue.tep![issue.tep!.length - 1];
          return (
            <a key={issue.so_phieu} href={last.fileUrl || undefined} onClick={previewClick(issue.tep!, issue.tep!.length - 1)} target="_blank" rel="noreferrer" title={issue.tep!.map((file) => file.fileName).filter(Boolean).join("\n")} className={LINK}>
              {t("slDocsIssueFiles", { code: issue.so_phieu, count: issue.tep!.length })}
            </a>
          );
        })}
        {without.length > 0 && <span className="text-xs text-gray-400">{t("slDocsIssueNoFiles", { codes: without.join(", ") })}</span>}
      </span>
    );
  };
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02] sm:p-5">
      <h2 className="text-sm font-bold text-gray-900 dark:text-white">{t("slDocsByNode")}</h2>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[13rem_minmax(0,1fr)]">
        {rows.map(({ node, index, meta }) => {
          const files = meta.kind ? detail.chung_tu.filter((file) => file.loai === meta.kind) : [];
          return (
            <div key={node.key} className="contents">
              <dt className="text-xs font-semibold text-gray-500 sm:pt-0.5">{index} · {t(meta.label)}</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                {node.key === "xuat_kho" ? warehouseFiles()
                  : files.length ? files.map((file) => (
                    <a key={file.fileId} href={file.fileUrl} onClick={previewClick(files, files.indexOf(file))} target="_blank" rel="noreferrer" title={file.fileName} className={LINK}>{file.fileName}</a>
                  )) : <span className="text-gray-400">{t("slDocsNone")}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
