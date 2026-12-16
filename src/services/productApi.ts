// Mã sản phẩm công ty + quy cách trên dòng hàng — gọi BE /api/ma-san-pham (be/src/routes/productCodeRoutes.js). Danh mục sản phẩm (kèm quy
// cách và ghi nhớ) đọc qua listCatalogRows(databaseEndpoints.products) (CRUD /api/danh-muc-san-pham).
// - Gợi ý: quyền xem đơn quốc tế / trong nước / danh mục sản phẩm.
// - Chọn / đổi mã + quy cách: quyền sửa đơn quốc tế (shipments:edit) hoặc đơn trong nước (domesticPurchases:edit). Quy cách mới → BE thêm vào
//   danh mục; BE tự ghi nhớ tên hàng NCC (+ item code nhà máy ở đơn quốc tế) vào mã để lần sau tự điền.
// - Xoá ghi nhớ sai: quyền sửa danh mục sản phẩm.
import { getStoredUser } from "@/services/authApi";
import { backendApiUrl } from "@/services/backendApiUrl";
import { createHttpApiError, createInvalidResponseError, createNetworkApiError, parseApiResponse } from "@/utils/apiError";
import type { ProductCodeFields, ProductCodeSuggestion } from "@/types/product";

const SCOPE = "Mã sản phẩm";
type JsonRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is JsonRecord => typeof value === "object" && value !== null && !Array.isArray(value);

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const apiPath = `/api/ma-san-pham${path}`;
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
  if (!response.ok || (isRecord(data) && data.success === false)) throw createHttpApiError(SCOPE, method, apiPath, response, data, nonJsonPreview);
  if (!isRecord(data) || !("data" in data)) throw createInvalidResponseError(SCOPE, method, apiPath, nonJsonPreview);
  return data.data as T;
}

/** Mã + quy cách người dùng chọn cho một dòng (quy cách null với mã không có quy cách). */
export interface ProductCodeChoice {
  vtf_itemcode: string;
  /** Một hoặc nhiều quy cách; null với mã không có quy cách. */
  quy_cach: string[] | null;
}

/** Kết quả chọn mã: các quy cách mới đã thêm vào danh mục + thứ BE đã ghi nhớ. */
export interface ProductCodeResult {
  added: string[];
  memory: { ten: string | null; ma_hang_nha_may: { nha_may: string; ma: string } | null };
}

/** Gợi ý cho một dòng hàng (tên hàng NCC, nhà máy + item code nếu có). */
export function suggestProductCode(input: { name: string; factoryName?: string | null; itemCode?: string | null }): Promise<ProductCodeSuggestion> {
  const query = new URLSearchParams({ ten: input.name, nha_may: input.factoryName || "", item_code: input.itemCode || "" });
  return request<ProductCodeSuggestion>("GET", `/goi-y?${query.toString()}`);
}

/** Đơn quốc tế: theo dòng item code, hoặc theo dòng hàng khi dòng hàng chưa có dòng item code (BE tạo dòng trống). */
export function confirmInternationalProductCode(
  target: { id_item_code?: string; id_chi_tiet?: string },
  /** ten_thu_y = tên kiểm dịch của riêng đơn này; lam_ten_mac_dinh = dùng luôn làm tên mặc định của mã cho đơn sau (BE chỉ nhận khi có catalogProducts:edit). */
  choice: ProductCodeChoice & { ten_thu_y?: string; lam_ten_mac_dinh?: boolean },
): Promise<ProductCodeResult & { item: ProductCodeFields & { id_item_code: string } }> {
  return request("POST", "/quoc-te/xac-nhan", { ...target, ...choice });
}

export function confirmDomesticProductCode(lineId: number, choice: ProductCodeChoice): Promise<ProductCodeResult & { line: ProductCodeFields & { id_chi_tiet: number } }> {
  return request("POST", "/trong-nuoc/xac-nhan", { id_chi_tiet: lineId, ...choice });
}

/** Xoá một ghi nhớ sai của mã: tên NCC đã gặp hoặc item code nhà máy đã gặp. */
export function removeProductCodeMemory(
  vtfItemcode: string,
  memory: { loai: "ten"; gia_tri: string } | { loai: "ma_hang_nha_may"; gia_tri: { nha_may: string; ma: string } },
): Promise<{ vtf_itemcode: string }> {
  return request("POST", "/ghi-nho/xoa", { vtf_itemcode: vtfItemcode, ...memory });
}
