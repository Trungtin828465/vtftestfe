"use client";

import ContractPanel from "@/components/contract/ContractPanel";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { downloadDomesticContract, uploadDomesticDocuments, type DomesticPurchaseDetail } from "@/services/domesticPurchaseApi";

/**
 * Hợp đồng mua của đơn trong nước (người dùng chốt 03/12/2026) — khung dùng chung components/contract/ContractPanel: tải Word (BE /contract — cần
 * đủ thông tin, quyền sửa đơn + xem tiền hàng + liên hệ NCC) → sửa điều khoản, ký → upload bản ký. Đã ký: đơn khoá sửa (trừ hoá đơn VAT).
 * Tạo từ mẫu là tuỳ chọn (người dùng chốt 04/12/2026): hợp đồng do nhà cung cấp soạn thì chỉ upload bản ký — optionalTemplate.
 */
export default function DomesticContractPanel({ detail, canEdit, onChanged }: {
  detail: DomesticPurchaseDetail;
  canEdit: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const missing = detail.hop_dong?.thieu || [];
  const missingText = missing.map((item) => (item.code === "dong_kg_gia"
    ? t("dpContractMissing_dong_kg_gia", { lines: (item.lines || []).join(", ") })
    : t(`dpContractMissing_${item.code}`)));
  const supplierGap = missing.some((item) => item.code.startsWith("ncc_"));
  return (
    <ContractPanel
      orderCode={detail.ma_hop_dong}
      title={t("dpContract")}
      cancelled={detail.is_deleted}
      signed={Boolean(detail.hop_dong?.da_ky ?? detail.da_ky_hop_dong)}
      files={detail.chung_tu}
      missingText={missingText}
      fixLink={supplierGap ? { href: "/master-data?catalog=suppliers", label: t("dpSellerFix") } : null}
      canEdit={canEdit}
      canDownload={canEdit && can("purchaseAmounts") && can("supplierContact")}
      noPermissionText={t("dpContractNoPermission")}
      steps={t("dpContractStepsOptional")}
      optionalTemplate
      downloadLabel={t("dpContractFromTemplate")}
      signedNote={t("dpContractSignedNote")}
      uploadedMessage={t("dpContractSignedUploaded")}
      download={() => downloadDomesticContract(detail.ma_hop_dong)}
      upload={(files, onProgress, hooks) => uploadDomesticDocuments(detail.ma_hop_dong, files, onProgress, hooks)}
      onChanged={onChanged}
    />
  );
}
