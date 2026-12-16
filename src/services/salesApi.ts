// Bán hàng (demo) — gọi BE /api/ban-hang (be/src/routes/salesOrderRoutes.js), quyền salesOrders. Số hợp đồng bán qua ?code= (có '/').
// Luồng: tồn khả dụng (GET /ton-kho) → tạo đơn từ các lô đã chọn → tải hợp đồng Word (GET /contract) → upload bản ký (kind "hop_dong_ky") → BE tự
// tạo yêu cầu xuất mỗi kho (giữ hàng). Chứng từ: một thư mục Drive / hợp đồng (GOOGLE_DRIVE_BAN_HANG_ID), upload thẳng lên Drive như mua trong nước.
import { getStoredUser, GOOGLE_DRIVE_AUTH_REQUIRED_EVENT } from "@/services/authApi";
import type { LotDates } from "@/utils/lotExpiry";
import { backendApiUrl } from "@/services/backendApiUrl";
import { invalidateTripSuggestions, type SlipEmailPreview, type TripInfo } from "@/services/warehouseApi";
import { createHttpApiError, createInvalidResponseError, createNetworkApiError, parseApiResponse } from "@/utils/apiError";
import { uploadFileToDriveSession, type UploadProgress } from "@/utils/driveResumableUpload";
import type { ContractFile, ContractUploadHooks } from "@/types/contract";

const SCOPE = "Bán hàng";
const BASE = "/api/ban-hang";

/** Một lô còn bán được ở một kho (view ton_kha_dung — đã trừ yêu cầu xuất đang chờ). */
export interface SalesStockRow {
  id_kho: string;
  ten_kho: string | null;
  id_lo: string;
  sku: string;
  vtf_itemcode: string;
  quy_cach: string[];
  ten_hang: string;
  /** Loại sản phẩm (danh mục name_vn) — tab Hàng trong kho gộp theo cột này; null = chưa có (gộp theo tên / mã). */
  loai_san_pham?: string | null;
  /** Tên bán hàng (danh mục name_vn) — hiện ở dòng lô (tên kiểm dịch không dùng ở bán hàng — người dùng chốt 16/12/2026). */
  ten_san_pham?: string | null;
  /** Nhóm sản phẩm (danh mục group_vn, trống thì group_en) — lọc nhóm ở tab Hàng trong kho. */
  nhom_san_pham?: string | null;
  so_thung_kha_dung: number;
  so_kg_kha_dung: number;
  ma_hop_dong_nhap: string | null;
  ma_container: string | null;
  xuat_xu: string | null;
  /** HSD / NSX kho báo, lấy từ kiểm kê (BE lo_hang.han_dung — nang_cap_db_host_2.sql phần S). */
  han_dung?: LotDates | null;
  /** Thanh "Tồn / PKL cont" (BE availableStock): tồn của lô ở mọi kho (kể cả chờ xuất), PKL dòng container / đơn trong nước (null = lô không nguồn), thùng lấy mẫu. */
  so_thung_ton_lo?: number;
  so_thung_pkl?: number | null;
  so_thung_lay_mau?: number;
  /** Chờ xuất của lô ở kho này (nút "i" cạnh Hàng khả dụng): số thùng + các YCX đang chờ xác nhận. */
  so_thung_cho_xuat?: number;
  phieu_cho_xuat?: Array<{ so_phieu: string; ten_khach_hang: string | null; so_thung: number }>;
}

/**
 * Một hợp đồng nguyên tắc (HĐNT) của khách — cột khach_hang.hop_dong_nguyen_tac là DANH SÁCH HĐNT (BE nang_cap_db_host_2.sql phần G + J, người dùng chốt
 * 04–05/12/2026: HĐNT mới ghi thêm, cũ giữ lại). Ngày đơn nằm trong HĐNT nào → đơn bán là "đơn hàng" theo HĐNT đó (loai "don_hang"), không thì "hợp đồng
 * bán". Đơn bán (chi tiết / danh sách) nhận HĐNT khớp ngày đơn (không có → HĐNT mới nhất). Ngày dạng YYYY-MM-DD.
 */
