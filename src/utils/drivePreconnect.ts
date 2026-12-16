import { preconnect } from "react-dom";

// Mở sẵn kết nối (DNS + TLS) tới Google Drive khi vào trang có chứng từ, để lần mở file đầu tiên không phải chờ bắt tay mạng.
// Trình xem Drive (iframe drive.google.com) tải trang từ drive.google.com và mã / phông từ gstatic — trình duyệt dùng lại kết
// nối đã mở vì cùng trang web chứa iframe. Gọi trong lúc render của client component; React tự bỏ lần gọi trùng.
const DRIVE_ORIGINS = ["https://drive.google.com", "https://www.gstatic.com"];

export function preconnectGoogleDrive(): void {
  for (const origin of DRIVE_ORIGINS) preconnect(origin);
  preconnect("https://fonts.gstatic.com", { crossOrigin: "anonymous" });
}
