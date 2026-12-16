// Chạy thử các việc tự động 8h sáng — BE /api/viec-tu-dong (be/src/routes/dailyJobRoutes.js, dailyJobService). Chỉ tài khoản users.id = 1
// (người dùng chốt 27/11/2026: trang để test). Việc chạy nền trong hàng đợi chung của lượt 8h; trang hỏi tiến độ bằng fetchDailyJobStatus.
import { getStoredUser } from "@/services/authApi";
import { backendApiUrl } from "@/services/backendApiUrl";
import { createHttpApiError, createNetworkApiError, parseApiResponse } from "@/utils/apiError";

const SCOPE = "Việc tự động";

/** Tài khoản được thấy / gọi trang chạy thử (khớp BE dailyJobController TEST_USER_ID). */
export const DAILY_JOB_TEST_USER_ID = 1;

/**
 * eta / eirLogs: xuất sheet; driveFolders: chuyển thư mục Drive cũ sang cấu trúc mới (một lần, BE DEPLOY.md 8.63) — chỉ chạy khi bấm riêng (không thuộc
 * lượt 8h / nút chạy cả lượt).
 */
export type DailyJobStep = "documents" | "allocation" | "reminders" | "eta" | "eirLogs" | "driveFolders";

export interface DailyJobResult {
  key: DailyJobStep;
  name: string;
  value?: Record<string, unknown>;
  error?: string;
  attempts?: number;
}

export interface DailyJobRun {
  running: boolean;
  trigger: "schedule" | "manual";
  steps: DailyJobStep[];
  current: DailyJobStep | null;
  startedAt: string;
  finishedAt: string | null;
  results: DailyJobResult[];
}

export interface DailyJobStatus {
  busy: boolean;
  steps: DailyJobStep[];
  lastRun: DailyJobRun | null;
}

async function request(method: "GET" | "POST", path: string, body?: unknown): Promise<DailyJobStatus> {
  const apiPath = `/api/viec-tu-dong${path}`;
  const token = getStoredUser()?.token?.trim();
  let response: Response;
  try {
    response = await fetch(backendApiUrl(apiPath), {
      method,
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (error instanceof TypeError) throw createNetworkApiError(SCOPE, method, apiPath, error);
    throw error;
  }
  const { data, nonJsonPreview } = await parseApiResponse(response);
  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("xnk:auth-expired"));
    throw createHttpApiError(SCOPE, method, apiPath, response, data, nonJsonPreview);
  }
  return (data as { data: DailyJobStatus }).data;
}

/** Lượt gần nhất + hàng đợi có bận không. */
export function fetchDailyJobStatus(): Promise<DailyJobStatus> {
  return request("GET", "/trang-thai");
}

/** Chạy một việc (hoặc "all" = cả lượt 8h) — BE chạy nền, trả trạng thái ngay. */
export function runDailyJob(step: DailyJobStep | "all"): Promise<DailyJobStatus> {
  return request("POST", "/chay", { buoc: step });
}