export interface FrameworkContract {
  so_hop_dong: string;
  /** Ngày bắt đầu / kết thúc hiệu lực (BE phần I). */
  ngay_bat_dau: string | null;
  ngay_ket_thuc: string;
  fileId: string | null;
  fileName: string | null;
  fileUrl: string;
  uploadedBy?: string;
  uploadedAt?: string;
}

export type SalesOrderKind = "don_hang" | "hop_dong";
/** Hình thức bán (BE phần I): trong_kho = hàng đã về kho / tren_bien = hàng đang trên biển (không nhập kho, không YCX). */
export type SalesType = "trong_kho" | "tren_bien";
/** Cách giao: cong_ty = công ty bố trí xe (bấm xác nhận giao) / khach_lay = khách tự lấy (giao xong khi YCX xác nhận). */
export type SalesDelivery = "cong_ty" | "khach_lay";
/**
 * Node quy trình (BE utils/salesOrder.salesPipeline, người dùng chốt 05/12/2026): giỏ hàng → 1 hợp đồng / đơn đặt hàng ký → 2 hoá đơn nháp → 3 YCX → 4 xuất kho
 * → 5 hoá đơn VAT → 6 giao hàng → 7 biên bản giao nhận ký. na = không áp dụng (hàng trên biển: YCX, xuất kho); optional = tuỳ chọn; deferrable = được trì hoãn
 * (không chặn bước sau — chưa xong thì tô đỏ).
 */
export interface SalesPipelineNode {
  /** nhan_tien: chỉ đơn bán trên biển — có UNC nhận tiền là bán xong (người dùng chốt 09/12/2026). */
  key: "gio_hang" | "hop_dong" | "hoa_don_nhap" | "ycx" | "xuat_kho" | "hoa_don_vat" | "giao_hang" | "bien_ban" | "nhan_tien";
  done: boolean;
  na?: boolean;
  optional?: boolean;
  deferrable?: boolean;
}
/** Loại chứng từ đơn bán (chung_tu[].loai). */
export const SALES_DOCUMENT_KINDS = ["unc", "hoa_don_nhap", "hoa_don_vat", "bien_ban_giao_nhan", "khac"] as const;

/** Hàng trên biển còn bán được: dòng hàng trong container chưa nhập kho, chưa bán (BE GET /ton-kho-tren-bien). Bán cả dòng (thùng / kg theo PKL). */
export interface SeaStockRow {
  id_chi_tiet_container: string;
  id_bl_container: string;
  ma_container: string;
  ma_hop_dong_nhap: string;
  ma_bl: string | null;
  eta: string | null;
  ata: string | null;
  ten_hang: string;
  vtf_itemcode: string | null;
  quy_cach: string[];
  so_thung_kha_dung: number;
  so_kg_kha_dung: number;
  xuat_xu: string | null;
  ten_nha_may?: string | null;
  /** Đang giữ cho đơn bán trên biển khác chưa có UNC (số đơn) — không chọn được; có UNC thì BE không trả dòng này nữa. */
  giu_cho?: string | null;
  /** Chưa có NET (khối lượng) — không bán được tới khi XNK bổ sung (BE 409 SALES_SEA_NET_MISSING). */
  thieu_net?: boolean;
}

export interface SalesCustomer {
  id_khach_hang: string;
  /** Tên khách ngắn (số đơn bán dùng tên này). */
  ten_khach_hang: string;
  /** Tên công ty pháp lý in trên giấy tờ (BE phần R); trống thì giấy tờ dùng ten_khach_hang. */
  ten_cong_ty?: string | null;
  ma_so_thue: string | null;
  dia_chi: string | null;
  so_dien_thoai: string | null;
  nguoi_dai_dien: string | null;
  chuc_vu: string | null;
  so_tai_khoan: string | null;
  ngan_hang: string | null;
  /** Mọi HĐNT của khách (mới nhất trước). */
  hop_dong_nguyen_tac?: FrameworkContract[] | null;
}

