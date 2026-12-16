// Kiểu dùng chung cho chứng từ hợp đồng (đơn mua trong nước, đơn bán): file trên Drive + vé upload hợp đồng đã ký.
import type { UploadProgress } from "@/utils/driveResumableUpload";

export interface ContractFile {
  fileId: string;
  fileName: string;
  fileUrl: string;
  uploadedBy?: string;
  uploadedAt?: string;
  /** "hop_dong_ky" = hợp đồng đã ký. */
  loai?: string;
  /** Bản ký đơn bán: giấy tờ là hợp đồng mua bán ("hop_dong") hay đơn đặt hàng ("don_hang") — BE ghi lúc upload (DEPLOY.md 8.89). */
  giay_to?: "hop_dong" | "don_hang";
}

export interface ContractUploadHooks {
  onFileDone?: (fileIndex: number) => void;
  onFileFailed?: (fileIndex: number, message: string) => void;
  /** Loại file ghi vào vé upload: "hop_dong_ky" (hợp đồng ký); đơn bán còn unc, hoa_don_nhap, hoa_don_vat, bien_ban_giao_nhan, khac (BE phần I). */
  kind?: string;
}

export type ContractUpload = (files: File[], onProgress: (fileIndex: number, progress: UploadProgress) => void, hooks: ContractUploadHooks) => Promise<unknown>;
