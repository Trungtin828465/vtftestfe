import { backendApiUrl } from "@/services/backendApiUrl";
import type { OnlineUser } from "@/utils/presence";

/**
 * Người đang đăng nhập (avatar trên header). Không có request riêng: danh sách đi kèm GET /api/auth/me
 * (`fetchCurrentUser` gọi `publishOnlineUsers`), header đọc bằng `subscribeOnlineUsers` / `getOnlineUsersSnapshot`.
 */
const LEAVE_PATH = "/api/presence/leave";
const EMPTY: OnlineUser[] = [];

let onlineUsers: OnlineUser[] = EMPTY;
const listeners = new Set<() => void>();

export function publishOnlineUsers(users: OnlineUser[]): void {
  onlineUsers = users.length ? users : EMPTY;
  listeners.forEach((listener) => listener());
}

export function subscribeOnlineUsers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getOnlineUsersSnapshot(): OnlineUser[] {
  return onlineUsers;
}

export function getServerOnlineUsersSnapshot(): OnlineUser[] {
  return EMPTY;
}

/**
 * Bấm Đăng xuất: báo BE bỏ mình khỏi danh sách ngay (không chờ hết hạn 15 phút). keepalive để request vẫn đi khi trang
 * chuyển về màn đăng nhập. Lỗi bỏ qua: BE tự bỏ sau 15 phút không hoạt động.
 */
export function leavePresence(token: string): void {
  void fetch(backendApiUrl(LEAVE_PATH), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    keepalive: true,
  }).catch(() => undefined);
}