/** Trạng thái đơn (BE orderStatus — theo việc còn phải làm; hợp đồng ký không quyết định trạng thái vì được trì hoãn). */
/** cho_thanh_toan: đơn bán trên biển chưa có UNC (có UNC → hoan_thanh). */
export type SalesStatus = "chua_ycx" | "thieu_yeu_cau_xuat" | "dang_xuat" | "dang_giao" | "cho_bien_ban" | "cho_hoa_don" | "cho_thanh_toan" | "hoan_thanh" | "da_huy";

export interface SalesLine {
  id_dong?: number;
  thu_tu?: number;
  /** Hàng trong kho: kho + lô; hàng trên biển: id_chi_tiet_container (kho / lô trống). */
  id_kho: string | null;
  ten_kho?: string | null;
  id_lo: string | null;
  id_chi_tiet_container?: string | null;
  ma_container?: string | null;
  ma_hop_dong_nhap?: string | null;
  sku?: string | null;
  vtf_itemcode?: string | null;
  ten_hang: string;
  so_thung: number;
  so_kg: number;
  don_gia: number | null;
  thanh_tien?: number | null;
  quy_cach_dong_goi: string | null;
  xuat_xu: string | null;
  /** Tồn khả dụng hiện tại của lô ở kho (không tính phần đơn này đang giữ). */
  so_thung_kha_dung?: number;
  so_kg_kha_dung?: number;
  /** Kg thực kho cân (mã cân, nhập ở bước YCX — DEPLOY.md 8.83); null = chưa cân, tiền tạm tính theo so_kg. Thành tiền BE đã tính theo kg cân. */
  so_kg_can?: number | null;
  /** Loại sản phẩm (danh mục name_vn) — bảng hàng xuất node 2 (BE DEPLOY.md 8.103). */
  loai_san_pham?: string | null;
  /** HĐ / cont của LÔ (dòng trong kho; lô kiểm kê đầu kỳ lấy từ SKU). Dòng trên biển dùng ma_hop_dong_nhap / ma_container. */
  ma_hop_dong_lo?: string | null;
  ma_container_lo?: string | null;
}

export interface SalesIssue {
  so_phieu: string;
  id_kho: string;
  ten_kho?: string | null;
  trang_thai: "cho_xac_nhan" | "da_xac_nhan" | "huy";
  /** Bảng chứng từ kho node 3 / Xem tất cả (BE DEPLOY.md 8.104): biển số, lúc kho xác nhận, file xác nhận (chỉ đọc). */
  bien_so_xe?: string | null;
  ngay_xac_nhan?: string | null;
  tep?: Array<{ fileName: string | null; fileUrl: string | null; loai: string; uploadedAt: string | null }>;
}

export type SalesMissingCode = "kh_dia_chi" | "kh_nguoi_dai_dien" | "dong_hang" | "dong_thung" | "dong_gia" | "dong_kg";

interface SalesOrderBase {
  /** Khoá tự tăng (BE DEPLOY.md 8.109) — không đổi; ma_hop_dong là mã đơn, đổi được (mã tạm → mã chuẩn -HDMB / -DDH). */
  id_don_ban?: number;
  ma_hop_dong: string;
  ngay_hop_dong: string;
  id_khach_hang: string;
  ten_khach_hang: string | null;
  ghi_chu: string | null;
  link_drive: string | null;
  is_deleted: boolean;
  ten_nguoi_tao: string | null;
  ngay_tao: string;
  da_ky_hop_dong: boolean;
  trang_thai: SalesStatus;
  /** Loại giấy tờ đang dùng: người dùng đã chọn (loai_giay_to) hoặc tự suy theo HĐNT tại ngày đơn (BE). */
  loai: SalesOrderKind;
  /** Loại giấy tờ người dùng đã chọn ở node 1 (DEPLOY.md 8.89); null = chưa chọn (đang tự suy). */
  loai_giay_to?: SalesOrderKind | null;
  /** HĐNT của đơn: đã chọn (so_hdnt) thì đúng HĐNT đó; chưa chọn thì HĐNT còn hiệu lực tại ngày đơn / mới nhất (có thể đã hết hạn) — hiện link nhỏ. */
  hop_dong_nguyen_tac: FrameworkContract | null;
  /** Số HĐNT người dùng chọn cho đơn đặt hàng ở node 1 (BE phần W, bản vẽ S4b 14/12/2026); null = chưa chọn / hợp đồng mua bán. */
  so_hdnt?: string | null;
  hinh_thuc_ban: SalesType;
  giao_hang: SalesDelivery;
  /** Mốc bấm tay: gui_ke_toan, gui_email_ycx, giao_thanh_cong, gui_email_khach, huy_don ({ luc, nguoi } — 2 mốc sau: BE DEPLOY.md 8.104). */
  tien_trinh: Record<string, { luc?: string; nguoi?: string | null; so_phieu?: string | string[] } | undefined>;
  quy_trinh: SalesPipelineNode[];
  /** Đã có ảnh thu tiền (UNC) — ít nhất tiền cọc. */
  co_tien_coc: boolean;
}

