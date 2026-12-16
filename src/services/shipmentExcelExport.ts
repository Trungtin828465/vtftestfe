// xlsx (SheetJS) lớn: chỉ nạp khi thật sự tạo file (buildShipmentWorkbook), không đóng gói vào trang danh sách đơn.
import type { WorkBook } from "xlsx";

type XlsxModule = typeof import("xlsx");
import type { ReturnItem, Shipment } from "@/types/shipment";

/** Tên / mã nhà máy (bảng nha_may) của một dòng item code. */
function factoryOf(shipment: Shipment, id: string | null | undefined) {
  return id ? shipment.database?.factories?.find((factory) => factory.id_nha_may === id) : undefined;
}
const factoryNameOf = (shipment: Shipment, id: string | null | undefined) => factoryOf(shipment, id)?.ten_nha_may || "";
const factoryCodeOf = (shipment: Shipment, id: string | null | undefined) => factoryOf(shipment, id)?.ma_nha_may || "";

export type ReturnItemsByOrder = Record<string, ReturnItem[]>;

function excelValue(value: unknown): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "string") return value;
  return JSON.stringify(value);
}

function joinValues(values: unknown[]): string {
  return values.map((value) => String(value ?? "").trim()).filter(Boolean).join(" | ");
}

function contractDateKey(value: unknown): number {
  const raw = String(value ?? "").trim();
  if (!raw) return Number.POSITIVE_INFINITY;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const timestamp = Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(timestamp) ? Number.POSITIVE_INFINITY : timestamp;
  }
  const slash = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!slash) return Number.POSITIVE_INFINITY;
  const first = Number(slash[1]);
  const second = Number(slash[2]);
  const day = first > 12 ? first : second;
  const month = first > 12 ? second : first;
  const timestamp = Date.UTC(Number(slash[3]), month - 1, day);
  return Number.isNaN(timestamp) ? Number.POSITIVE_INFINITY : timestamp;
}

function sortByContractDate(shipments: Shipment[]): Shipment[] {
  return shipments
    .map((shipment, index) => ({ shipment, index }))
    .sort((left, right) => (
      contractDateKey(left.shipment.database?.purchase?.ngay_hop_dong)
      - contractDateKey(right.shipment.database?.purchase?.ngay_hop_dong)
      || left.index - right.index
    ))
    .map(({ shipment }) => shipment);
}

function addSheet(XLSX: XlsxModule, workbook: WorkBook, name: string, rows: Array<Record<string, unknown>>) {
  const safeRows = rows.length > 0 ? rows : [{ "Thông tin": "Không có dữ liệu" }];
  const normalized = safeRows.map((row) => Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, excelValue(value)]),
  ));
  const sheet = XLSX.utils.json_to_sheet(normalized);
  sheet["!cols"] = Object.keys(normalized[0] || {}).map(() => ({ wch: 22 }));
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}

function buildSummaryRows(shipments: Shipment[]): Array<Record<string, unknown>> {
  return shipments.flatMap((shipment) => {
    const details = shipment.database?.details || [null];
    const billRows = (shipment.database?.bills || []).flatMap((bill) => {
      const containerRows = bill.containers.length > 0 ? bill.containers : [null];
      return containerRows.flatMap((container) => {
        const transportRows = container?.transports?.length ? container.transports : [null];
        return transportRows.map((transport) => ({ bill, container, transport }));
      });
    });
    const relationRows = billRows.length > 0 ? billRows : [{ bill: null, container: null, transport: null }];

    return details.flatMap((detail) => relationRows.map(({ bill, container, transport }) => {
      const itemCodes = detail?.itemCodes || [];
      return {
        "ID mã đơn hàng": shipment.id,
        "Mã đơn hàng": shipment.orderCode,
        "Ngày tạo đơn": shipment.createdAt,
        "Mã INV": shipment.database?.purchase.ma_inv,
        "Ngày INV": shipment.database?.purchase.ngay_inv,
        "Tên hàng": detail?.ten_hang || shipment.shipName,
        "Nhà cung cấp": shipment.supplier,
        "Xuất xứ": shipment.origin,
        "Item code": joinValues(itemCodes.map((item) => item.item_code)),
        // Nhà máy theo từng dòng item code (bảng nha_may).
        "Mã nhà máy": joinValues(itemCodes.map((item) => factoryCodeOf(shipment, item.id_nha_may))),
        "Tên nhà máy": joinValues(itemCodes.map((item) => factoryNameOf(shipment, item.id_nha_may))),
        "Số lượng kiện": detail?.so_kien,
        "Số lượng NET": detail?.net_weight,
        "Đơn giá": detail?.don_gia,
        "Giá tổng": detail?.tong_gia,
        "Mã BL": bill?.ma_bl || shipment.bill,
        "Hãng tàu": bill?.carrier?.ten_hang_tau || bill?.id_hang_tau || shipment.vessel,
        "Cảng đến": bill?.cang_den || shipment.port,
        "ETA": bill?.eta || shipment.eta,
        "ETD": bill?.etd || shipment.etd,
        "Giai đoạn": shipment.flowStageLabel,
        "Chứng từ thiếu": shipment.missingDocs,
        "Mã container": container?.ma_container,
        "ID B/L - container": container?.id_bl_container,
        "ID vận chuyển": transport?.id_van_chuyen,
        "Ngày vận chuyển": transport?.ngay_van_chuyen,
        "Nơi đi": transport?.noi_di,
        "Nơi trả container": transport?.noi_tra_container,
        "Ghi chú vận chuyển": transport?.ghi_chu,
      };
    }));
  });
}

