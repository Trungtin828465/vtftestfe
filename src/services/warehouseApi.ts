// Phiếu kho + tồn kho — BE /api/kho (be/src/routes/warehouseRoutes.js, services/warehouseSlipService.js). Giai đoạn này: PHIẾU NHẬP.
// Người dùng chốt: một phiếu = một kho, nhiều dòng; phiếu không gắn container — mỗi dòng trỏ về dòng container / dòng đơn trong nước (nhập
// nhiều đợt được, tổng thùng ≤ chứng từ) hoặc nhập tay. NSX / HSD ghi trên phiếu; tem phụ in từ phiếu. 2 bước: tạo → xác nhận (tạo lô, tính
// tồn, khoá). Chỉ số lượng (thùng + kg). Quyền warehouse (admin gán cho từng thành viên): view = xem / in; edit = tạo, sửa, xác nhận, huỷ, sửa ngày lô.
import { getStoredUser } from "@/services/authApi";
import type { LotDates } from "@/utils/lotExpiry";
import { backendApiUrl } from "@/services/backendApiUrl";
import { createHttpApiError, createInvalidResponseError, createNetworkApiError, parseApiResponse } from "@/utils/apiError";
import { uploadFileToDriveSession, type UploadProgress } from "@/utils/driveResumableUpload";

const SCOPE = "Phiếu kho";

export type SlipStatus = "cho_xac_nhan" | "da_xac_nhan" | "huy";
export type ReceiveStatus = "chua_nhap" | "dang_nhap" | "da_nhap_du";

/** Dòng hàng nguồn (dòng container / dòng đơn trong nước) + tiến độ nhập kho. */
export interface ReceiptSourceLine extends Omit<SourceLineInfo, "key" | "nguon"> {
  key: string;
  nguon: "quoc_te" | "trong_nuoc";
  id_chi_tiet_container: string | null;
  id_chi_tiet_trong_nuoc: number | null;
  ma_hop_dong: string | null;
  ma_container: string | null;
  vtf_itemcode: string | null;
  quy_cach: string[];
  ten_hang: string | null;
  name_vn: string | null;
  item_code: string | null;
  don_vi_kien: string | null;
  so_thung_chung_tu: number | null;
  so_kg_chung_tu: number | null;
  /** SKU dự kiến (chốt khi xác nhận); null = dòng chưa có mã SP. */
  sku: string | null;
  so_thung_da_nhap: number;
  so_thung_cho_xac_nhan: number;
  /** Còn được nhập (chứng từ − đã nhập − đang chờ); null = dòng chưa có số thùng. */
  so_thung_con_lai: number | null;
  trang_thai_nhap: ReceiveStatus;
}

/** Dữ liệu còn thiếu để lưu phiếu / in tem: ma_sp (mã SP công ty), nha_may (dòng container chưa gắn nhà máy), xuat_xu (nhà máy chưa có quốc gia). */
export type LineMissing = "ma_sp" | "nha_may" | "xuat_xu";

/** Thông tin hiện tại của dòng nguồn (sau khi bổ sung mã SP / nhà máy ngay trên phiếu nhập). */
export interface SourceLineInfo {
  key: string;
  nguon: "quoc_te" | "trong_nuoc";
  id_chi_tiet_container: string | null;
  id_chi_tiet_trong_nuoc: number | null;
  id_item_code: string | null;
  vtf_itemcode: string | null;
  quy_cach: string[];
  ten_hang: string | null;
  name_vn: string | null;
  item_code: string | null;
  id_nha_may: string | null;
  ten_nha_may: string | null;
  quoc_gia: string | null;
  sku: string | null;
  thieu: LineMissing[];
  /** Kiểm dịch (dòng container): mở kiểm vẫn nhập kho; lấy mẫu không về kho (phải nhập = chứng từ − lấy mẫu). */
  so_thung_mo_kiem?: number | null;
  so_thung_lay_mau?: number | null;
}

export interface ReceiptSource {
  nguon: "quoc_te" | "trong_nuoc";
  ma_hop_dong: string | null;
  ma_container: string | null;
  ma_bl: string | null;
  id_bl_container: string | null;
  id_ncc: string | null;
  ten_ncc: string | null;
  /** Luôn null — không gợi ý kho (BE DEPLOY.md 8.78: kho chọn trên YCN). */
  id_kho: string | null;
  /** Đơn bán trên biển đã ký có hàng của container này (BE phần I) — có thì không nhập kho. */
  ban_tren_bien?: string[];
  lines: ReceiptSourceLine[];
  /** Phiếu nhập chưa huỷ đã có hàng của nguồn này. */
  phieu: Array<{ so_phieu: string; trang_thai: SlipStatus; ngay_tao: string; ten_kho: string | null; so_thung: number; thong_tin_xe?: TripInfo | null }>;
}

export interface SlipLine {
  id_dong: number;
  thu_tu: number;
  id_lo: string | null;
  id_chi_tiet_container: string | null;
  id_chi_tiet_trong_nuoc: number | null;
  /** Mã nhập kho (= mã gửi kho trên tem phụ); dòng YCX lấy từ dòng nhập đã xác nhận vào lô. */
  ma_gui_kho?: string | null;
  so_thung_chung_tu: number | null;
  so_kg_chung_tu: number | null;
  so_thung: number;
  so_kg: number;
  ghi_chu: string | null;
  sku: string | null;
  vtf_itemcode: string | null;
  quy_cach: string[];
  ten_hang: string | null;
  item_code: string | null;
  don_vi_kien: string | null;
  name_vn: string | null;
  ma_container: string | null;
  ma_hop_dong: string | null;
  /** Kiểm dịch của dòng container: mở kiểm / lấy mẫu (thùng mẫu không về kho). */
  so_thung_mo_kiem?: number | null;
  so_thung_lay_mau?: number | null;
}

