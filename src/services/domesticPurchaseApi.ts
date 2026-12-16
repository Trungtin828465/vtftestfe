// Mua hàng trong nước — gọi BE /api/mua-hang-trong-nuoc (be/src/routes/domesticPurchaseRoutes.js), quy trình riêng, bảng riêng
// (don_mua_trong_nuoc / chi_tiet_mua_trong_nuoc). Số hợp đồng gửi qua query ?code= (có thể có '/'). Quyền domesticPurchases; đơn giá /
// thành tiền chỉ có khi xem được tiền hàng (purchaseAmounts). Chứng từ: một thư mục Drive / hợp đồng, BE mở phiên upload, trình duyệt gửi
// file thẳng lên Google Drive (uploadFileToDriveSession), BE xác nhận rồi ghi vào danh sách chung_tu của đơn.
// Hợp đồng mua (BE domesticContractService): GET /contract trả file Word điền từ dữ liệu đơn; bản đã ký upload với kind "hop_dong_ky" → đơn khoá
// sửa ngày / nhà cung cấp / dòng hàng (409 DOMESTIC_CONTRACT_SIGNED) tới khi xoá file đó.
import { getStoredUser, GOOGLE_DRIVE_AUTH_REQUIRED_EVENT } from "@/services/authApi";
import { backendApiUrl } from "@/services/backendApiUrl";
import { createHttpApiError, createInvalidResponseError, createNetworkApiError, parseApiResponse } from "@/utils/apiError";
import { uploadFileToDriveSession, type UploadProgress } from "@/utils/driveResumableUpload";
import type { DomesticStatus } from "@/utils/domesticPurchase";
import type { ProductCodeFields } from "@/types/product";

const SCOPE = "Mua hàng trong nước";

/** Dòng hàng; mã sản phẩm công ty + quy cách (vtf_itemcode, quy_cach) chỉ đọc — đổi qua productApi.confirmDomesticProductCode. */
export interface DomesticPurchaseLine extends ProductCodeFields {
  id_chi_tiet: number | null;
  thu_tu?: number;
  ten_hang: string;
  so_kien: number | null;
  don_vi_kien: string | null;
  so_kg: number | null;
  quy_cach_dong_goi: string | null;
  xuat_xu: string | null;
  don_gia?: number | null;
  thanh_tien?: number | null;
}

/** File chứng từ (cùng khoá như file của chung_tu_drive). */
export interface DomesticPurchaseFile {
  fileId: string;
  fileName: string;
  fileUrl: string;
  uploadedBy?: string;
  uploadedByEmail?: string;
  uploadedAt?: string;
  /** "hop_dong_ky" = hợp đồng đã ký; không có = chứng từ khác. */
  loai?: DomesticFileKind;
}

export type DomesticFileKind = "hop_dong_ky";
export const SIGNED_CONTRACT_KIND: DomesticFileKind = "hop_dong_ky";

/** Thông tin còn thiếu để tải hợp đồng (BE utils/domesticPurchase.contractMissing). */
export type DomesticContractMissingCode = "ncc_dia_chi" | "ncc_ma_so_thue" | "ncc_nguoi_dai_dien" | "ncc_tai_khoan" | "dong_hang" | "dong_kg_gia";
export interface DomesticContractMissing {
  code: DomesticContractMissingCode;
  /** dong_kg_gia: số thứ tự các dòng thiếu kg / đơn giá. */
  lines?: number[];
}

interface DomesticPurchaseBase {
  ma_hop_dong: string;
  ngay_hop_dong: string;
  id_ncc: string;
  ten_ncc: string | null;
  so_hoa_don_vat: string | null;
  ngay_hoa_don_vat: string | null;
  link_drive: string | null;
  is_deleted: boolean;
  trang_thai: DomesticStatus;
  /** Đã upload hợp đồng đã ký (file loai hop_dong_ky). */
  da_ky_hop_dong?: boolean;
  /** Tổng thành tiền (VND); chỉ có khi xem được tiền hàng. */
  tong_tien?: number | null;
}

export interface DomesticPurchaseSummary extends DomesticPurchaseBase {
  so_dong: number;
  ten_hang_dau: string | null;
  tong_kg: number | null;
  so_chung_tu: number;
}