export interface SalesOrderSummary extends SalesOrderBase {
  so_dong: number;
  tong_thung: number | null;
  tong_kg: number | null;
  tong_tien: number | null;
  ten_hang_dau: string | null;
  /** Tên các loại sản phẩm của đơn (danh mục name_vn, không có thì tên dòng), mỗi tên một lần — cột Hàng hoá của danh sách (BE DEPLOY.md 8.105). */
  ten_hang?: string[];
  so_chung_tu: number;
  so_yeu_cau_xuat: number;
}

export interface SalesOrderDetail extends SalesOrderBase {
  chung_tu: ContractFile[];
  tong_tien: number;
  lines: SalesLine[];
  yeu_cau_xuat: SalesIssue[];
  hop_dong: { da_ky: boolean; thieu: Array<{ code: SalesMissingCode; lines?: number[] }> };
  /** Email khách (danh mục) — trống thì chưa gửi email khách được. */
  email_khach: string | null;
  /** Mọi HĐNT (đã có bản ký) của khách — ô chọn HĐNT ở node 1. */
  hdnt_cua_khach?: FrameworkContract[];
}

/** Dữ liệu gửi khi tạo / sửa đơn (sửa: không gửi ma_hop_dong; `lines` = danh sách đầy đủ; kg BE tự tính). */
export interface SalesOrderInput {
  ma_hop_dong?: string;
  ngay_hop_dong?: string;
  id_khach_hang?: string;
  ghi_chu?: string | null;
  hinh_thuc_ban?: SalesType;
  giao_hang?: SalesDelivery;
  lines?: Array<{ id_kho?: string; id_lo?: string; id_chi_tiet_container?: string; ten_hang: string; so_thung?: number; don_gia: number | null; quy_cach_dong_goi: string | null; xuat_xu: string | null }>;
}

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord => typeof value === "object" && value !== null && !Array.isArray(value);
const withCode = (path: string, code: string) => `${path}?code=${encodeURIComponent(code)}`;
const authHeader = (): Record<string, string> => {
  const token = getStoredUser()?.token?.trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const apiPath = `${BASE}${path}`;
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), {
      method,
      headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...authHeader() },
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
    if (method !== "GET" && isRecord(data) && data.code === "GOOGLE_DRIVE_AUTH_REQUIRED" && typeof window !== "undefined") {
      window.dispatchEvent(new Event(GOOGLE_DRIVE_AUTH_REQUIRED_EVENT));
    }
    throw createHttpApiError(SCOPE, method, apiPath, response, data, nonJsonPreview);
  }
  if (!isRecord(data) || !("data" in data)) throw createInvalidResponseError(SCOPE, method, apiPath, nonJsonPreview);
  return data.data as T;
}