export interface SlipSummary {
  so_phieu: string;
  loai: string;
  trang_thai: SlipStatus;
  ngay_chung_tu: string;
  /** Trống = phiếu nhập mẫu về công ty (không vào kho). */
  id_kho: string | null;
  ten_kho: string | null;
  ten_ncc: string | null;
  ten_khach_hang: string | null;
  so_don_hang: string | null;
  ngay_tao: string;
  ngay_xac_nhan: string | null;
  nguoi_tao: string | null;
  /** Lần gửi email kho gần nhất (BE phieu_kho.email_kho — DEPLOY.md 8.81); null = chưa gửi. */
  email_gui_luc?: string | null;
  email_gui_nguoi?: string | null;
  so_dong: number;
  so_thung: number;
  so_kg: number;
  /** Hợp đồng / container của các dòng (nối bằng dấu phẩy). */
  hop_dong: string | null;
  container: string | null;
  ten_hang: string | null;
}

/** Một lần gửi email yêu cầu cho kho (phieu_kho.email_kho). */
export interface SlipEmailSent { luc: string; nguoi_gui: number | null; ten_nguoi_gui: string | null; den: string[] }

export interface SlipDetail {
  so_phieu: string;
  /** Các lần gửi email kho (mới nhất cuối); null / rỗng = chưa gửi. */
  email_kho?: SlipEmailSent[] | null;
  loai: string;
  trang_thai: SlipStatus;
  ngay_chung_tu: string;
  /** Trống = phiếu nhập mẫu về công ty (không vào kho). */
  id_kho: string | null;
  ten_kho: string | null;
  dia_chi_kho: string | null;
  id_ncc: string | null;
  ten_ncc: string | null;
  id_khach_hang: string | null;
  ten_khach_hang: string | null;
  so_don_hang: string | null;
  /** Chuyến xe của yêu cầu (một yêu cầu một xe; đổi xe = ghi đè). */
  thong_tin_xe?: TripInfo | null;
  /** = thong_tin_xe.bien_so (BE trả kèm để hiển thị / tìm). */
  bien_so_xe?: string | null;
  ghi_chu: string | null;
  tep_dinh_kem: WarehouseAttachment[];
  ngay_tao: string;
  ngay_sua: string | null;
  ngay_xac_nhan: string | null;
  ngay_huy: string | null;
  ly_do_huy: string | null;
  nguoi_tao: string | null;
  nguoi_sua: string | null;
  nguoi_xac_nhan: string | null;
  nguoi_huy: string | null;
  lines: SlipLine[];
  /**
   * Dòng nguồn hiện tại (mã SP / nhà máy / xuất xứ, `thieu`) — BE chỉ trả cho yêu cầu NHẬP đang chờ xác nhận có dòng nguồn (cùng dạng
   * getSourceLines). Có thì bảng trượt dùng luôn, không gọi thêm /phieu-nhap/dong.
   */
  nguon_dong?: SourceLineInfo[];
  /** Xác nhận yêu cầu nhập làm container nhập kho đủ → BE tự tạo phiếu nhập mẫu về công ty (mã YCN-…-KHAC-CTY); FE tạo PDF phiếu ký cho chúng. */
  phieu_mau_moi?: string[];
}

/**
 * Loại file của yêu cầu (BE người dùng chốt 03/12/2026): phieu_ky = PDF phiếu yêu cầu có chữ ký (tự tạo từ bản in), bang_chung = ảnh / file người dùng
 * tải lên. File cũ không có loại = bằng chứng. Xác nhận yêu cầu nhập / xuất cần đủ cả hai.
 */
export type WarehouseFileKind = "phieu_ky" | "bang_chung";
export const fileKindOf = (file: Pick<WarehouseAttachment, "loai">): WarehouseFileKind => (file.loai === "phieu_ky" ? "phieu_ky" : "bang_chung");

export interface WarehouseAttachment {
  fileId: string;
  fileName: string;
  fileUrl: string;
  uploadedAt: string;
  folderId?: string;
  folderName?: string;
  loai?: WarehouseFileKind;
}

export interface StockRow {
  id_kho: string;
  ten_kho: string | null;
  id_lo: string;
  sku: string;
  vtf_itemcode: string;
  name_vn: string | null;
  quy_cach: string[];
  nguon: string;
  so_thung: number;
  so_kg: number;
  /** Tồn trừ hàng đã lên phiếu xuất chưa xác nhận. */
  so_thung_kha_dung: number;
  so_kg_kha_dung: number;
  ma_hop_dong: string | null;
  ma_container: string | null;
  ngay_nhap: string | null;
  /** Yêu cầu xuất đang chờ xác nhận giữ hàng của lô ở kho này (cột Chờ xuất — bấm mở yêu cầu). */
  phieu_cho_xuat: Array<{ so_phieu: string; ten_khach_hang: string | null; so_thung: number; so_kg: number }>;
  /** HSD / NSX kho báo, lấy từ kiểm kê (BE lo_hang.han_dung — nang_cap_db_host_2.sql phần S). */
  han_dung?: LotDates | null;
}

export interface SlipHeaderInput {
  id_kho: string;
  ghi_chu: string;
  so_don_hang?: string;
  /** Chuyến xe — biển số bắt buộc khi tạo / sửa (BE WAREHOUSE_PLATE_REQUIRED). */
  thong_tin_xe?: TripInfo | null;
}

/** Chuyến xe trên YCN / YCX (phieu_kho.thong_tin_xe — BE nang_cap_db_host_2.sql phần A; không có danh mục nhà xe — người dùng chốt 08/12/2026). */
export interface TripInfo {
  bien_so?: string | null;
  nha_xe?: string | null;
  ten_tai_xe?: string | null;
  so_dien_thoai?: string | null;
  ghi_chu?: string | null;
}

