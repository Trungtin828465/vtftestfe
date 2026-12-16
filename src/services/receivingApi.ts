// Tem phụ đơn quốc tế — BE /api/kho/tem-phu (be/src/routes/warehouseRoutes.js): tem của cả đơn, lấy thẳng từ hàng trong container (người dùng chốt
// 25/11/2026: không cần yêu cầu nhập kho; đơn chưa có hàng trong container → 404 kèm câu hướng dẫn). Mỗi dòng một tem 50 × 40 mm.
// Người có quyền In tem phụ (auxLabelPrint) thấy In / Tải PDF / Tải SVG trên trang tem; người khác chỉ xem (BE dựng trang không nút).
// Trạng thái đã in = mua_hang.ngay_in_tem (BE DEPLOY.md 8.69). Quyền xem tem: xem đơn quốc tế.
import { getStoredUser } from "@/services/authApi";
import { backendApiUrl } from "@/services/backendApiUrl";
import { createHttpApiError, createInvalidResponseError, createNetworkApiError, parseApiResponse } from "@/utils/apiError";

const SCOPE = "Tem phụ";

async function call(method: "GET" | "POST", apiPath: string, accept: string, body?: unknown): Promise<Response> {
  const token = getStoredUser()?.token?.trim();
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), {
      method,
      headers: {
        Accept: accept,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof TypeError) throw createNetworkApiError(SCOPE, method, apiPath, error);
    throw error;
  }
  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("xnk:auth-expired"));
    const { data, nonJsonPreview } = await parseApiResponse(response);
    throw createHttpApiError(SCOPE, method, apiPath, response, data, nonJsonPreview);
  }
  return response;
}

async function json<T>(method: "GET" | "POST", apiPath: string, body?: unknown): Promise<T> {
  const response = await call(method, apiPath, "application/json", body);
  const { data, nonJsonPreview } = await parseApiResponse(response);
  if (!data || typeof data !== "object" || !("data" in data)) throw createInvalidResponseError(SCOPE, method, apiPath, nonJsonPreview);
  return (data as { data: T }).data;
}

/**
 * HTML trang tem phụ của cả đơn. Nhiều hợp đồng (hộp "In tem phụ nhiều HĐ" ở trang chủ): một trang, tem nối theo thứ tự; hợp đồng không in được
 * BE bỏ qua và ghi chú trên trang. `preview`: trang chỉ xem (khung xem trước — FE tự gọi LABEL_PDF để tải file in).
 */
export async function fetchLabelsHtml(contracts: string | string[], options: { preview?: boolean } = {}): Promise<string> {
  const params = new URLSearchParams();
  for (const contract of Array.isArray(contracts) ? contracts : [contracts]) params.append("ma_hop_dong", contract);
  if (options.preview) params.set("xem_truoc", "1");
  return (await call("GET", `/api/kho/tem-phu?${params.toString()}`, "text/html, application/json")).text();
}

/** Điều kiện in tem của một hợp đồng (BE receivingService.labelEligibility). */
export interface LabelEligibility {
  ma_hop_dong: string;
  /** Số tem (dòng hàng trong container chưa bán trên biển). */
  so_tem: number;
  du_dieu_kien: boolean;
  /** Phần còn thiếu, ghi ngắn ("Chưa có mã công ty", "Chưa có nhà máy"…) khi chưa đủ điều kiện. */
  ly_do: string[];
  /** Lúc đánh dấu đã in (ISO); null = chưa in. */
  ngay_in_tem: string | null;
}

/** Hợp đồng chưa huỷ có hàng trong container (chưa bán trên biển): đủ điều kiện in tem hay chưa + đã in chưa — chỉ đọc. */
export async function getLabelEligibility(): Promise<LabelEligibility[]> {
  const rows = await json<unknown>("GET", "/api/kho/tem-phu/du-dieu-kien");
  if (!Array.isArray(rows)) throw createInvalidResponseError(SCOPE, "GET", "/api/kho/tem-phu/du-dieu-kien", "");
  return rows.map((row) => ({
    ma_hop_dong: String(row?.ma_hop_dong ?? ""),
    so_tem: Number(row?.so_tem) || 0,
    du_dieu_kien: row?.du_dieu_kien === true,
    ly_do: Array.isArray(row?.ly_do) ? row.ly_do.map(String) : [],
    ngay_in_tem: typeof row?.ngay_in_tem === "string" && row.ngay_in_tem ? row.ngay_in_tem : null,
  }));
}

/** Đánh dấu đã in tem (printed = true) / gỡ trạng thái (false, khi bấm nhầm). Quyền auxLabelPrint; BE ghi nhật ký. */
export async function setLabelsPrinted(contracts: string[], printed: boolean): Promise<Array<{ ma_hop_dong: string; ngay_in_tem: string | null }>> {
  return json("POST", "/api/kho/tem-phu/da-in", { ma_hop_dong: contracts, da_in: printed });
}