export const listSalesStock = () => request<SalesStockRow[]>("GET", "/ton-kho");
/** Hàng trên biển còn bán được; exceptCode = đơn đang sửa (dòng của chính đơn đó vẫn hiện). */
export const listSeaStock = (exceptCode?: string) => request<SeaStockRow[]>("GET", exceptCode ? withCode("/ton-kho-tren-bien", exceptCode) : "/ton-kho-tren-bien");
/** Gửi kế toán tạo hoá đơn nháp (Google Chat). */
export const requestSalesInvoiceDraft = (code: string) => request<{ results: Array<{ userId: number; name: string; sent: boolean; reason: string }> }>("POST", withCode("/gui-ke-toan", code), {});
/** Xác nhận giao hàng thành công. */
/** Lưu kg cân theo nhóm (kho, loại hàng): mỗi nhóm các id_dong + tổng kg cân (trống = xoá) — BE chia xuống dòng theo tỉ lệ thùng. Trả chi tiết đơn mới. */
/** Chọn loại giấy tờ ở node 1 (hợp đồng mua bán / đơn đặt hàng) — lưu vào đơn, BE chặn đổi khi đã có bản ký / đơn đặt hàng khi chưa có HĐNT. */
export const setSalesPaperKind = (code: string, loai: SalesOrderKind) => request<SalesOrderDetail>("PUT", withCode("/loai-giay-to", code), { loai });
/** Chọn HĐNT cho đơn đặt hàng (node 1 — bản vẽ S4b); trả chi tiết đơn (mã đơn có thể đổi đuôi -HDMB → -DDH). */
export const setSalesFramework = (code: string, soHdnt: string) => request<SalesOrderDetail>("PUT", withCode("/hdnt", code), { so_hdnt: soHdnt });
export const saveSalesWeights = (code: string, groups: Array<{ ids: number[]; so_kg_can: number | null }>) =>
  request<SalesOrderDetail>("PUT", withCode("/kg-can", code), { nhom: groups });
export const confirmSalesDelivered = (code: string) => request<{ ma_hop_dong: string }>("POST", withCode("/giao-hang", code), {});
/** Email khách: bản nháp (người nhận = email khách trong danh mục) / gửi (Gmail của người bấm). */
/** Bản nháp email khách; dinh_kem = file Word giấy tờ sẽ đính kèm (null + dinh_kem_ly_do khi thiếu thông tin điền mẫu — BE DEPLOY.md 8.104). */
export const getSalesEmailDraft = (code: string) => request<{ to: string; subject: string; text: string; dinh_kem?: { fileName: string } | null; dinh_kem_ly_do?: string | null }>("GET", withCode("/email", code));
export const sendSalesEmail = (code: string, input: { to: string; subject: string; text: string; dinh_kem?: boolean }) =>
  request<{ to: string[]; subject: string; dinh_kem?: string | null }>("POST", withCode("/email", code), input);
/** Số tiếp theo của dãy hợp đồng bán / đơn đặt hàng (ô số để trống = BE cấp lúc lưu). */
/** Số thứ tự tiếp theo của dãy số đơn bán (số đơn = <số>-VTF-<TÊN KHÁCH> — BE tự cấp lúc lưu, không nhập tay). */
export const getNextSalesNumber = () => request<{ so: number }>("GET", "/so-tiep-theo");
export const getSalesOptions = () => request<{ customers: SalesCustomer[] }>("GET", "/options");
export const listSalesOrders = () => request<SalesOrderSummary[]>("GET", "");
export const getSalesOrder = (code: string) => request<SalesOrderDetail>("GET", withCode("/detail", code));
export const createSalesOrder = (input: SalesOrderInput) => request<SalesOrderDetail>("POST", "", input);
export const updateSalesOrder = (code: string, input: SalesOrderInput) => request<SalesOrderDetail>("PATCH", withCode("/detail", code), input);
export const cancelSalesOrder = (code: string) => request<{ ma_hop_dong: string; yeu_cau_huy: string[] }>("POST", withCode("/cancel", code), {});
/** Nút "Tạo YCX" (node 3): mỗi kho chưa có YCX còn hiệu lực một YCX, dòng theo dòng đơn (tên hàng + số lượng). */
/** Tạo YCX + giữ xe: chuyến xe { bien_so (bắt buộc), nha_xe, ten_tai_xe, so_dien_thoai, ghi_chu }. */
/** Tạo YCX (node 2): so_luong = số thùng xuất từng dòng (giỏ hàng không có số lượng — BE DEPLOY.md 8.84). */
export const createSalesIssues = (code: string, thong_tin_xe: TripInfo | null, so_luong: Array<{ id_dong: number; so_thung: number }> = []) =>
  request<{ yeu_cau_moi: string[] }>("POST", withCode("/issues", code), { thong_tin_xe, so_luong })
    .then((result) => { invalidateTripSuggestions(); return result; });