/** Dòng phiếu nhập gửi lên: dòng nguồn (container / đơn trong nước) hoặc nhập tay (mã SP + tên hàng). Dòng 0 thùng 0 kg bị bỏ. */
export interface ReceiptLineInput {
  id_chi_tiet_container?: string | null;
  id_chi_tiet_trong_nuoc?: number | null;
  vtf_itemcode?: string | null;
  quy_cach?: string[] | null;
  ten_hang?: string | null;
  so_thung: number | string;
  so_kg: number | string;
  ghi_chu: string;
  id_lo?: string | null;
}

type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord => typeof value === "object" && value !== null && !Array.isArray(value);
const query = (params: Record<string, string | undefined>) => {
  const search = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return search ? `?${search}` : "";
};

async function send(method: string, path: string, body?: unknown, accept = "application/json"): Promise<Response> {
  const apiPath = `/api/kho${path}`;
  const token = getStoredUser()?.token?.trim();
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), {
      method,
      headers: {
        Accept: accept,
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
  if (response.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("xnk:auth-expired"));
  if (!response.ok) {
    const { data, nonJsonPreview } = await parseApiResponse(response);
    throw createHttpApiError(SCOPE, method, apiPath, response, data, nonJsonPreview);
  }
  return response;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await send(method, path, body);
  const { data, nonJsonPreview } = await parseApiResponse(response);
  if (!isRecord(data) || data.success === false || !("data" in data)) throw createInvalidResponseError(SCOPE, method, `/api/kho${path}`, nonJsonPreview);
  return data.data as T;
}

const slipPath = (code: string) => `/phieu/${encodeURIComponent(code)}`;

// ---------- Bộ nhớ tạm (tăng tốc màn Kho) ----------
// Danh sách yêu cầu / tồn kho / khách hàng: giữ lần tải gần nhất theo token + bộ lọc để mở lại màn / chuyển tab hiện ngay rồi tải lại nền
// (stale-while-revalidate — nơi dùng luôn gọi lại API). Mọi thao tác ghi yêu cầu (tạo / sửa / xác nhận / huỷ / xoá) xoá bộ nhớ tồn kho, thêm
// khách hàng xoá bộ nhớ khách hàng — không hiện số khả dụng cũ; BE vẫn kiểm tồn khi tạo / xác nhận.
const currentToken = () => getStoredUser()?.token || "";
type CacheEntry<T> = { token: string; data: T };
const MAX_CACHE_KEYS = 30;
const slipListCache = new Map<string, CacheEntry<SlipSummary[]>>();
const stockCache = new Map<string, CacheEntry<StockRow[]>>();
let customerCache: CacheEntry<WarehouseCustomer[]> | null = null;
function readCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  return entry && entry.token === currentToken() ? entry.data : null;
}
function writeCache<T>(cache: Map<string, CacheEntry<T>>, key: string, data: T, token: string) {
  cache.delete(key);
  cache.set(key, { token, data });
  const oldest = cache.keys().next().value;
  if (cache.size > MAX_CACHE_KEYS && oldest !== undefined) cache.delete(oldest);
}

// Thế hệ bộ nhớ: tăng mỗi lần xoá. Lần đọc bắt đầu TRƯỚC khi xoá (ghi xong giữa chừng) thì không ghi kết quả cũ vào bộ nhớ nữa.
let stockGeneration = 0;
let customerGeneration = 0;

// Nguồn nhập kho vừa đọc (nút "Yêu cầu nhập kho" dựng lại khi đổi tab / container): dùng lại trong 15 giây, theo token + nguồn.
const RECENT_RECEIPT_SOURCE_MS = 15_000;
const recentReceiptSources = new Map<string, { at: number; source: ReceiptSource }>();
const receiptSourceKey = (key: string) => `${currentToken()}|${key}`;

/** Nguồn nhập kho đã đọc trong 15 giây gần nhất (`key` = c:<id container> | h:<số HĐ>); null = chưa có / đã cũ / vừa có thao tác ghi. */
export function getRecentReceiptSource(key: string): ReceiptSource | null {
  const entry = recentReceiptSources.get(receiptSourceKey(key));
  return entry && Date.now() - entry.at < RECENT_RECEIPT_SOURCE_MS ? entry.source : null;
}
export function rememberReceiptSource(key: string, source: ReceiptSource) {
  const cacheKey = receiptSourceKey(key);
  recentReceiptSources.delete(cacheKey);
  recentReceiptSources.set(cacheKey, { at: Date.now(), source });
  const oldest = recentReceiptSources.keys().next().value;
  if (recentReceiptSources.size > 50 && oldest !== undefined) recentReceiptSources.delete(oldest);
}
export function forgetReceiptSource(key: string) {
  recentReceiptSources.delete(receiptSourceKey(key));
}

/** Xoá bộ nhớ tồn kho + nguồn nhập kho vừa đọc (sau mọi thao tác ghi kho). Danh sách yêu cầu giữ để hiện ngay, nơi dùng tự tải lại. */
export function invalidateWarehouseStock() {
  stockGeneration += 1;
  stockCache.clear();
  recentReceiptSources.clear();
}
function afterWrite<T>(promise: Promise<T>): Promise<T> {
  return promise.then((result) => { invalidateWarehouseStock(); return result; });
}

// Nút "Yêu cầu nhập kho" và bảng trượt cùng đọc một nguồn gần như cùng lúc: `share` = dùng chung request đang chạy (không gọi hai lần).
// Đọc lại sau khi ghi (tạo / xác nhận / huỷ) thì không truyền `share` — luôn request mới, không nhận kết quả bắt đầu trước khi ghi.
const receiptSourceInFlight = new Map<string, Promise<ReceiptSource>>();

