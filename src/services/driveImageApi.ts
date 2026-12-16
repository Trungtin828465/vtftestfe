import { backendApiUrl } from "@/services/backendApiUrl";

/** Chiều rộng ảnh xem nhanh: thường / phóng to (BE chỉ nhận 800, 1600, 2400). */
export const DRIVE_IMAGE_WIDTH = 1600;
export const DRIVE_IMAGE_ZOOM_WIDTH = 2400;

/**
 * Link ảnh của file Drive — file ảnh: ảnh xem nhanh; PDF / Office: ảnh trang đầu (BE /api/drive-image: đọc bằng Drive của
 * người đang đăng nhập, không cache ở server, trình duyệt giữ 1 ngày).
 * Dùng thẳng làm src của <img> (gateway nhận phiên đăng nhập từ cookie). Lỗi (không phải ảnh, không có quyền...) thì quay về
 * trình xem Google Drive.
 */
export function driveImageUrl(fileId: string, width = DRIVE_IMAGE_WIDTH): string {
  return backendApiUrl(`api/drive-image?id=${encodeURIComponent(fileId)}&w=${width}`);
}
