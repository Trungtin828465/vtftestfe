"use client";

import ContractDocuments from "@/components/contract/ContractDocuments";
import { useLanguage } from "@/context/LanguageContext";
import { removeDomesticDocument, uploadDomesticDocuments, type DomesticPurchaseFile } from "@/services/domesticPurchaseApi";

/**
 * Chứng từ đơn mua trong nước: một thư mục Drive / hợp đồng (GOOGLE_DRIVE_MUA_TRONG_NUOC_ID), mọi file để chung — khung dùng chung
 * components/contract/ContractDocuments. File hợp đồng đã ký (upload ở DomesticContractPanel) có nhãn riêng; xoá nó thì đơn sửa lại được.
 * canEdit = false (chỉ xem / đơn đã huỷ / đang sửa đơn): ẩn upload, xoá.
 */
export default function DomesticDocuments({ orderCode, files, folderUrl, canEdit, onChanged }: {
  orderCode: string;
  files: DomesticPurchaseFile[];
  folderUrl: string | null;
  canEdit: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useLanguage();
  return (
    <ContractDocuments
      orderCode={orderCode}
      files={files}
      folderUrl={folderUrl}
      canEdit={canEdit}
      onChanged={onChanged}
      upload={(selected, onProgress, hooks) => uploadDomesticDocuments(orderCode, selected, onProgress, hooks)}
      remove={(fileId) => removeDomesticDocument(orderCode, fileId)}
      signedRemoveMessage={(file) => t("dpRemoveSignedContractMessage", { file })}
      hint={t("dpDocumentsHint")}
    />
  );
}