export function getReceiptSource(source: { containerId?: string; contract?: string }, options: { share?: boolean } = {}): Promise<ReceiptSource> {
  const path = `/phieu-nhap/nguon${query({ id_bl_container: source.containerId, ma_hop_dong: source.containerId ? undefined : source.contract })}`;
  const key = `${currentToken()}|${path}`;
  const running = options.share ? receiptSourceInFlight.get(key) : undefined;
  if (running) return running;
  const promise: Promise<ReceiptSource> = request<ReceiptSource>("GET", path).finally(() => {
    if (receiptSourceInFlight.get(key) === promise) receiptSourceInFlight.delete(key);
  });
  receiptSourceInFlight.set(key, promise);
  return promise;
}

/** Đọc lại dòng nguồn (mã SP / nhà máy / xuất xứ, `thieu`) theo id dòng container / dòng đơn trong nước. */
export function getSourceLines(ids: { containerLineIds: string[]; domesticLineIds: number[] }): Promise<SourceLineInfo[]> {
  return request<SourceLineInfo[]>("GET", `/phieu-nhap/dong${query({ ctc: ids.containerLineIds.join(",") || undefined, tn: ids.domesticLineIds.join(",") || undefined })}`);
}

export interface InspectionCartonsInput {
  id_chi_tiet_container: string;
  so_thung_mo_kiem: number | null;
  so_thung_lay_mau: number | null;
}

/** Số thùng mở kiểm / lấy mẫu kiểm dịch của các dòng hàng một container (nhập khi upload ảnh kiểm dịch). Thùng mẫu trừ khỏi số phải nhập kho. */
export function saveInspectionCartons(containerId: string, lines: InspectionCartonsInput[]): Promise<{ changed: number }> {
  // Thùng lấy mẫu đổi số phải nhập → tiến độ nhập kho đã đọc không còn đúng.
  return afterWrite(request<{ changed: number }>("PATCH", `/container/${encodeURIComponent(containerId)}/kiem-dich`, { lines }));
}

/** Gắn nhà máy cho dòng hàng của container ngay trên phiếu nhập (quyền receiptLineFix hoặc sửa đơn quốc tế). Trả dòng nguồn sau khi gắn. */
export function setContainerLineFactory(containerLineId: string, factoryId: string): Promise<SourceLineInfo> {
  return afterWrite(request<SourceLineInfo>("PATCH", `/dong-container/${encodeURIComponent(containerLineId)}/nha-may`, { id_nha_may: factoryId }));
}

export type SlipFilter = { loai?: string; trang_thai?: string; id_kho?: string; q?: string; period?: string };

export async function listSlips(filter: SlipFilter = {}): Promise<SlipSummary[]> {
  const token = currentToken();
  const rows = await request<SlipSummary[]>("GET", `/phieu${query(filter)}`);
  writeCache(slipListCache, query(filter), rows, token);
  return rows;
}

/** Lần tải gần nhất của danh sách yêu cầu với đúng bộ lọc này (hiện ngay khi chuyển tab / mở lại trang; null = chưa có). */
export function getCachedSlips(filter: SlipFilter = {}): SlipSummary[] | null {
  return readCache(slipListCache, query(filter));
}

export function getSlip(code: string): Promise<SlipDetail> {
  return request<SlipDetail>("GET", slipPath(code));
}

// Lưu yêu cầu → chuyến xe mới vào lịch sử: bỏ gợi ý xe đã tải để lần mở sau gợi ý được xe đó.
const afterTripWrite = <T,>(promise: Promise<T>) => afterWrite(promise).then((result) => { invalidateTripSuggestions(); return result; });

/** Gợi ý nhập chuyến xe (BE GET /api/kho/goi-y-xe — từ lịch sử YCN / YCX + vận chuyển container): tên nhà xe đã dùng + xe gần nhất theo biển số. */
export interface TripSuggestions {
  nha_xe: string[];
  xe: Array<{ bien_so: string; nha_xe: string | null; ten_tai_xe: string | null; so_dien_thoai: string | null }>;
}
const TRIP_SUGGESTION_TTL_MS = 5 * 60 * 1000;
let tripSuggestionCache: { token: string; expiresAt: number; data: Promise<TripSuggestions> } | null = null;

/** Gợi ý xe, giữ 5 phút theo tài khoản (lỗi / không có quyền → rỗng). */
export function getTripSuggestions(): Promise<TripSuggestions> {
  const token = currentToken();
  if (tripSuggestionCache && tripSuggestionCache.token === token && tripSuggestionCache.expiresAt > Date.now()) return tripSuggestionCache.data;
  const data = request<TripSuggestions>("GET", "/goi-y-xe").catch(() => {
    tripSuggestionCache = null;
    return { nha_xe: [], xe: [] };
  });
  tripSuggestionCache = { token, expiresAt: Date.now() + TRIP_SUGGESTION_TTL_MS, data };
  return data;
}

export function invalidateTripSuggestions(): void {
  tripSuggestionCache = null;
}

export function createReceipt(input: SlipHeaderInput & { id_ncc?: string | null; lines: ReceiptLineInput[] }): Promise<SlipDetail> {
  return afterTripWrite(request<SlipDetail>("POST", "/phieu", input));
}

export function createIssue(input: Pick<SlipHeaderInput, "id_kho"> & { id_khach_hang?: string | null; so_don_hang?: string; thong_tin_xe?: TripInfo | null; ghi_chu?: string; lines: Array<{ id_lo: string; so_thung: number | string; ghi_chu?: string }> }): Promise<SlipDetail> {
  // Yêu cầu xuất chỉ thùng (kho quản lý bằng thùng; BE không lưu kg).
  return afterTripWrite(request<SlipDetail>("POST", "/phieu", { ...input, loai: "xuat" }));
}