/** Xem trước email YCX gửi kho ngay ở màn Bán hàng (quyền đơn bán; YCX phải thuộc đơn). */
export const previewSalesIssueEmail = (code: string, slipCode: string) =>
  request<SlipEmailPreview>("POST", `${withCode("/issues/email/xem-truoc", code)}&so=${encodeURIComponent(slipCode)}`, {});
/** Gửi email YCX cho kho (Gmail người bấm) — BE ghi mốc đã gửi của YCX đó. */
export const sendSalesIssueEmail = (code: string, slipCode: string, input: { to: string; subject: string; html: string }) =>
  request<{ so_phieu: string; subject: string; to: string[]; cc: string[] }>("POST", `${withCode("/issues/email", code)}&so=${encodeURIComponent(slipCode)}`, input);
/** "Huỷ YCX chờ": huỷ YCX chưa xác nhận (nhả hàng) để sửa dòng hàng. */
export const cancelSalesIssues = (code: string) => request<{ yeu_cau_huy: string[] }>("POST", withCode("/issues/cancel", code), {});
export const removeSalesDocument = (code: string, fileId: string) => request<{ fileId: string }>("DELETE", withCode(`/documents/${encodeURIComponent(fileId)}`, code));

/** Thông tin HĐNT người dùng nhập (số, ngày ký, hiệu lực đến — YYYY-MM-DD). */
export interface FrameworkContractInput {
  so_hop_dong: string;
  ngay_bat_dau: string;
  ngay_ket_thuc: string;
}

const withCustomer = (path: string, customerId: string) => `${path}?khach=${encodeURIComponent(customerId)}`;

const withFramework = (customerId: string, fileId: string) => `${withCustomer("/hop-dong-nguyen-tac", customerId)}&file=${encodeURIComponent(fileId)}`;
/** Sửa / gia hạn một HĐNT của khách (theo file, giữ file). */
export const updateFrameworkContract = (customerId: string, fileId: string, input: Partial<FrameworkContractInput>) =>
  request<FrameworkContract>("PATCH", withFramework(customerId, fileId), input);
/** Xoá một HĐNT nhập nhầm (theo file; file vào thùng rác Drive). */
export const removeFrameworkContract = (customerId: string, fileId: string) => request<null>("DELETE", withFramework(customerId, fileId));
/** Số đơn đặt hàng chưa huỷ đang dùng từng HĐNT của khách: { <SỐ HĐNT in hoa>: n } — HĐNT đang dùng khoá sửa / xoá. */
export const getFrameworkUsage = (customerId: string) => request<Record<string, number>>("GET", withCustomer("/hop-dong-nguyen-tac/dang-dung", customerId));

/**
 * Upload bản ký HĐNT của khách (một file, thẳng lên Drive như chứng từ khác) rồi GHI THÊM vào danh sách HĐNT của khách (số / ngày bắt đầu / ngày kết
 * thúc). HĐNT cũ giữ nguyên.
 */
export async function uploadFrameworkContract(
  customerId: string,
  file: File,
  input: FrameworkContractInput,
  onProgress?: (progress: UploadProgress) => void,
): Promise<FrameworkContract> {
  const opened = await request<{ files: UploadSession[] }>("POST", withCustomer("/hop-dong-nguyen-tac/start-upload", customerId), {
    ...input,
    origin: typeof window !== "undefined" ? window.location.origin : "",
    files: [{ fileName: file.name, fileSize: file.size, mimeType: file.type }],
  });
  const session = opened?.files?.[0];
  if (!session?.uploadUrl || !session.uploadToken) throw new Error(session?.message || "Máy chủ chưa mở được phiên upload Google Drive");
  const sent = await uploadFileToDriveSession(session.uploadUrl, file, { onProgress });
  return request<FrameworkContract>("POST", withCustomer("/hop-dong-nguyen-tac/complete-upload", customerId), { ...input, uploadToken: session.uploadToken, fileId: sent.id });
}

