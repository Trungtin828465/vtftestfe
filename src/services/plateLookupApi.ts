// Tra biển số xe — BE GET /api/kho/tra-bien-so?bien_so= (be/src/services/plateHistoryService.js, người dùng chốt 05/12/2026: tra số xe là biết
// xe / tài xế đã chạy cho công ty chưa). Quyền warehouse xem hoặc containerTransport xem. Không còn danh mục nhà xe (08/12/2026).
import { getStoredUser } from "@/services/authApi";
import { backendApiUrl } from "@/services/backendApiUrl";
import { createHttpApiError, createInvalidResponseError, createNetworkApiError, parseApiResponse } from "@/utils/apiError";

const SCOPE = "Tra biển số";
const API_PATH = "/api/kho/tra-bien-so";

/** Một chuyến: YCN / YCX chưa huỷ (xe chỉ nhập trên yêu cầu — BE DEPLOY.md 8.78). */
export interface PlateTrip {
  nguon: "nhap" | "xuat";
  ngay: string | null;
  bien_so_xe: string | null;
  bien_so_khop: string[];
  nha_xe: string | null;
  ten_tai_xe: string | null;
  so_dien_thoai: string | null;
  kho: string | null;
  /** Số container (vận chuyển) hoặc số yêu cầu (YCN / YCX). */
  chung_tu: string | null;
  ma_hop_dong: string | null;
  /** NCC (YCN) / khách hàng (YCX). */
  doi_tac: string | null;
  trang_thai: string | null;
}

export interface PlateHistory {
  tu_khoa: string;
  tom_tat: { tong_chuyen: number; lan_dau: string | null; lan_cuoi: string | null; tai_xe: string[]; nha_xe: string[]; bien_so: string[] };
  chuyen: PlateTrip[];
}

/** Khoá so khớp như BE (utils/plateLookup.plateKey): viết hoa, chỉ chữ + số. */
export const plateKey = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const PLATE_MIN_LENGTH = 4;

export async function lookupPlate(plate: string): Promise<PlateHistory> {
  const apiPath = `${API_PATH}?${new URLSearchParams({ bien_so: plate })}`;
  const token = getStoredUser()?.token?.trim();
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), {
      headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof TypeError) throw createNetworkApiError(SCOPE, "GET", apiPath, error);
    throw error;
  }
  if (response.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("xnk:auth-expired"));
  const { data, nonJsonPreview } = await parseApiResponse(response);
  if (!response.ok) throw createHttpApiError(SCOPE, "GET", apiPath, response, data, nonJsonPreview);
  if (typeof data !== "object" || data === null || !("data" in data)) throw createInvalidResponseError(SCOPE, "GET", apiPath, nonJsonPreview);
  return (data as { data: PlateHistory }).data;
}
