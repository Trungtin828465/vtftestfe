// Danh mục sản phẩm công ty (BE danh_muc_san_pham, CRUD /api/danh-muc-san-pham) — dữ liệu chuẩn để đối chiếu / lưu trữ: quy cách và ghi nhớ
// đều nằm trong bảng này. Dòng hàng mang mã + danh sách quy cách (be/sql/migrations/nang_cap_db_host.sql phần B).
// Quy cách chỉ là chữ (không nhãn / nhóm): người phụ trách tự viết, đọc là hiểu, vd "90vl / 4D".

/** Ghi nhớ của mã (BE tự ghi khi người dùng chọn mã cho dòng hàng): tên hàng NCC / item code nhà máy đã gặp, kèm quy cách. */
export interface ProductMemory {
  ten?: Array<{ ten: string; quy_cach?: string[] | null }>;
  ma_hang_nha_may?: Array<{ nha_may: string; ma: string; quy_cach?: string[] | null }>;
}

export interface ProductRecord {
  /** Mã sản phẩm công ty = <species>-<cut_no>-<chữ đầu state>, vd PK-1604-F. BE sinh, không đổi. */
  vtf_itemcode: string;
  ref_code: string;
  species: string;
  cut_no: string;
  state: string;
  group_en?: string | null;
  group_vn?: string | null;
  name_en: string;
  name_vn: string;
  /** Tên tiếng Việt gốc: tên rõ ràng cho người mua, dùng khai báo kiểm dịch + in tem phụ + hiện khi chọn mã (người dùng chốt 27/11/2026). Trống → name_vn. */
  name_vn_goc?: string | null;
  cate_id?: string | null;
  unit?: string | null;
  status: "Active" | "Inactive";
  /** Danh sách quy cách của mã, vd ["90vl / 4D", "95vl / 5D"]; [] = không có quy cách. */
  thuoc_tinh_kha_dung?: string[] | null;
  ghi_nho?: ProductMemory | null;
}

/** Mã + quy cách trên dòng hàng (dòng item code đơn quốc tế, dòng đơn trong nước). Chỉ đọc qua CRUD. */
export interface ProductCodeFields {
  vtf_itemcode?: string | null;
  /** Một hoặc nhiều quy cách trong danh sách của mã (theo thứ tự danh mục); null = mã không có quy cách / chưa chọn. */
  quy_cach?: string[] | null;
}

/** Gợi ý cho một dòng: mã + quy cách đoán được (du_quy_cach = false: nhận ra mã nhưng chưa rõ quy cách), kèm 3 mã theo tên. */
export interface ProductCodeSuggestion {
  vtf_itemcode: string | null;
  quy_cach: string[] | null;
  du_quy_cach: boolean;
  cach: string | null;
  products: Array<{ vtf_itemcode: string; score: number; confident?: boolean; name_vn: string | null; name_en: string | null }>;
}