/** Sửa phiếu chờ xác nhận; `lines` = thay toàn bộ dòng. */
export function updateSlip(code: string, input: Partial<SlipHeaderInput> & { lines?: ReceiptLineInput[] }): Promise<SlipDetail> {
  return afterTripWrite(request<SlipDetail>("PATCH", slipPath(code), input));
}

interface SlipUploadSession {
  fileName: string;
  uploadUrl?: string;
  uploadToken?: string;
  code?: string;
  message?: string;
}

/**
 * Upload chứng từ phiếu kho như chứng từ XNK (người dùng chốt: không phụ thuộc giới hạn gateway): BE mở phiên Drive cho cả lượt → trình duyệt
 * gửi file thẳng lên Google (từng phần 8 MB, tối đa 1 GB / file; tối đa 3 file cùng lúc) → BE xác nhận file thật rồi thêm vào phiếu.
 * File lỗi không làm hỏng file khác: trả { uploaded, failed }.
 */
type UploadHooks = {
  onFileDone?: (fileIndex: number, attachment: WarehouseAttachment) => void;
  onFileFailed?: (fileIndex: number, message: string) => void;
  /** Loại file (mặc định bằng chứng). */
  kind?: WarehouseFileKind;
};

export async function uploadSlipAttachments(
  code: string,
  files: File[],
  onProgress?: (fileIndex: number, progress: UploadProgress) => void,
  hooks: UploadHooks = {},
): Promise<{ uploaded: WarehouseAttachment[]; failed: Array<{ fileName: string; message: string }> }> {
  return uploadAttachmentsAt(slipPath(code), files, onProgress, hooks);
}

/** Upload thẳng lên Drive cho một đường dẫn có /attachments/start-uploads + complete-upload (yêu cầu nhập xuất, phiếu kiểm kê). */
async function uploadAttachmentsAt(
  basePath: string,
  files: File[],
  onProgress?: (fileIndex: number, progress: UploadProgress) => void,
  hooks: UploadHooks = {},
): Promise<{ uploaded: WarehouseAttachment[]; failed: Array<{ fileName: string; message: string }> }> {
  const opened = await request<{ files: SlipUploadSession[] }>("POST", `${basePath}/attachments/start-uploads`, {
    origin: typeof window !== "undefined" ? window.location.origin : "",
    files: files.map((file) => ({ fileName: file.name, fileSize: file.size, mimeType: file.type, kind: hooks.kind || "bang_chung" })),
  });
  const sessions = Array.isArray(opened?.files) ? opened.files : [];
  const uploaded: WarehouseAttachment[] = [];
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
        const saved = await request<WarehouseAttachment>("POST", `${basePath}/attachments/complete-upload`, {
          uploadToken: session.uploadToken,
          fileId: sent.id,
        });
        uploaded.push(saved);
        hooks.onFileDone?.(index, saved);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failed.push({ fileName: file.name, message });
        hooks.onFileFailed?.(index, message);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, files.length) }, worker));
  return { uploaded, failed };
}

export function deleteSlipAttachment(code: string, fileId: string): Promise<WarehouseAttachment[]> {
  return request<WarehouseAttachment[]>("DELETE", `${slipPath(code)}/attachments/${encodeURIComponent(fileId)}`);
}

export function deleteSlip(code: string): Promise<{ so_phieu: string }> {
  return afterWrite(request<{ so_phieu: string }>("DELETE", slipPath(code)));
}

export function confirmSlip(code: string): Promise<SlipDetail> {
  return afterWrite(request<SlipDetail>("POST", `${slipPath(code)}/xac-nhan`, {}));
}

export function cancelSlip(code: string, reason: string): Promise<SlipDetail> {
  return afterWrite(request<SlipDetail>("POST", `${slipPath(code)}/huy`, { ly_do_huy: reason }));
}

type StockFilter = { id_kho?: string; q?: string; tat_ca?: string };

export async function listStock(filter: StockFilter = {}): Promise<StockRow[]> {
  const token = currentToken();
  const generation = stockGeneration;
  const rows = await request<StockRow[]>("GET", `/ton-kho${query(filter)}`);
  if (generation === stockGeneration) writeCache(stockCache, query(filter), rows, token);
  return rows;
}

/** Lần tải tồn kho gần nhất với bộ lọc này (null = chưa có / đã có thao tác ghi sau đó). */
export function getCachedStock(filter: StockFilter = {}): StockRow[] | null {
  return readCache(stockCache, query(filter));
}

export interface WarehouseCustomer {
  id_khach_hang: string;
  ten_khach_hang: string;
  ma_so_thue: string | null;
  dia_chi: string | null;
  nguoi_lien_he: string | null;
  so_dien_thoai: string | null;
  email: string | null;
}

export async function listWarehouseCustomers(): Promise<WarehouseCustomer[]> {
  const token = currentToken();
  const generation = customerGeneration;
  const rows = await request<WarehouseCustomer[]>("GET", "/khach-hang");
  if (generation === customerGeneration) customerCache = { token, data: rows };
  return rows;
}

/** Lần tải danh sách khách hàng gần nhất (null = chưa có / vừa thêm khách). */
export function getCachedWarehouseCustomers(): WarehouseCustomer[] | null {
  return customerCache && customerCache.token === currentToken() ? customerCache.data : null;
}

export async function createWarehouseCustomer(input: { ten_khach_hang: string; ma_so_thue?: string; dia_chi?: string; nguoi_lien_he?: string; so_dien_thoai?: string; email?: string; ghi_chu?: string }): Promise<WarehouseCustomer> {
  const added = await request<WarehouseCustomer>("POST", "/khach-hang", input);
  customerGeneration += 1;
  customerCache = null;
  return added;
}