/** Loại giấy tờ người dùng chọn ở node 1 (BE ?loai=): hợp đồng mua bán / đơn đặt hàng; không truyền = BE tự chọn theo HĐNT. */
export type SalesPaperKind = SalesOrderKind;
const withKindParam = (path: string, kind?: SalesPaperKind) => (kind ? `${path}&loai=${kind}` : path);
/** Tải hợp đồng bán / đơn đặt hàng (Word) = mẫu + điều khoản đã lưu. Lỗi (thiếu thông tin → SALES_CONTRACT_INCOMPLETE) ném như các API khác. */
export const downloadSalesContract = (code: string, kind?: SalesPaperKind) => downloadWord(withKindParam(withCode("/contract", code), kind), "HD_BAN.doc");
/** Điều khoản đã lưu: khối nào khác mẫu + lần lưu cuối. */
export interface SalesClauseState {
  loai: SalesPaperKind;
  da_sua: string[];
  da_luu: { luc: string; nguoi: string | null } | null;
}
/**
 * Trang soạn hợp đồng bán / đơn đặt hàng khổ A4 (BE DEPLOY.md 8.65 → 8.106): điền từ mẫu + điều khoản đã lưu; chỉ khối điều khoản (div.dieu-khoan[data-khoi])
 * sửa được, sua_duoc = false khi đơn đã có bản ký. Thiếu thông tin → SALES_CONTRACT_INCOMPLETE như tải Word.
 */
export const getSalesContractEditor = (code: string, kind?: SalesPaperKind) =>
  request<SalesClauseState & { title: string; fileName: string; pdfName: string; page: string; khoi: string[]; sua_duoc: boolean }>(
    "GET", withKindParam(withCode("/contract/soan", code), kind));
/** Lưu điều khoản đã sửa (khoi = { <khối>: html }); khối giống mẫu BE tự bỏ. Đã có bản ký → 409 SALES_CONTRACT_SIGNED. */
export const saveSalesContractClauses = (code: string, kind: SalesPaperKind, khoi: Record<string, string>) =>
  request<SalesClauseState>("PUT", withKindParam(withCode("/contract/dieu-khoan", code), kind), { khoi });
/** Về mẫu gốc: xoá điều khoản đã lưu của loại giấy tờ này. */
export const resetSalesContractClauses = (code: string, kind: SalesPaperKind) =>
  request<SalesClauseState>("DELETE", withKindParam(withCode("/contract/dieu-khoan", code), kind));

/**
 * Soạn hợp đồng nguyên tắc của khách (BE DEPLOY.md 8.107): như trang soạn đơn bán — chỉ khối điều khoản sửa được, lưu theo SỐ HĐNT (khách nhiều HĐNT thì mỗi số
 * một bản); số đã có HĐNT ký → chỉ xem (sua_duoc false). day = ngày ký (YYYY-MM-DD) in ở phần mở đầu.
 */
export type FrameworkClauseState = Omit<SalesClauseState, "loai"> & { loai: "nguyen_tac" };
const withFrameworkNumber = (path: string, customerId: string, number: string, day?: string) =>
  `${withCustomer(path, customerId)}&so=${encodeURIComponent(number)}${day ? `&ngay=${encodeURIComponent(day)}` : ""}`;
export const getFrameworkContractEditor = (customerId: string, number: string, day: string) =>
  request<FrameworkClauseState & { title: string; fileName: string; pdfName: string; page: string; khoi: string[]; sua_duoc: boolean }>(
    "GET", withFrameworkNumber("/hop-dong-nguyen-tac/soan", customerId, number, day));
export const saveFrameworkContractClauses = (customerId: string, number: string, khoi: Record<string, string>) =>
  request<FrameworkClauseState>("PUT", withFrameworkNumber("/hop-dong-nguyen-tac/dieu-khoan", customerId, number), { khoi });
export const resetFrameworkContractClauses = (customerId: string, number: string) =>
  request<FrameworkClauseState>("DELETE", withFrameworkNumber("/hop-dong-nguyen-tac/dieu-khoan", customerId, number));
/** Word HĐNT = mẫu + điều khoản đã lưu của số này. */
export const downloadFrameworkContract = (customerId: string, number: string, day: string) =>
  downloadWord(withFrameworkNumber("/hop-dong-nguyen-tac/word", customerId, number, day), "HD_NGUYEN_TAC.doc");
