import type { SupplierType } from "@/utils/supplierType";
import type { ProductCodeFields } from "@/types/product";

/** Một người liên hệ của nhà cung cấp (phần tử của cột JSONB nha_cung_cap.lien_he). */
export interface SupplierContact {
  ten_nguoi_lien_he?: string | null;
  email?: string | null;
  so_dien_thoai?: string | null;
}

export interface SupplierRecord {
  id_ncc: string;
  ten_ncc: string;
  quoc_gia?: string | null;
  /** Ẩn (không có trong response) khi tài khoản không có quyền supplierContact. */
  dia_chi?: string | null;
  lien_he?: SupplierContact[] | null;
  /** Loại nhà cung cấp: quoc_te / trung_gian (trader, ô chọn nhà máy hiện mọi nhà máy) / trong_nuoc — utils/supplierType.ts. */
  loai_ncc?: SupplierType | null;
  /** Thông tin pháp lý in trên hợp đồng mua trong nước (chỉ nhà cung cấp Trong nước; ẩn khi không có quyền supplierContact). */
  ma_so_thue?: string | null;
  so_dien_thoai?: string | null;
  nguoi_dai_dien?: string | null;
  chuc_vu?: string | null;
  so_tai_khoan?: string | null;
  ngan_hang?: string | null;
}

export interface CarrierRecord {
  id_hang_tau: string;
  ten_hang_tau: string;
  email?: string | null;
}

export interface WarehouseRecord {
  id_kho: string;
  ten_kho: string;
  email?: string | null;
  so_dien_thoai?: string | null;
  dia_chi?: string | null;
}

export interface PurchaseRecord {
  ma_hop_dong: string;
  ngay_hop_dong?: string | null;
  ma_inv?: string | null;
  ngay_inv?: string | null;
  id_ncc: string;
  is_deleted?: boolean;
}

export interface PurchaseDetailRecord {
  id_chi_tiet: string;
  ma_hop_dong: string;
  ten_hang: string;
  net_weight?: number | string | null;
  so_kien?: number | string | null;
  don_vi_kien?: string | null;
  don_gia?: number | string | null;
  tong_gia?: number | string | null;
}

/**
 * Dòng item code của dòng hàng; mỗi dòng một nhà máy (một đơn có thể nhiều item code / nhiều nhà máy). Mang mã sản phẩm công ty
 * (ProductCodeFields, chỉ đọc — đổi qua productApi).
 */
export interface PurchaseItemCodeRecord extends ProductCodeFields {
  id_item_code: string;
  id_chi_tiet: string;
  item_code: string;
  /** Nhà máy của dòng (khoá ngoại nha_may); tên / mã / quốc gia lấy từ bảng nhà máy. */
  id_nha_may?: string | null;
  /** Tên thú y của dòng lúc nhận (khai báo kiểm dịch, tem phụ, nhập kho); trống = theo tên kiểm dịch mặc định của mã. Chỉ đọc qua CRUD. */
  ten_thu_y?: string | null;
}

/** Nhà máy (bảng nha_may): mỗi dòng một cơ sở (tên + một mã + quốc gia), quản lý ở màn Nhà cung cấp. */
export interface FactoryRecord {
  id_nha_may: string;
  /** Nhà cung cấp sở hữu (1 NCC : N nhà máy); trống = nhà máy độc lập (vd chỉ mua qua trader). */
  id_ncc?: string | null;
  /** Tên chuẩn, viết hoa (đoạn NHÀ MÁY của SKU). Cùng tên nhiều cơ sở thì nhiều dòng. */
  ten_nha_may: string;
  /** Một mã nhà máy (được trống). Không trùng cặp (tên, mã). */
  ma_nha_may?: string | null;
  /** Nước đặt nhà máy = xuất xứ (có thể khác nước nhà cung cấp). */
  quoc_gia?: string | null;
}

export interface XnkRecord {
  id_xnk: string;
  ma_bl: string;
  ma_hop_dong: string;
  id_hang_tau: string;
  cang_di?: string | null;
  cang_den?: string | null;
  etd?: string | null;
  eta?: string | null;
  ata?: string | null;
  /** Số đơn đăng ký kiểm dịch / số tờ khai hải quan của B/L (nhập tay). */
  so_don_kiem_dich?: string | null;
  so_to_khai?: string | null;
}

export interface ContainerRecord {
  id_bl_container: string;
  id_xnk: string;
  ma_container: string;
}

export interface ContainerDetailRecord {
  id_chi_tiet_container: string;
  id_bl_container: string;
  id_item_code: string;
  so_kien?: number | string | null;
  don_vi_kien?: string | null;
  net_weight?: number | string | null;
  /** Kiểm dịch: số thùng mở kiểm (vẫn nhập kho) / lấy mẫu (không về kho) — nhập khi upload ảnh kiểm dịch. */
  so_thung_mo_kiem?: number | null;
  so_thung_lay_mau?: number | null;
}