export interface SlipEmailPreview {
  subject: string;
  html: string;
  /** Gợi ý: email của kho (Danh mục › Kho). */
  to: string[];
  /** Mặc định trống. */
  cc: string[];
  /** Gmail của người gửi (email gửi bằng Gmail API dưới tài khoản họ). */
  from: string;
  /** Tài khoản gửi được Gmail chưa: ready false = chắc chắn chưa (code + message), null = chưa kiểm được. */
  gmail: { ready: boolean | null; code?: string; message?: string };
  loai: string;
  so_phieu: string;
}

/** Bản soạn sẵn email yêu cầu nhập / xuất gửi kho (tiêu đề + HTML theo mẫu, người nhận gợi ý, người gửi). */
export function previewSlipEmail(code: string): Promise<SlipEmailPreview> {
  return request<SlipEmailPreview>("POST", `${slipPath(code)}/email/xem-truoc`, {});
}

/** Gửi email yêu cầu nhập / xuất cho kho (to: nhiều địa chỉ cách nhau dấu phẩy; subject / html: nội dung người dùng đã sửa). */
export function sendSlipEmail(code: string, input: { to: string; subject: string; html: string }): Promise<{ so_phieu: string; subject: string; to: string[]; cc: string[] }> {
  return request("POST", `${slipPath(code)}/email`, input);
}

/** HTML bản in yêu cầu: nhập 01-VT, xuất 02-VT (In / Tải PDF ngay trên trang). `signed` = bản có chữ ký (tạo PDF phiếu ký lưu Drive). */
export async function fetchSlipPrintHtml(code: string, options: { signed?: boolean } = {}): Promise<string> {
  return (await send("GET", `${slipPath(code)}/in${options.signed ? "?ky=1" : ""}`, undefined, "text/html, application/json")).text();
}

/** Biên bản kiểm kê 05-VT điền từ phiếu (HTML In / Tải PDF — BE mẫu bieu-mau/bien-ban-kiem-ke.html). */
export async function fetchStocktakePrintHtml(code: string): Promise<string> {
  return (await send("GET", `/kiem-ke/${encodeURIComponent(code)}/in`, undefined, "text/html, application/json")).text();
}

/** HTML tem phụ của phiếu nhập (mỗi dòng container một tem). */
export async function fetchSlipLabelsHtml(code: string): Promise<string> {
  return (await send("GET", `${slipPath(code)}/tem-phu`, undefined, "text/html, application/json")).text();
}

// ---------- Kiểm kê kho (BE /api/kho/kiem-ke, quyền warehouseStocktake) ----------
// So kho thực tế (file thẻ kho kho báo, BE đọc BigQuery) với kho kế toán (thẻ kho app), từng kho. Mốc = lúc tạo lệnh; phiếu chốt đầu tiên của
// kho = đầu kỳ (tin hoàn toàn số kiểm kê, không cần lý do). Chốt sinh một YCX (thiếu) + một YCN (dư / lô mới), đã xác nhận.

export type StocktakeStatus = "dang_kiem" | "da_chot" | "huy";
export const STOCKTAKE_REASONS = ["hao_hut", "kho_boi_thuong", "nham_lo", "hang_du", "chua_ro"] as const;
export type StocktakeReason = (typeof STOCKTAKE_REASONS)[number];

export interface StocktakeSummary {
  so_kiem_ke: string;
  id_kho: string;
  ten_kho: string | null;
  moc_kiem_ke: string;
  thoi_diem_file: string | null;
  ten_file_the_kho: string | null;
  ngay_lay_so: string | null;
  trang_thai: StocktakeStatus;
  so_yeu_cau_nhap: string | null;
  so_yeu_cau_xuat: string | null;
  ngay_tao: string;
  ngay_chot: string | null;
  nguoi_tao: string | null;
  nguoi_chot: string | null;
  dau_ky: boolean;
  so_dong: number;
  so_dong_lech: number;
  so_thung_ke_toan: number;
  so_thung_thuc_te: number;
}

/** Dòng gốc BigQuery đã chép vào phiếu (bằng chứng); so_thung null = đơn vị kg chưa quy đổi được (lô chưa có tỉ lệ kg/thùng). */
export interface StocktakeReportedRow {
  vtf_itemcode: string | null;
  ma_hop_dong: string | null;
  so_cont: string | null;
  khoa_lot: string | null;
  ten_hang: string | null;
  so_luong_ton: number;
  don_vi: string | null;
  so_thung: number | null;
  so_kg: number | null;
}

export interface StocktakeLine {
  id_dong: number;
  thu_tu: number;
  vtf_itemcode: string | null;
  ma_hop_dong: string | null;
  so_cont: string | null;
  /** Trống = hàng chỉ có ở BigQuery (chưa có lô trong app). */
  id_lo: string | null;
  sku: string | null;
  /** Quy cách của lô (lo_hang.quy_cach). */
  quy_cach?: string[] | null;
  ten_hang: string | null;
  so_thung_ke_toan: number;
  so_kg_ke_toan: number;
  so_thung_thuc_te: number;
  so_kg_thuc_te: number;
  /** Tổng thùng kho báo (đã quy đổi); null = có dòng kg chưa quy đổi được. */
  so_thung_kho_bao: number | null;
  chenh_lech: number;
  dong_bigquery: StocktakeReportedRow[];
  ly_do_chenh_lech: StocktakeReason | null;
  ghi_chu: string | null;
}

export interface StocktakeMove {
  id_lo: string;
  so_phieu: string;
  loai: "nhap" | "xuat";
  ngay_chung_tu: string;
  ngay_xac_nhan: string;
  so_thung: number;
}

