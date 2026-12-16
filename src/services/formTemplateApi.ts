// Tab Biểu mẫu — gọi BE /api/bieu-mau (be/src/routes/formTemplateRoutes.js), quyền formTemplates:view. Mẫu chứng từ HTML nằm trong code BE
// (src/templates/bieu-mau/), tab chỉ xem: danh mục, trang xem trước (dữ liệu mẫu), tải hợp đồng nguyên tắc (Word) theo khách.
import { getStoredUser } from "@/services/authApi";
import { backendApiUrl } from "@/services/backendApiUrl";
import { createHttpApiError, createInvalidResponseError, createNetworkApiError, parseApiResponse } from "@/utils/apiError";

const SCOPE = "Biểu mẫu";
const BASE = "/api/bieu-mau";

export type FormTemplateCode =
  | "de-nghi-thanh-toan" | "phieu-nhap-kho" | "phieu-xuat-kho" | "bien-ban-kiem-ke" | "hop-dong-mua-trong-nuoc" | "hop-dong-ban-hang" | "hop-dong-nguyen-tac";

export interface FormTemplate {
  ma: FormTemplateCode;
  /** Đường dẫn file mẫu trong BE (để IT sửa). */
  file: string;
  /** "in": trang In / Tải PDF · "word": tải file Word. */
  kieu: "in" | "word";
}

export interface FormCustomer {
  id_khach_hang: string;
  ten_khach_hang: string;
  ma_so_thue: string | null;
}

const authHeader = (): Record<string, string> => {
  const token = getStoredUser()?.token?.trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

async function send(path: string, accept: string): Promise<Response> {
  const apiPath = `${BASE}${path}`;
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), { method: "GET", headers: { Accept: accept, ...authHeader() }, cache: "no-store" });
  } catch (error) {
    if (error instanceof TypeError) throw createNetworkApiError(SCOPE, "GET", apiPath, error);
    throw error;
  }
  if (response.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("xnk:auth-expired"));
  if (!response.ok) {
    const { data, nonJsonPreview } = await parseApiResponse(response);
    throw createHttpApiError(SCOPE, "GET", apiPath, response, data, nonJsonPreview);
  }
  return response;
}

async function json<T>(path: string): Promise<T> {
  const response = await send(path, "application/json");
  const { data, nonJsonPreview } = await parseApiResponse(response);
  if (!data || typeof data !== "object" || !("data" in data)) throw createInvalidResponseError(SCOPE, "GET", `${BASE}${path}`, nonJsonPreview);
  return (data as { data: T }).data;
}

export const listFormTemplates = () => json<FormTemplate[]>("");
export const listFormCustomers = () => json<FormCustomer[]>("/khach-hang");

/** Trang xem trước của mẫu (HTML, dữ liệu mẫu). */
export async function fetchFormPreviewHtml(code: FormTemplateCode): Promise<string> {
  return (await send(`/${encodeURIComponent(code)}/xem`, "text/html, application/json")).text();
}

/** Hợp đồng nguyên tắc (Word) cho một khách. so trống = để chấm ghi tay; ngay YYYY-MM-DD trống = hôm nay. */
export async function downloadFrameworkContract(input: { khach: string; so?: string; ngay?: string }): Promise<{ blob: Blob; fileName: string }> {
  const query = new URLSearchParams({ khach: input.khach, ...(input.so ? { so: input.so } : {}), ...(input.ngay ? { ngay: input.ngay } : {}) });
  const response = await send(`/hop-dong-nguyen-tac?${query.toString()}`, "application/msword, application/json");
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(response.headers.get("content-disposition") || "")?.[1];
  let fileName = "HD_NGUYEN_TAC.doc";
  if (encoded) {
    try { fileName = decodeURIComponent(encoded); } catch { /* giữ tên mặc định */ }
  }
  return { blob: await response.blob(), fileName };
}