export async function buildShipmentWorkbook(shipments: Shipment[], returnItemsByOrder: ReturnItemsByOrder): Promise<WorkBook> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const orderedShipments = sortByContractDate(shipments);
  const orderCodes = [...new Set(orderedShipments.map((shipment) => shipment.orderCode).filter(Boolean))];

  addSheet(XLSX, workbook, "Tổng hợp XNK", buildSummaryRows(orderedShipments));

  addSheet(XLSX, workbook, "Chi tiết mua hàng", orderedShipments.flatMap((shipment) => (shipment.database?.details || []).map((detail) => ({
    "Mã đơn hàng": shipment.orderCode,
    "ID chi tiết": detail.id_chi_tiet,
    "Tên hàng": detail.ten_hang,
    "Số lượng kiện": detail.so_kien,
    "Đơn vị kiện": detail.don_vi_kien,
    "Số lượng NET": detail.net_weight,
    "Đơn giá": detail.don_gia,
    "Giá tổng": detail.tong_gia,
  }))));

  addSheet(XLSX, workbook, "Vận đơn", orderedShipments.flatMap((shipment) => (shipment.database?.bills || []).map((bill) => ({
    "Mã đơn hàng": shipment.orderCode,
    "Mã BL": bill.ma_bl,
    "Hãng tàu": bill.carrier?.ten_hang_tau || bill.id_hang_tau,
    "Cảng đi": bill.cang_di,
    "Cảng đến": bill.cang_den,
    "ETD": bill.etd,
    "ETA": bill.eta,
    "ATA": bill.ata,
  }))));

  addSheet(XLSX, workbook, "Container", orderedShipments.flatMap((shipment) => (shipment.database?.bills || []).flatMap((bill) => bill.containers.map((container) => ({
    "Mã đơn hàng": shipment.orderCode,
    "Mã BL": bill.ma_bl,
    "ID B/L - container": container.id_bl_container,
    "Mã container": container.ma_container,
    "Chi tiết hàng trong container": JSON.stringify(container.details || []),
  })))));

  addSheet(XLSX, workbook, "Vận chuyển", orderedShipments.flatMap((shipment) => (shipment.database?.bills || []).flatMap((bill) => bill.containers.flatMap((container) => container.transports.map((transport) => ({
    "Mã đơn hàng": shipment.orderCode,
    "Mã BL": bill.ma_bl,
    "Mã container": container.ma_container,
    "ID vận chuyển": transport.id_van_chuyen,
    "Ngày vận chuyển": transport.ngay_van_chuyen,
    "Nơi đi": transport.noi_di,
    "Nơi trả container": transport.noi_tra_container,
    "Ghi chú vận chuyển": transport.ghi_chu,
  }))))));

  addSheet(XLSX, workbook, "Trả công", orderCodes.flatMap((orderCode) => (returnItemsByOrder[orderCode] || []).map((item) => ({
    "Mã đơn hàng": orderCode,
    "ID vận chuyển": item.idVanChuyen,
    "ID B/L - container": item.idBlContainer,
    "Ngày trả công": item.ngay,
    "Số container": item.soCont,
    "Số HĐ": item.soHd,
    "Nơi đi": item.noiDi,
    "Nơi trả container": item.noiTraContainer,
    "Ghi chú": item.ghiChu,
  }))));

  addSheet(XLSX, workbook, "Chứng từ", orderedShipments.flatMap((shipment) => (shipment.documents || []).flatMap((document) => {
    const files = document.files?.length ? document.files : [{ fileUrl: document.url || "" }];
    return files.map((file) => ({
      "Mã đơn hàng": shipment.orderCode,
      "Mã chứng từ": document.id,
      "Tên chứng từ": document.name,
      "Trạng thái": document.status,
      "Tên file": file.fileName,
      "Đường dẫn file": file.fileUrl,
      "Ngày cập nhật": document.updatedAt,
    }));
  })));

  return workbook;
}

