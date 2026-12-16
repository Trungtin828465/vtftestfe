import type { Shipment, ShipmentJourneyFilter } from "@/types/shipment";

/**
 * Hành trình của đơn cho ô lọc trang chủ (người dùng chốt 30/11/2026), mốc là đơn đăng ký kiểm dịch (DON_KD) — không dựa vào cột
 * Trạng thái (cột đó theo "chứng từ đầu tiên còn thiếu", đơn có DON_KD mà thiếu CO vẫn hiện "Vận chuyển trên biển"). Đơn đã hủy /
 * hoàn thành: null. Chưa có DON_KD = "not_arrived" (Chưa về cảng: đang lên đơn + đang trên biển); có DON_KD = "arrived" (Đã cập
 * cảng: kiểm dịch / khai báo / thông quan / giao hàng). Mỗi đơn đúng một ô: Chưa về cảng + Đã cập cảng + Hoàn thành + đơn hủy = Tổng.
 */
export function shipmentJourney(shipment: Pick<Shipment, "status" | "documents">): ShipmentJourneyFilter | null {
  if (shipment.status === "cancelled" || shipment.status === "completed") return null;
  return (shipment.documents || []).some((document) => document.id === "DON_KD" && document.status === "ok") ? "arrived" : "not_arrived";
}