/** Khoản đề nghị thanh toán gắn đơn (BE payment_cost.id_mua_trong_nuoc). so_tien = null khi không xem được tiền hàng. */
export interface DomesticPurchasePayment {
  id_payment_cost: string | number;
  ten_phi: string | null;
  ma_phi: string | null;
  noi_dung: string | null;
  so_tien: string | null;
  id_payment_request: string | null;
  /** Trạng thái đề nghị (0 chờ · 1 đã duyệt · 3 đã chi tiền · 2 hoàn thành · -1 từ chối · -2 huỷ). */
  status: -2 | -1 | 0 | 1 | 2 | 3 | null;
  loai_tien: string | null;
  da_gui: boolean;
  ngay_tao: string | null;
}

export interface DomesticPurchaseDetail extends DomesticPurchaseBase {
  lines: DomesticPurchaseLine[];
  chung_tu: DomesticPurchaseFile[];
  hop_dong?: { da_ky: boolean; thieu: DomesticContractMissing[] };
  /** Đề nghị thanh toán của đơn (mới nhất trước). BE cũ chưa có thì undefined. */
  thanh_toan?: DomesticPurchasePayment[];
}

/** Nhà cung cấp Trong nước cho ô chọn; thông tin pháp lý (bên bán của hợp đồng) chỉ có khi xem được supplierContact. */
export interface DomesticSupplierOption {
  id_ncc: string;
  ten_ncc: string;
  quoc_gia?: string | null;
  dia_chi?: string | null;
  ma_so_thue?: string | null;
  so_dien_thoai?: string | null;
  nguoi_dai_dien?: string | null;
  chuc_vu?: string | null;
  so_tai_khoan?: string | null;
  ngan_hang?: string | null;
}

export interface DomesticPurchaseOptions {
  suppliers: DomesticSupplierOption[];
}

/** Dữ liệu gửi khi tạo / sửa đơn (sửa: không gửi ma_hop_dong; `lines` = danh sách đầy đủ). */
export interface DomesticPurchaseInput {
  ma_hop_dong?: string;
  ngay_hop_dong?: string;
  id_ncc?: string;
  so_hoa_don_vat?: string | null;
  ngay_hoa_don_vat?: string | null;
  lines?: Array<Omit<DomesticPurchaseLine, "thu_tu" | keyof ProductCodeFields>>;
}

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord => typeof value === "object" && value !== null && !Array.isArray(value);
const withCode = (path: string, code: string) => `${path}?code=${encodeURIComponent(code)}`;

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const apiPath = `/api/mua-hang-trong-nuoc${path}`;
  const token = getStoredUser()?.token?.trim();
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof TypeError) throw createNetworkApiError(SCOPE, method, apiPath, error);
    throw error;
  }
  const { data, nonJsonPreview } = await parseApiResponse(response);
  if (response.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("xnk:auth-expired"));
  if (!response.ok || (isRecord(data) && data.success === false)) {
    // Upload dùng quyền Google Drive của người dùng: hết quyền thì mời cấp lại (chỉ khi thao tác, không khi mở xem).
    if (method !== "GET" && isRecord(data) && data.code === "GOOGLE_DRIVE_AUTH_REQUIRED" && typeof window !== "undefined") {
      window.dispatchEvent(new Event(GOOGLE_DRIVE_AUTH_REQUIRED_EVENT));
    }
    throw createHttpApiError(SCOPE, method, apiPath, response, data, nonJsonPreview);
  }
  if (!isRecord(data) || !("data" in data)) throw createInvalidResponseError(SCOPE, method, apiPath, nonJsonPreview);
  return data.data as T;
}

export function listDomesticPurchases(): Promise<DomesticPurchaseSummary[]> {
  return request<DomesticPurchaseSummary[]>("GET", "");
}

export function getDomesticPurchase(code: string): Promise<DomesticPurchaseDetail> {
  return request<DomesticPurchaseDetail>("GET", withCode("/detail", code));
}

/** Số tiếp theo của dãy hợp đồng mua trong nước (ô số để trống = BE cấp lúc lưu). */
export function getNextDomesticNumber(): Promise<{ so: number }> {
  return request<{ so: number }>("GET", "/so-tiep-theo");
}

export function getDomesticPurchaseOptions(): Promise<DomesticPurchaseOptions> {
  return request<DomesticPurchaseOptions>("GET", "/options");
}

export function createDomesticPurchase(input: DomesticPurchaseInput): Promise<DomesticPurchaseDetail> {
  return request<DomesticPurchaseDetail>("POST", "", input);
}