export interface StocktakeDetail extends Omit<StocktakeSummary, "so_dong" | "so_dong_lech" | "so_thung_ke_toan" | "so_thung_thuc_te"> {
  ten_viet_tat: string | null;
  ngay_tong_hop: string | null;
  ghi_chu: string | null;
  tep_dinh_kem: WarehouseAttachment[];
  ngay_sua: string | null;
  ngay_huy: string | null;
  ly_do_huy: string | null;
  nguoi_sua: string | null;
  nguoi_huy: string | null;
  /** Mốc lần chốt trước của kho (khoảng tra giao dịch khi lệch); null = phiếu đầu kỳ. */
  moc_truoc: string | null;
  lines: StocktakeLine[];
  /** File thẻ kho cũ hơn lệnh kiểm kê quá 1 ngày (chỉ báo; file trong ngày là bình thường — nạp thẻ kho trước rồi mới tạo lệnh). */
  file_cu_qua_1_ngay: boolean;
  /** Phiếu đang kiểm: yêu cầu chờ xác nhận + yêu cầu xác nhận giữa giờ file thẻ kho và mốc (hai bên có thể lệch vì các yêu cầu này). */
  canh_bao: {
    cho_xac_nhan: Array<{ so_phieu: string; loai: string; ngay_tao: string }>;
    xac_nhan_giua_file_va_moc: Array<{ so_phieu: string; loai: string; ngay_xac_nhan: string }>;
  } | null;
  giao_dich: StocktakeMove[];
  /** Phiếu đã chốt: YCN / YCX điều chỉnh còn thiếu biên bản trên Drive (chép lỗi / bổ sung biên bản sau khi chốt) — nút chép lại. */
  yeu_cau_thieu_bien_ban: string[];
}

export interface StocktakeLineInput {
  id_dong: number;
  so_thung_thuc_te?: number;
  ly_do_chenh_lech?: StocktakeReason | null;
  ghi_chu?: string;
}

const stocktakePath = (code: string) => `/kiem-ke/${encodeURIComponent(code)}`;

/** thang: YYYY-MM — lọc theo tháng của mốc kiểm kê (giờ VN). */
export function listStocktakes(filter: { id_kho?: string; trang_thai?: string; thang?: string } = {}): Promise<StocktakeSummary[]> {
  return request<StocktakeSummary[]>("GET", `/kiem-ke${query(filter)}`);
}

/** Kiểm kê theo sản phẩm: các phiếu (chưa huỷ) cùng NGÀY mốc — một đợt nhiều kho — và mọi dòng của chúng (BE GET /kiem-ke/theo-san-pham). */
export interface StocktakeByProduct {
  /** YYYY-MM-DD (giờ VN) đang xem; null = chưa có phiếu nào. */
  ngay: string | null;
  /** so_da_chot / so_phieu = tiến độ của đợt (vd 3/4 kho đã chốt). */
  cac_ngay: Array<{ ngay: string; so_phieu: number; so_da_chot: number }>;
  phieu: Array<{
    so_kiem_ke: string; id_kho: string; ten_kho: string | null; trang_thai: StocktakeStatus; moc_kiem_ke: string;
    ngay_lay_so: string | null; ngay_chot: string | null; dau_ky: boolean;
  }>;
  dong: Array<{
    so_kiem_ke: string; id_dong: number; vtf_itemcode: string | null; ma_hop_dong: string | null; so_cont: string | null; id_lo: string | null;
    ten_hang: string | null; so_thung_ke_toan: number; so_thung_thuc_te: number; ghi_chu: string | null;
    /** SKU + quy cách của lô (cùng nguồn với dòng phiếu — StocktakeLine). */
    sku: string | null; quy_cach: string[] | null;
  }>;
}

/** ngay: YYYY-MM-DD; trống = ngày kiểm kê mới nhất. */
export function getStocktakeByProduct(ngay?: string): Promise<StocktakeByProduct> {
  return request<StocktakeByProduct>("GET", `/kiem-ke/theo-san-pham${query({ ngay: ngay || "" })}`);
}

/** Thẻ kho mới nhất của một kho trên BigQuery (tool nạp thẻ kho). */
export interface StocktakeStockFile {
  ten_kho: string | null;
  /** Giờ kho tạo file (tên file; báo cáo "đến ngày" chỉ có ngày → hết ngày đó). */
  thoi_diem_file: string | null;
  ten_file_the_kho: string | null;
  /** Giờ tool dựng bảng BigQuery. */
  ngay_tong_hop: string | null;
  so_dong: number;
}

export interface StocktakeSources {
  kho: Array<{ id_kho: string; ten_kho: string; ten_viet_tat: string | null; dang_kiem: string | null; lan_chot_truoc: string | null; the_kho: StocktakeStockFile | null }>;
  /** Kho có thẻ kho trên BigQuery mà chưa có trong danh mục kho app. */
  kho_ngoai_danh_muc: Array<StocktakeStockFile & { id_kho: string }>;
  /** BigQuery lỗi / chưa cấu hình — vẫn tạo lệnh được. */
  bigquery_loi: { code: string; message: string } | null;
}

/** Hộp Tạo lệnh: mọi kho + thẻ kho mới nhất trên BigQuery, phiếu đang kiểm, mốc lần chốt trước. */
export function getStocktakeSources(): Promise<StocktakeSources> {
  return request<StocktakeSources>("GET", "/kiem-ke/the-kho");
}

/** Loại lệnh theo nút bấm: đầu kỳ (kho chưa chốt phiếu nào) / trong kỳ (kho đã chốt đầu kỳ) — BE chặn chọn nhầm (STOCKTAKE_KIND_MISMATCH). */
export type StocktakeKind = "dau_ky" | "trong_ky";

/** Tạo lệnh kiểm kê cho một hay nhiều kho (mỗi kho một phiếu). */
export function createStocktakes(input: { id_kho: string[]; ghi_chu?: string; loai?: StocktakeKind }): Promise<Array<{
  so_kiem_ke: string; id_kho: string; ten_kho: string; cho_xac_nhan: Array<{ so_phieu: string; loai: string }>;
  /** BE lấy số BigQuery ngay khi tạo; lỗi (kho chưa có thẻ kho...) thì phiếu vẫn tạo, bấm "Lấy lại số" sau. */
  lay_so: { ten_file_the_kho: string | null; khop: number; chua_co_lo: number } | null;
  lay_so_loi: { code: string; message: string } | null;
}>> {
  return request("POST", "/kiem-ke", input);
}

