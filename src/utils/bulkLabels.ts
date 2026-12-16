// In tem phụ nhiều hợp đồng một lượt (hộp "In tem phụ nhiều HĐ" ở trang chủ — người dùng chốt 07/12/2026). Hàm thuần: chọn đơn có hàng trong
// container từ danh sách đơn đã tải, lọc theo ô tìm. BE: GET /api/kho/tem-phu?ma_hop_dong=A&ma_hop_dong=B (bỏ qua hợp đồng không in được, ghi
// chú trên trang tem). Test: tests/bulkLabels.test.mjs (không import "@/" vì test chạy bằng node).
import type { Shipment } from "@/types/shipment";

/** Số hợp đồng tối đa một lượt (đồng bộ BE receivingService.MAX_LABEL_CONTRACTS). */
export const MAX_LABEL_CONTRACTS = 50;

export interface LabelCandidate {
  /** Số hợp đồng gửi BE. */
  contract: string;
  shipment: Shipment;
  supplier: string;
  /** Số dòng hàng trong container (≈ số tem; BE bỏ dòng đã bán trên biển). */
  lines: number;
  containers: string[];
}

/** Đơn cần in tem: chưa huỷ, chưa hoàn thành (người dùng chốt 07/12/2026), có hàng trong container (tab Chi tiết). Giữ thứ tự danh sách. */
export function labelCandidates(shipments: Shipment[]): LabelCandidate[] {
  const list: LabelCandidate[] = [];
  for (const shipment of shipments) {
    if (shipment.status === "cancelled" || shipment.status === "completed" || shipment.database?.purchase?.is_deleted === true) continue;
    let lines = 0;
    const containers: string[] = [];
    for (const bill of shipment.database?.bills || []) {
      for (const container of bill.containers || []) {
        const count = (container.details || []).length;
        if (!count) continue;
        lines += count;
        if (container.ma_container) containers.push(container.ma_container);
      }
    }
    if (!lines) continue;
    const contract = String(shipment.database?.purchase?.ma_hop_dong || shipment.orderCode || "").trim();
    if (!contract) continue;
    list.push({ contract, shipment, supplier: shipment.supplier || "", lines, containers });
  }
  return list;
}

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** Lọc theo số hợp đồng / nhà cung cấp / số container (không dấu, không phân biệt hoa thường; nhiều từ = phải khớp hết). */
export function filterLabelCandidates(list: LabelCandidate[], query: string): LabelCandidate[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((item) => {
    const text = fold([item.contract, item.supplier, ...item.containers].join(" "));
    return words.every((word) => text.includes(word));
  });
}

export interface PrintedLabelCandidate extends LabelCandidate {
  /** Lúc đánh dấu đã in (ISO). */
  printedAt: string;
}

export interface BlockedLabelCandidate extends LabelCandidate {
  /** Phần còn thiếu, ghi ngắn (BE: "Chưa có mã công ty", "Chưa có nhà máy"…). */
  reasons: string[];
}

export interface LabelTabs {
  /** Tab "In tem": đủ điều kiện, chưa in. */
  toPrint: LabelCandidate[];
  /** Tab "Đã in": đủ điều kiện, đã đánh dấu in (mới in đứng trước). */
  printed: PrintedLabelCandidate[];
  /** Tab "Chưa đủ dữ liệu": còn dòng thiếu mã SP / SKU / tên tiếng Việt. */
  blocked: BlockedLabelCandidate[];
}

/**
 * Chia đơn vào 3 tab theo điều kiện in tem của BE (GET /api/kho/tem-phu/du-dieu-kien). Số dòng = số tem BE tính (đã bỏ hàng bán trên biển).
 * Hợp đồng BE không trả (chỉ còn hàng đã bán trên biển…) bỏ luôn.
 */
export function splitLabelTabs(
  list: LabelCandidate[],
  eligibility: Array<{ ma_hop_dong: string; so_tem: number; du_dieu_kien: boolean; ly_do: string[]; ngay_in_tem?: string | null }>,
): LabelTabs {
  const byContract = new Map(eligibility.map((item) => [item.ma_hop_dong.trim(), item]));
  const tabs: LabelTabs = { toPrint: [], printed: [], blocked: [] };
  for (const item of list) {
    const check = byContract.get(item.contract);
    if (!check || check.so_tem <= 0) continue;
    const next = { ...item, lines: check.so_tem };
    if (!check.du_dieu_kien) tabs.blocked.push({ ...next, reasons: check.ly_do });
    else if (check.ngay_in_tem) tabs.printed.push({ ...next, printedAt: check.ngay_in_tem });
    else tabs.toPrint.push(next);
  }
  tabs.printed.sort((a, b) => b.printedAt.localeCompare(a.printedAt));
  return tabs;
}
