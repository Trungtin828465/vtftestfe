// Loại nhà cung cấp (nha_cung_cap.loai_ncc, BE sql/migrations/nang_cap_db_host.sql phần A.2 — CHECK ở DB):
// quoc_te = NCC nước ngoài (ô chọn nhà máy chỉ hiện nhà máy của họ), trung_gian = trader (ô chọn hiện mọi nhà máy),
// trong_nuoc = NCC nội địa (chỉ dùng cho đơn mua hàng trong nước). Nhãn: t(`supplierType_${loại}`).

export type SupplierType = "quoc_te" | "trung_gian" | "trong_nuoc";
export const SUPPLIER_TYPES: SupplierType[] = ["quoc_te", "trung_gian", "trong_nuoc"];
export const DEFAULT_SUPPLIER_TYPE: SupplierType = "quoc_te";

type WithType = { loai_ncc?: string | null } | null | undefined;

/** Gửi email hỏi hàng (Công cụ hỗ trợ): chỉ nhà cung cấp trung gian và quốc tế. */
export function isEmailInquirySupplier(supplier: WithType): boolean {
  return supplier?.loai_ncc === "trung_gian" || supplier?.loai_ncc === "quoc_te";
}