/** File chứng từ gọn (truy xuất kiểm kê): loai phieu_ky / bang_chung / biên bản. */
export interface TraceFile { fileId: string | null; fileName: string; fileUrl: string | null; loai: string | null }
/** Mốc kiểm kê trong truy xuất. */
export interface StocktakeTraceMark {
  so_kiem_ke: string;
  id_kho: string;
  ten_kho: string | null;
  moc_kiem_ke: string;
  trang_thai: StocktakeStatus;
  ngay_chot: string | null;
  nguoi_chot: string | null;
  dau_ky: boolean;
  tep_dinh_kem: TraceFile[];
}
/** Một hàng (lô) trong kỳ: đầu kỳ + nhập − xuất = ke_toan_tinh; so với kế toán chụp / thực tế ở mốc cuối. */
export interface StocktakeTraceRow {
  key: string;
  id_lo: string | null;
  sku: string | null;
  ten_hang: string | null;
  dau_ky: number;
  nhap: number;
  xuat: number;
  ke_toan_tinh: number;
  ke_toan_cuoi: number;
  thuc_te_cuoi: number;
  lech: number;
  khop_so: boolean;
  co_van_de: boolean;
  ly_do_chenh_lech: StocktakeReason | null;
  ghi_chu: string | null;
  giao_dich: Array<{ so_phieu: string; loai: "nhap" | "xuat"; so_thung: number }>;
}
/** YCN / YCX trong kỳ: người yêu cầu, người xác nhận, đối tác, chứng từ. */
export interface StocktakeTraceSlip {
  so_phieu: string;
  loai: "nhap" | "xuat";
  ngay_chung_tu: string | null;
  ngay_xac_nhan: string | null;
  so_don_hang: string | null;
  ghi_chu: string | null;
  bien_so_xe: string | null;
  nguoi_tao: string | null;
  nguoi_xac_nhan: string | null;
  doi_tac: string | null;
  dieu_chinh_kiem_ke: string | null;
  tep_dinh_kem: TraceFile[];
}
export interface StocktakeTrace {
  tu: StocktakeTraceMark;
  den: StocktakeTraceMark;
  tong_hop: { so_hang: number; so_hang_lech: number; so_hang_lech_so: number; tong_lech: number; tong_nhap: number; tong_xuat: number; so_phieu: number; du_lieu_bi_cat: boolean };
  hang: StocktakeTraceRow[];
  phieu: StocktakeTraceSlip[];
}

/** Truy xuất kiểm kê giữa hai mốc của một kho (BE GET /api/kho/kiem-ke/truy-xuat): mốc đầu đã chốt, mốc cuối đã chốt / đang kiểm đã lấy số. */
export function traceStocktakes(fromCode: string, toCode: string): Promise<StocktakeTrace> {
  return request<StocktakeTrace>("GET", `/kiem-ke/truy-xuat?${new URLSearchParams({ tu: fromCode, den: toCode })}`);
}

export function getStocktake(code: string): Promise<StocktakeDetail> {
  return request<StocktakeDetail>("GET", stocktakePath(code));
}

/** Lấy số thực tế từ BigQuery (file thẻ kho trước mốc vẫn nhận — chỉ báo). */
export function fetchStocktakeCounts(code: string): Promise<StocktakeDetail> {
  return request<StocktakeDetail>("POST", `${stocktakePath(code)}/lay-so`, {});
}

export function updateStocktake(code: string, input: { ghi_chu?: string; lines?: StocktakeLineInput[] }): Promise<StocktakeDetail> {
  return request<StocktakeDetail>("PATCH", stocktakePath(code), input);
}

/** Ghép dòng hàng chưa có lô (BigQuery không tự khớp được) vào một lô của phiếu. */
export function mergeStocktakeLine(code: string, lineId: number, targetLineId: number): Promise<StocktakeDetail> {
  return request<StocktakeDetail>("POST", `${stocktakePath(code)}/ghep`, { id_dong: lineId, id_dong_dich: targetLineId });
}

/** Chốt: sinh YCX (thiếu) + YCN (dư / lô mới) đã xác nhận — tồn kho đổi. */
export function closeStocktake(code: string): Promise<StocktakeDetail> {
  return afterWrite(request<StocktakeDetail>("POST", `${stocktakePath(code)}/chot`, {}));
}

/** Chép biên bản kiểm kê vào thư mục Drive của YCN / YCX điều chỉnh (khi chốt BE tự chép; dùng khi lần đó lỗi / vừa bổ sung biên bản). */
export function saveStocktakeDriveFiles(code: string): Promise<StocktakeDetail> {
  return request<StocktakeDetail>("POST", `${stocktakePath(code)}/luu-drive`, {});
}

export function cancelStocktake(code: string, reason: string): Promise<StocktakeDetail> {
  return request<StocktakeDetail>("POST", `${stocktakePath(code)}/huy`, { ly_do_huy: reason });
}

export function uploadStocktakeAttachments(
  code: string,
  files: File[],
  onProgress?: (fileIndex: number, progress: UploadProgress) => void,
  hooks: UploadHooks = {},
): Promise<{ uploaded: WarehouseAttachment[]; failed: Array<{ fileName: string; message: string }> }> {
  return uploadAttachmentsAt(stocktakePath(code), files, onProgress, hooks);
}

export function deleteStocktakeAttachment(code: string, fileId: string): Promise<WarehouseAttachment[]> {
  return request<WarehouseAttachment[]>("DELETE", `${stocktakePath(code)}/attachments/${encodeURIComponent(fileId)}`);
}
