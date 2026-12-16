/**
 * Người đang đăng nhập do BE trả kèm GET /api/auth/me (trường onlineUsers). Chỉ có tên + email, không có trang đang xem
 * (người dùng chốt 02/12/2026).
 */
export interface OnlineUser {
  id: number;
  name: string;
  email: string | null;
  isMe: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Chuẩn hoá một dòng người online từ BE; dòng sai dạng thì bỏ. */
export function normalizeOnlineUser(row: unknown): OnlineUser | null {
  if (!isRecord(row)) return null;
  const id = Number(row.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const name = String(row.name ?? "").trim() || `#${id}`;
  return {
    id,
    name,
    email: String(row.email ?? "").trim() || null,
    isMe: row.isMe === true,
  };
}

/** Danh sách từ response /me; thiếu / sai dạng (BE bản cũ) thì rỗng. */
export function normalizeOnlineUsers(value: unknown): OnlineUser[] {
  if (!Array.isArray(value)) return [];
  return value.map(normalizeOnlineUser).filter((user): user is OnlineUser => user !== null);
}

/** Người khác đang online (bỏ chính mình — avatar của mình đã ở góc header), theo tên để thứ tự avatar không nhảy. */
export function othersOnline(users: OnlineUser[]): OnlineUser[] {
  return users
    .filter((user) => !user.isMe)
    .sort((a, b) => a.name.localeCompare(b.name, "vi") || a.id - b.id);
}