export function updateDomesticPurchase(code: string, input: DomesticPurchaseInput): Promise<DomesticPurchaseDetail> {
  return request<DomesticPurchaseDetail>("PATCH", withCode("/detail", code), input);
}

export function cancelDomesticPurchase(code: string): Promise<{ ma_hop_dong: string }> {
  return request<{ ma_hop_dong: string }>("POST", withCode("/cancel", code), {});
}

/**
 * Tải hợp đồng mua (Word) điền từ dữ liệu đơn — cần domesticPurchases:edit + purchaseAmounts + supplierContact. Trả { blob, fileName } để trình
 * duyệt lưu file; lỗi (thiếu thông tin → DOMESTIC_CONTRACT_INCOMPLETE) ném như các API khác.
 */
export async function downloadDomesticContract(code: string): Promise<{ blob: Blob; fileName: string }> {
  const apiPath = `/api/mua-hang-trong-nuoc${withCode("/contract", code)}`;
  const token = getStoredUser()?.token?.trim();
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), {
      method: "GET",
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof TypeError) throw createNetworkApiError(SCOPE, "GET", apiPath, error);
    throw error;
  }
  if (!response.ok) {
    const { data, nonJsonPreview } = await parseApiResponse(response);
    if (response.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("xnk:auth-expired"));
    throw createHttpApiError(SCOPE, "GET", apiPath, response, data, nonJsonPreview);
  }
  const disposition = response.headers.get("content-disposition") || "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  let fileName = `HD_MUA_${code}.doc`;
  if (encoded) {
    try { fileName = decodeURIComponent(encoded); } catch { /* giữ tên mặc định */ }
  }
  return { blob: await response.blob(), fileName };
}

export function removeDomesticDocument(code: string, fileId: string): Promise<{ fileId: string }> {
  return request<{ fileId: string }>("DELETE", withCode(`/documents/${encodeURIComponent(fileId)}`, code));
}

interface UploadSession {
  fileName: string;
  uploadUrl?: string;
  uploadToken?: string;
  message?: string;
}

/** Báo kết quả từng file khi đang chạy (hàng đợi upload chạy nền): index = vị trí trong files. */
export interface UploadFileHooks {
  onFileDone?: (fileIndex: number) => void;
  onFileFailed?: (fileIndex: number, message: string) => void;
  /** Loại file của cả lượt: "hop_dong_ky" = hợp đồng đã ký; bỏ trống = chứng từ khác. */
  kind?: string;
}

/**
 * Upload một lượt file vào thư mục hợp đồng: mở phiên (BE tạo thư mục nếu chưa có), gửi từng file thẳng lên Drive (tối đa 3 file cùng
 * lúc), BE xác nhận từng file. Trả { uploaded, failed: [{ fileName, message }] } — lỗi một file không dừng lượt.
 */
export async function uploadDomesticDocuments(
  code: string,
  files: File[],
  onProgress?: (fileIndex: number, progress: UploadProgress) => void,
  hooks: UploadFileHooks = {},
): Promise<{ uploaded: DomesticPurchaseFile[]; failed: Array<{ fileName: string; message: string }> }> {
  const opened = await request<{ files: UploadSession[] }>("POST", withCode("/documents/start-uploads", code), {
    origin: typeof window !== "undefined" ? window.location.origin : "",
    files: files.map((file) => ({ fileName: file.name, fileSize: file.size, mimeType: file.type })),
    ...(hooks.kind ? { kind: hooks.kind } : {}),
  });
  const sessions = Array.isArray(opened?.files) ? opened.files : [];
  const uploaded: DomesticPurchaseFile[] = [];
  const failed: Array<{ fileName: string; message: string }> = [];
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const index = next;
      next += 1;
      const file = files[index];
      const session = sessions[index];
      try {
        if (!session?.uploadUrl || !session.uploadToken) throw new Error(session?.message || "Máy chủ chưa mở được phiên upload Google Drive");
        const sent = await uploadFileToDriveSession(session.uploadUrl, file, { onProgress: (progress) => onProgress?.(index, progress) });
        uploaded.push(await request<DomesticPurchaseFile>("POST", withCode("/documents/complete-upload", code), {
          uploadToken: session.uploadToken,
          fileId: sent.id,
        }));
        hooks.onFileDone?.(index);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failed.push({ fileName: file.name, message });
        hooks.onFileFailed?.(index, message);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, files.length) }, worker));
  return { uploaded, failed };
}