export interface ContainerTransportRecord {
  id_van_chuyen: string;
  id_bl_container: string;
  ngay_van_chuyen?: string | null;
  /** Chặng container (đối soát chi phí — BE DEPLOY.md 8.78): nhà xe / xe / tài xế / kho nhận nằm ở YCN. */
  noi_di?: string | null;
  noi_tra_container?: string | null;
  ghi_chu?: string | null;
}

export interface DriveDocumentFileRecord {
  fileId?: string | null;
  fileName?: string | null;
  fileUrl: string;
  referenceCode?: string | null;
  idChiTiet?: string | null;
  requestId?: string | null;
  uploadedAt?: string | null;
  uploadedBy?: string | null;
  uploadedByEmail?: string | null;
  /** Thư mục container chứa file (TRA_CONT, INSPECTION). */
  folderId?: string | null;
  folderName?: string | null;
  /**
   * Ảnh hiện trường (INSPECTION): server chạy nền tạo bản có logo (JPG, thư mục GOOGLE_DRIVE_ID_IMG). pending = đang tạo,
   * done = có watermarkUrl (hiển thị bản này, không hiện file gốc), failed = không tạo được. Không có = file cũ, hiện như cũ.
   */
  watermarkStatus?: "pending" | "done" | "failed" | null;
  watermarkFileId?: string | null;
  watermarkUrl?: string | null;
}

export type DriveDocumentValue = string | Array<DriveDocumentFileRecord | string> | null;

export interface DriveDocumentRecord {
  order_code: string;
  pi?: DriveDocumentValue;
  inv?: DriveDocumentValue;
  pkl?: DriveDocumentValue;
  bl?: DriveDocumentValue;
  co?: DriveDocumentValue;
  hc?: DriveDocumentValue;
  don_kd?: DriveDocumentValue;
  an?: DriveDocumentValue;
  edo?: DriveDocumentValue;
  cpn?: DriveDocumentValue;
  inspection?: DriveDocumentValue;
  /** Chứng từ phát sinh (PS). */
  ps?: DriveDocumentValue;
  bb_lm?: DriveDocumentValue;
  phi_tk?: DriveDocumentValue;
  thue_nk?: DriveDocumentValue;
  tk?: DriveDocumentValue;
  "15b"?: DriveDocumentValue;
  qdtq?: DriveDocumentValue;
  mv?: DriveDocumentValue;
  tra_cong?: DriveDocumentValue;
  status?: number | string | null;
  date_time?: string | null;
}

export interface NotificationRecord {
  id_thong_bao?: string | number;
  name?: string | null;
  order_code?: string | null;
  type?: string | null;
  mss_docs?: string | null;
  status?: number | string | null;
  update_by?: string | null;
  date_time?: string | null;
}

export interface PostgresShipmentRelations {
  purchase: PurchaseRecord;
  supplier?: SupplierRecord;
  /** Nhà máy của các dòng item code của đơn (theo id_nha_may). */
  factories?: FactoryRecord[];
  /** Đơn bán trên biển có hàng của hợp đồng này (chữ "i" ở danh sách XNK). */
  seaSales?: SeaSaleRecord[];
  details: Array<PurchaseDetailRecord & { itemCodes: PurchaseItemCodeRecord[] }>;
  bills: Array<XnkRecord & {
    carrier?: CarrierRecord;
    containers: Array<ContainerRecord & {
      details: ContainerDetailRecord[];
      transports: Array<ContainerTransportRecord & { warehouse?: WarehouseRecord }>;
    }>;
  }>;
}

export interface PostgresShipmentSnapshot {
  suppliers: SupplierRecord[];
  carriers: CarrierRecord[];
  warehouses: WarehouseRecord[];
  /** Danh mục nhà máy (BE cũ chưa có thì thiếu). */
  factories?: FactoryRecord[];
  purchases: PurchaseRecord[];
  purchaseDetails: PurchaseDetailRecord[];
  itemCodes: PurchaseItemCodeRecord[];
  bills: XnkRecord[];
  containers: ContainerRecord[];
  containerDetails: ContainerDetailRecord[];
  transports: ContainerTransportRecord[];
  /** Có khi tải qua API gộp /shipment-snapshot (cùng request với các bảng trên). */
  driveDocuments?: DriveDocumentRecord[];
  /** Đơn bán trên biển theo hợp đồng nhập (BE salesOrderService.seaSalesByContract; BE cũ / tải từng bảng thì thiếu). */
  seaSales?: SeaSaleRecord[];
}

/** Một đơn bán trên biển có hàng của hợp đồng nhập: da_ban = đã có UNC, dang_ban = đang giữ hàng chờ UNC. */
export interface SeaSaleRecord {
  ma_hop_dong_nhap: string;
  ma_don_ban: string;
  so_thung: number;
  trang_thai: "dang_ban" | "da_ban";
}
