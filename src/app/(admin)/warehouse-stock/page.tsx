import { redirect } from "next/navigation";

// Tồn kho là tab thứ 3 của Kho › Yêu cầu nhập xuất (người dùng chốt 21/11/2026). Giữ đường dẫn cũ cho link / dấu trang đã lưu.
export default function WarehouseStockRedirect() {
  redirect("/warehouse-slips?tab=ton");
}