/** Biên bản giao nhận (Word) — sau khi đơn đã giao hàng thành công. */
export const downloadSalesDeliveryNote = (code: string) => downloadWord(withCode("/bien-ban", code), "BBGN.doc");
/**
 * "Tạo BBGN" (người dùng chốt 15/12/2026): trang soạn biên bản giao nhận khổ A4 như soạn hợp đồng — chỉ câu xác nhận / câu cuối sửa được (khối xac_nhan / ket_thuc),
 * lưu don_ban_hang.dieu_khoan.bien_ban; luôn sửa được (ô upload biên bản còn nhận ảnh Ahamove). Kho chưa xuất xong → 409 SALES_NOT_EXPORTED.
 */
export type SalesDeliveryClauseState = { loai: "bien_ban"; da_sua: string[]; da_luu: { luc: string; nguoi: string | null } | null };
export const getSalesDeliveryNoteEditor = (code: string) =>
  request<SalesDeliveryClauseState & { title: string; fileName: string; pdfName: string; page: string; khoi: string[]; sua_duoc: boolean }>("GET", withCode("/bien-ban/soan", code));
export const saveSalesDeliveryNoteClauses = (code: string, khoi: Record<string, string>) =>
  request<SalesDeliveryClauseState>("PUT", withCode("/bien-ban/dieu-khoan", code), { khoi });
export const resetSalesDeliveryNoteClauses = (code: string) => request<SalesDeliveryClauseState>("DELETE", withCode("/bien-ban/dieu-khoan", code));

/** Tải file Word từ BE (GET; có body → POST JSON). */
async function downloadWord(path: string, fallbackName: string, body?: unknown): Promise<{ blob: Blob; fileName: string }> {
  const apiPath = `${BASE}${path}`;
  const method = body === undefined ? "GET" : "POST";
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), {
      method,
      headers: body === undefined ? authHeader() : { ...authHeader(), "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof TypeError) throw createNetworkApiError(SCOPE, method, apiPath, error);
    throw error;
  }
  if (!response.ok) {
    const { data, nonJsonPreview } = await parseApiResponse(response);
    if (response.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("xnk:auth-expired"));
    throw createHttpApiError(SCOPE, method, apiPath, response, data, nonJsonPreview);
  }
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(response.headers.get("content-disposition") || "")?.[1];
  let fileName = fallbackName;
  if (encoded) {
    try { fileName = decodeURIComponent(encoded); } catch { /* giữ tên mặc định */ }
  }
  return { blob: await response.blob(), fileName };
}

interface UploadSession { fileName: string; uploadUrl?: string; uploadToken?: string; message?: string }

/**
 * Upload một lượt file vào thư mục hợp đồng bán (tối đa 3 file cùng lúc, lỗi một file không dừng lượt). kind = loại chứng từ (hop_dong_ky, unc,
 * hoa_don_nhap, hoa_don_vat, bien_ban_giao_nhan, khac) — chỉ là chứng từ, không tạo / huỷ YCX (YCX tạo bằng nút "Tạo YCX").
 */
export async function uploadSalesDocuments(
  code: string,
  files: File[],
  onProgress?: (fileIndex: number, progress: UploadProgress) => void,
  hooks: ContractUploadHooks = {},
): Promise<{ uploaded: ContractFile[]; failed: Array<{ fileName: string; message: string }> }> {
  const opened = await request<{ files: UploadSession[] }>("POST", withCode("/documents/start-uploads", code), {
    origin: typeof window !== "undefined" ? window.location.origin : "",
    files: files.map((file) => ({ fileName: file.name, fileSize: file.size, mimeType: file.type })),
    ...(hooks.kind ? { kind: hooks.kind } : {}),
  });
  const sessions = Array.isArray(opened?.files) ? opened.files : [];
  const uploaded: ContractFile[] = [];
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
        uploaded.push(await request<ContractFile>("POST", withCode("/documents/complete-upload", code), { uploadToken: session.uploadToken, fileId: sent.id }));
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
