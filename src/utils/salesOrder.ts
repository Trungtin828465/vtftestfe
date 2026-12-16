// Bán hàng (demo) — hàm thuần phía FE (khớp BE utils/salesOrder.js + warehouseSlipService.issueKg): bản nháp đơn từ các lô chọn ở tồn kho, kg ước
// tính theo tỉ lệ của lô (BE tính lại khi lưu), kiểm tra trước khi gửi, mã hoá lựa chọn lô trên URL. Test: tests/salesOrder.test.mjs.

/**
 * Số nhập tay: "1.234,5" / "1,234.5" / "40.000" (VN = số nguyên); trống → null; sai / âm → NaN. Giống utils/domesticPurchase.parseNumberInput — chép
 * lại vì test chạy bằng node (không hiểu đường dẫn "@/").
 */
export function parseNumberInput(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
  let text = String(value).replace(/\s+/g, "");
  if (!text) return null;
  if (text.includes(",") && text.includes(".")) {
    text = text.lastIndexOf(",") > text.lastIndexOf(".") ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  } else if (text.includes(",")) {
    text = /,\d{3}$/.test(text) ? text.replace(/,/g, "") : text.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, "");
  }
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : Number.NaN;
}

export interface SalesStockLike {
  id_kho: string;
  ten_kho?: string | null;
  id_lo: string;
  sku?: string | null;
  vtf_itemcode?: string | null;
  ten_hang: string;
  so_thung_kha_dung: number;
  so_kg_kha_dung: number;
  ma_hop_dong_nhap?: string | null;
  ma_container?: string | null;
  xuat_xu?: string | null;
  /** Loại sản phẩm (danh mục name_vn) — tab Hàng trong kho / giỏ hàng gộp theo loại. */
  loai_san_pham?: string | null;
  /** HSD / NSX kho báo (BE lo_hang.han_dung) — gợi ý lô HSD gần nhất. */
  han_dung?: { dong?: Array<{ han_su_dung?: string | null }> } | null;
}

/** Hàng trên biển (BE /ton-kho-tren-bien): dòng hàng trong container, bán cả dòng. */
export interface SeaStockLike {
  id_chi_tiet_container: string;
  ma_container: string;
  ma_hop_dong_nhap?: string | null;
  vtf_itemcode?: string | null;
  ten_hang: string;
  so_thung_kha_dung: number;
  so_kg_kha_dung: number;
  xuat_xu?: string | null;
}

/** Dòng hàng đang sửa (ô nhập giữ chuỗi). avail_* = tồn khả dụng của lô ở kho (giới hạn số thùng, tỉ lệ kg). Hàng trên biển: id_chi_tiet_container, kho / lô trống. */
export interface SalesLineDraft {
  key: string;
  id_chi_tiet_container: string;
  id_kho: string;
  ten_kho: string;
  id_lo: string;
  sku: string;
  vtf_itemcode: string;
  nguon: string;
  ten_hang: string;
  so_thung: string;
  don_gia: string;
  quy_cach_dong_goi: string;
  xuat_xu: string;
  avail_thung: number;
  avail_kg: number;
  /** Kg thực cân đã lưu (DEPLOY.md 8.83); có thì thành tiền theo số này. */
  kg_can?: number | null;
  /**
   * Ô kg cân đang nhập ở node 1 (người dùng chốt 09/12/2026 — nhập một lần, node 2 / giấy tờ dùng lại). Có (kể cả "") thì gửi BE so_kg_can ("" = chưa cân);
   * undefined (dòng vừa thêm từ kho) thì không gửi — BE giữ số cũ.
   */
  kg_can_text?: string;
  /** Loại sản phẩm của dòng (giỏ hàng xếp theo loại; ô chọn HĐ / lô cùng loại). Dòng của đơn đã lưu không có thì dùng ten_hang. Không gửi BE. */
  loai?: string;
}

export interface SalesDraft {
  ma_hop_dong: string;
  ngay_hop_dong: string;
  id_khach_hang: string;
  ghi_chu: string;
  /** Hình thức bán (chọn lúc tạo): trong_kho / tren_bien. Cách giao: cong_ty / khach_lay. */
  hinh_thuc_ban: "trong_kho" | "tren_bien";
  giao_hang: "cong_ty" | "khach_lay";
  lines: SalesLineDraft[];
}

/** Lựa chọn hàng trên biển trên URL /sales/new?bien=…: id dòng container nối dấu phẩy. */
export function parseSeaSelection(value: string | null | undefined): string[] {
  return [...new Set(String(value || "").split(",").map((item) => item.trim()).filter(Boolean))];
}

/** Dòng nháp từ hàng trên biển: bán cả dòng container (số thùng = PKL, không sửa). */
export function lineFromSea(row: SeaStockLike): SalesLineDraft {
  return {
    key: `bien|${row.id_chi_tiet_container}`,
    id_chi_tiet_container: row.id_chi_tiet_container,
    id_kho: "",
    ten_kho: row.ma_container,
    id_lo: "",
    sku: "",
    vtf_itemcode: row.vtf_itemcode || "",
    nguon: sourceText(row),
    ten_hang: row.ten_hang || "",
    so_thung: String(row.so_thung_kha_dung),
    don_gia: "",
    quy_cach_dong_goi: packingHint(row.so_thung_kha_dung, row.so_kg_kha_dung),
    xuat_xu: row.xuat_xu || "",
    avail_thung: Math.max(0, Number(row.so_thung_kha_dung) || 0),
    avail_kg: Math.max(0, Number(row.so_kg_kha_dung) || 0),
  };
}

export const lotKey = (row: { id_kho: string; id_lo: string }) => `${row.id_kho}|${row.id_lo}`;

// ---------- Bán theo loại sản phẩm (người dùng chốt 10/12/2026) ----------
// Tab Hàng trong kho chỉ hiện loại sản phẩm (danh mục name_vn) + tồn khả dụng; sale chốt được khách mới chọn HĐ / lô ở giỏ hàng (gợi ý sẵn lô HSD gần nhất).

/** Tên loại sản phẩm của một lô: danh mục name_vn; chưa có → tên hàng / mã. */
export const stockTypeName = (row: { loai_san_pham?: string | null; ten_hang?: string | null; vtf_itemcode?: string | null }) =>
  String(row.loai_san_pham || row.ten_hang || row.vtf_itemcode || "").trim();
/** Khoá so loại (bỏ dấu, chữ thường) — cùng tên khác hoa / dấu là một loại. */
export const stockTypeKey = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().trim();

/** Gộp lô theo loại sản phẩm: { key, name, cartons (tồn khả dụng), rows }, xếp theo tên. */
export function groupStockTypes<T extends SalesStockLike>(rows: T[]): Array<{ key: string; name: string; cartons: number; rows: T[] }> {
  const map = new Map<string, { key: string; name: string; cartons: number; rows: T[] }>();
  for (const row of rows) {
    const name = stockTypeName(row);
    const key = stockTypeKey(name);
    const group = map.get(key) || { key, name, cartons: 0, rows: [] };
    group.cartons += Math.max(0, Number(row.so_thung_kha_dung) || 0);
    group.rows.push(row);
    map.set(key, group);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

/** HSD gần nhất kho báo của lô ('YYYY-MM-DD' / 'YYYY-MM'); không có → null. */
const earliestExpiry = (row: SalesStockLike) => (row.han_dung?.dong || []).map((item) => item?.han_su_dung || "").filter(Boolean).sort()[0] || null;

/**
 * Lô gợi ý khi chọn một loại: lô còn hàng, chưa dùng (`used` = lotKey), HSD gần nhất trước (xuất HSD gần trước); lô chưa có HSD xếp sau; cùng HSD thì lô nhiều thùng
 * hơn. Không còn lô → null.
 */
export function suggestLot<T extends SalesStockLike>(rows: T[], used: Set<string> = new Set()): T | null {
  const candidates = rows.filter((row) => Number(row.so_thung_kha_dung) > 0 && !used.has(lotKey(row)));
  candidates.sort((a, b) => {
    const ea = earliestExpiry(a);
    const eb = earliestExpiry(b);
    if (ea !== eb) return ea === null ? 1 : eb === null ? -1 : ea.localeCompare(eb);
    return (Number(b.so_thung_kha_dung) || 0) - (Number(a.so_thung_kha_dung) || 0);
  });
  return candidates[0] || null;
}

/** Loại sản phẩm chọn ở tab Hàng trong kho, trên URL /sales/new?loai=…: tên loại nối "|". */
export const typeSelectionParam = (names: string[]) => names.join("|");
export function parseTypeSelection(value: string | null | undefined): string[] {
  return [...new Set(String(value || "").split("|").map((item) => item.trim()).filter(Boolean))];
}

/** Lựa chọn lô trên URL /sales/new?chon=…: "kho|lô" nối dấu phẩy. */
export function selectionParam(keys: string[]): string {
  return keys.join(",");
}
export function parseSelection(value: string | null | undefined): string[] {
  return [...new Set(String(value || "").split(",").map((item) => item.trim()).filter((item) => /^[^|]+\|[^|]+$/.test(item)))];
}

/** Quy cách gợi ý từ tỉ lệ kg / thùng của lô ("20 kg/thùng"); không tính được → "". */
export function packingHint(cartons: number, kg: number): string {
  if (!(cartons > 0) || !(kg > 0)) return "";
  const perCarton = Math.round((kg / cartons) * 100) / 100;
  return `${perCarton.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} kg/thùng`;
}

const sourceText = (row: { ma_hop_dong_nhap?: string | null; ma_container?: string | null }) => [row.ma_hop_dong_nhap, row.ma_container].filter(Boolean).join(" · ");

/** Dòng nháp từ một lô của tồn kho: tên hàng / xuất xứ / quy cách gợi ý tự điền, số thùng + giá để người dùng nhập. */
export function lineFromStock(row: SalesStockLike): SalesLineDraft {
  return {
    key: lotKey(row),
    id_chi_tiet_container: "",
    id_kho: row.id_kho,
    ten_kho: row.ten_kho || row.id_kho,
    id_lo: row.id_lo,
    sku: row.sku || "",
    vtf_itemcode: row.vtf_itemcode || "",
    nguon: sourceText(row),
    ten_hang: row.ten_hang || "",
    so_thung: "",
    don_gia: "",
    quy_cach_dong_goi: packingHint(row.so_thung_kha_dung, row.so_kg_kha_dung),
    xuat_xu: row.xuat_xu || "",
    avail_thung: Math.max(0, Number(row.so_thung_kha_dung) || 0),
    avail_kg: Math.max(0, Number(row.so_kg_kha_dung) || 0),
    loai: stockTypeName(row),
  };
}

const numberText = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));

/** Bản nháp từ đơn đã lưu (chưa ký → tồn khả dụng hiện tại là giới hạn). */
export function draftFromDetail(detail: {
  ma_hop_dong: string; ngay_hop_dong: string; id_khach_hang: string; ghi_chu: string | null; hinh_thuc_ban?: "trong_kho" | "tren_bien"; giao_hang?: "cong_ty" | "khach_lay";
  lines: Array<{ id_kho: string | null; ten_kho?: string | null; id_lo: string | null; id_chi_tiet_container?: string | null; ma_container?: string | null;
    ma_hop_dong_nhap?: string | null; sku?: string | null; vtf_itemcode?: string | null; ten_hang: string; so_thung: number;
    don_gia: number | null; quy_cach_dong_goi: string | null; xuat_xu: string | null; so_thung_kha_dung?: number; so_kg_kha_dung?: number; so_kg_can?: number | null }>;
}): SalesDraft {
  return {
    ma_hop_dong: detail.ma_hop_dong,
    ngay_hop_dong: detail.ngay_hop_dong,
    id_khach_hang: detail.id_khach_hang,
    ghi_chu: detail.ghi_chu || "",
    hinh_thuc_ban: detail.hinh_thuc_ban || "trong_kho",
    giao_hang: detail.giao_hang || "cong_ty",
    lines: detail.lines.map((line) => ({
      key: line.id_chi_tiet_container ? `bien|${line.id_chi_tiet_container}` : lotKey({ id_kho: line.id_kho || "", id_lo: line.id_lo || "" }),
      id_chi_tiet_container: line.id_chi_tiet_container || "",
      id_kho: line.id_kho || "",
      ten_kho: line.ten_kho || line.ma_container || line.id_kho || "",
      id_lo: line.id_lo || "",
      sku: line.sku || "",
      vtf_itemcode: line.vtf_itemcode || "",
      // Dòng trên biển: "HĐ nhập · cont" như lúc chọn hàng (người dùng báo 14/12/2026: đơn đã tạo chỉ còn số cont).
      nguon: line.id_chi_tiet_container ? sourceText(line) : "",
      ten_hang: line.ten_hang,
      // 0 thùng = chưa nhập (giỏ hàng không bắt buộc số lượng) → ô trống.
      so_thung: line.so_thung > 0 ? String(line.so_thung) : "",
      don_gia: numberText(line.don_gia),
      quy_cach_dong_goi: line.quy_cach_dong_goi || "",
      xuat_xu: line.xuat_xu || "",
      avail_thung: Number(line.so_thung_kha_dung) || 0,
      avail_kg: Number(line.so_kg_kha_dung) || 0,
      kg_can: line.so_kg_can ?? null,
      kg_can_text: numberText(line.so_kg_can ?? null),
    })),
  };
}

const validNumber = (value: unknown) => {
  const number = parseNumberInput(value);
  return number !== null && !Number.isNaN(number) ? number : null;
};

/** Kg ước tính như BE (issueKg): theo thùng trên phần khả dụng; lấy hết thùng = lấy hết kg. Số thùng sai → null. */
export function estimateKg(line: Pick<SalesLineDraft, "so_thung" | "avail_thung" | "avail_kg">): number | null {
  const cartons = validNumber(line.so_thung);
  if (cartons === null || cartons <= 0) return null;
  if (line.avail_thung <= 0 || cartons >= line.avail_thung) return line.avail_kg;
  return Math.round((line.avail_kg * cartons / line.avail_thung) * 1000) / 1000;
}

/** Kg cân của dòng: ô đang nhập (kg_can_text) nếu có, không thì số đã lưu; chưa cân / sai → null. */
export function weighedKg(line: Pick<SalesLineDraft, "kg_can" | "kg_can_text">): number | null {
  if (line.kg_can_text === undefined) return line.kg_can ?? null;
  const kg = validNumber(line.kg_can_text);
  return kg !== null && kg > 0 ? kg : null;
}

/** Thành tiền = kg tính tiền (kg cân nếu đã cân, không thì kg ước tính) × đơn giá (làm tròn đồng); thiếu → null. */
export function lineAmount(line: Pick<SalesLineDraft, "so_thung" | "avail_thung" | "avail_kg" | "don_gia" | "kg_can" | "kg_can_text">): number | null {
  const kg = weighedKg(line) ?? estimateKg(line);
  const price = validNumber(line.don_gia);
  return kg !== null && price !== null ? Math.round(kg * price) : null;
}

export type SalesDraftError =
  | { field: "ma_hop_dong" | "ngay_hop_dong" | "id_khach_hang" | "lines" }
  | { field: "line_cartons" | "line_name" | "line_price" | "line_kg" | "line_kg_cartons"; line: number }
  | { field: "line_over"; line: number; max: number };

/**
 * Số tự cấp (BE utils/salesOrder.autoContractCode — người dùng chốt 07/12/2026): <số 3 chữ số>/<HĐMB | ĐH>-VTF, hợp đồng bán và đơn đặt hàng chung một dãy.
 * Form tạo đơn để trống ô số = BE cấp số tiếp theo lúc lưu; ô hiện số dự kiến.
 */
export const autoSalesCode = (number: number, customerName: string) => `${String(number).padStart(3, "0")}-VTF-${customerCodePart(customerName)}`;

/** Tên khách trong số đơn (như BE utils/salesOrder.customerCodePart): bỏ dấu (Đ → D), in hoa, chỉ A–Z / 0–9, tối đa 30; không còn chữ → "KH". */
/**
 * Số HĐNT gợi ý (người dùng chốt 14/12/2026): <STT 2 số>-HDNT-VTF-<TÊN KHÁCH bỏ dấu, in hoa>-<2 số cuối năm bắt đầu>, vd 01-HDNT-VTF-TUENGAN-26.
 * STT = số lớn nhất của các HĐNT cùng dạng, cùng năm của khách + 1. Chỉ là gợi ý điền sẵn — người dùng sửa được.
 */
export function suggestFrameworkNumber(existing: Array<string | null | undefined>, customerName: string, startDate: string): string {
  const year = /^\d{4}-/.test(String(startDate || "")) ? String(startDate).slice(2, 4) : String(new Date().getFullYear()).slice(2);
  const pattern = new RegExp(`^(\\d+)-HDNT-VTF-.*-${year}$`, "i");
  const highest = existing.reduce<number>((max, value) => {
    const match = pattern.exec(String(value ?? "").trim());
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${String(highest + 1).padStart(2, "0")}-HDNT-VTF-${customerCodePart(customerName)}-${year}`;
}

export function customerCodePart(name: string): string {
  const plain = String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "D");
  return plain.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 30) || "KH";
}

/** Lỗi đầu tiên của bản nháp; không lỗi → null. locked (đã có hợp đồng ký): chỉ sửa ghi chú, không xét. Số hợp đồng trống = BE tự cấp. */
export function validateDraft(draft: SalesDraft, locked = false): SalesDraftError | null {
  if (locked) return null;
  if (!draft.ngay_hop_dong) return { field: "ngay_hop_dong" };
  if (!draft.id_khach_hang) return { field: "id_khach_hang" };
  if (!draft.lines.length) return { field: "lines" };
  for (const [index, line] of draft.lines.entries()) {
    if (!line.ten_hang.trim()) return { field: "line_name", line: index + 1 };
    // Giỏ hàng không nhập số lượng (BE DEPLOY.md 8.84): trống = 0 (nhập ở bước YCX); có nhập thì phải là số nguyên ≥ 0, ≤ tồn khả dụng.
    const cartons = parseNumberInput(line.so_thung);
    if (cartons !== null && (Number.isNaN(cartons) || cartons < 0 || !Number.isInteger(cartons))) return { field: "line_cartons", line: index + 1 };
    if (cartons !== null && cartons > line.avail_thung) return { field: "line_over", line: index + 1, max: line.avail_thung };
    if (Number.isNaN(parseNumberInput(line.don_gia))) return { field: "line_price", line: index + 1 };
    // Kg cân (node 1): trống = chưa cân; có nhập thì phải > 0.
    const kg = line.kg_can_text === undefined ? null : parseNumberInput(line.kg_can_text);
    if (kg !== null && (Number.isNaN(kg) || kg <= 0)) return { field: "line_kg", line: index + 1 };
    // Kg cân là của số thùng bán → dòng chưa có số thùng thì không nhận kg (tránh tiền / giấy tờ có kg mà không có hàng).
    if (kg !== null && kgEdited(line) && !(cartons !== null && cartons > 0)) return { field: "line_kg_cartons", line: index + 1 };
  }
  return null;
}

/** Ô kg cân của dòng đã bị sửa so với số lúc tải đơn (kg_can). */
const kgEdited = (line: Pick<SalesLineDraft, "kg_can" | "kg_can_text">) =>
  line.kg_can_text !== undefined && parseNumberInput(line.kg_can_text) !== (line.kg_can ?? null);

/** Dữ liệu gửi BE. isNew = false: không gửi số hợp đồng. locked: chỉ gửi ghi chú (BE chặn sửa phần hợp đồng khi đã ký). */
export function draftToInput(draft: SalesDraft, isNew: boolean, locked = false) {
  if (locked && !isNew) return { ghi_chu: draft.ghi_chu.trim() || null, giao_hang: draft.giao_hang };
  const atSea = draft.hinh_thuc_ban === "tren_bien";
  return {
    // Số đơn luôn do BE tự cấp (người dùng chốt 09/12/2026) — không gửi số.
    ...(isNew ? { hinh_thuc_ban: draft.hinh_thuc_ban } : {}),
    ngay_hop_dong: draft.ngay_hop_dong,
    id_khach_hang: draft.id_khach_hang,
    ghi_chu: draft.ghi_chu.trim() || null,
    giao_hang: draft.giao_hang,
    lines: draft.lines.map((line) => ({
      // Hàng trên biển: dòng container (số thùng do BE lấy theo PKL); hàng trong kho: kho + lô + số thùng.
      ...(atSea
        ? { id_chi_tiet_container: line.id_chi_tiet_container }
        : {
          id_kho: line.id_kho, id_lo: line.id_lo, so_thung: Number(parseNumberInput(line.so_thung) ?? 0),
          // Kg cân nhập ở node 1: CHỈ gửi khi người dùng đã sửa ô (khác số lúc tải đơn). Không sửa thì không gửi → BE giữ số đang lưu — tránh bản nháp cũ ghi đè
          // kg cân vừa lưu ở node 2 / người khác lưu trong lúc trang này đang mở. Dòng mới thêm (chưa có ô) cũng không gửi.
          ...(kgEdited(line) ? { so_kg_can: parseNumberInput(line.kg_can_text) } : {}),
        }),
      ten_hang: line.ten_hang.trim(),
      don_gia: parseNumberInput(line.don_gia),
      quy_cach_dong_goi: line.quy_cach_dong_goi.trim() || null,
      xuat_xu: line.xuat_xu.trim() || null,
    })),
  };
}

/** Đường dẫn chi tiết đơn bán (số hợp đồng có '/', mã hoá). */
export function salesOrderPath(code: string): string {
  return `/sales/${encodeURIComponent(code)}`;
}

// ---------- Hợp đồng nguyên tắc (HĐNT, người dùng chốt 04/12/2026 — khớp BE utils/salesOrder.frameworkValidOn / orderKind) ----------

export interface FrameworkLike {
  so_hop_dong?: string | null;
  ngay_bat_dau?: string | null;
  ngay_ket_thuc?: string | null;
  fileUrl?: string | null;
}

/** Trạng thái HĐNT tại ngày date (YYYY-MM-DD): none (chưa có) · valid (còn hiệu lực) · expired (hết hạn) · not_started (trước ngày ký). */
export function frameworkState(framework: FrameworkLike | null | undefined, date: string): "none" | "valid" | "expired" | "not_started" {
  if (!framework?.so_hop_dong || !framework.ngay_ket_thuc || !framework.fileUrl) return "none";
  const day = String(date || "").slice(0, 10);
  if (!day) return "none";
  if (framework.ngay_bat_dau && day < framework.ngay_bat_dau) return "not_started";
  return day <= framework.ngay_ket_thuc ? "valid" : "expired";
}

/**
 * Các HĐNT của khách (BE: khach_hang.hop_dong_nguyen_tac = danh sách — HĐNT mới ghi thêm, cũ giữ lại; dữ liệu thô bản cũ có thể là một object) → mảng
 * HĐNT hợp lệ, mới nhất trước (ngày bắt đầu, rồi ngày kết thúc giảm dần).
 */
export function frameworkList<T extends FrameworkLike>(value: T | T[] | null | undefined): T[] {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return list
    .filter((item) => Boolean(item?.so_hop_dong && item.ngay_ket_thuc && item.fileUrl))
    .sort((a, b) => String(b.ngay_bat_dau || "").localeCompare(String(a.ngay_bat_dau || "")) || String(b.ngay_ket_thuc).localeCompare(String(a.ngay_ket_thuc)));
}

/** HĐNT còn hiệu lực tại ngày (nhiều cái khớp → cái bắt đầu muộn nhất, như BE frameworkOn); không có → null. */
export function frameworkOnDate<T extends FrameworkLike>(value: T | T[] | null | undefined, date: string): T | null {
  return frameworkList(value).find((item) => frameworkState(item, date) === "valid") ?? null;
}

/** Loại đơn bán: ngày đơn nằm trong một HĐNT của khách → "don_hang" (đơn hàng theo HĐNT), không thì "hop_dong". Nhận một HĐNT hoặc danh sách. */
export const orderKindOf = (frameworks: FrameworkLike | FrameworkLike[] | null | undefined, date: string): "don_hang" | "hop_dong" =>
  (frameworkOnDate(frameworks, date) ? "don_hang" : "hop_dong");

/** Số YCX đã gửi email kho (tien_trinh.gui_email_ycx.so_phieu — danh sách; bản cũ một số). */
export function emailedIssueCodes(progress: Record<string, { so_phieu?: string | string[] } | undefined> | null | undefined): Set<string> {
  const sent = progress?.gui_email_ycx?.so_phieu;
  return new Set(Array.isArray(sent) ? sent : sent ? [sent] : []);
}

/** Ngày kết thúc mặc định khi nhập HĐNT: 31/12 của năm bắt đầu (như mẫu HĐNT ở tab Biểu mẫu). */
export const defaultFrameworkEnd = (signedOn: string): string => (/^\d{4}-/.test(signedOn) ? `${signedOn.slice(0, 4)}-12-31` : "");

/**
 * Cột Trạng thái của danh sách Đơn bán (bản vẽ P3, người dùng chốt 12/12/2026): bỏ node giỏ hàng (luôn xong) và node không áp dụng, đếm số bước
 * đã xong / tổng và liệt kê các bước còn thiếu theo thứ tự quy trình (đơn thường 5 bước, đơn trên biển 3 bước).
 */
export function orderStepProgress(nodes: Array<{ key: string; done: boolean; na?: boolean }> | null | undefined) {
  const steps = (nodes || []).filter((node) => node.key !== "gio_hang" && !node.na);
  return { done: steps.filter((node) => node.done).length, total: steps.length, missing: steps.filter((node) => !node.done).map((node) => node.key) };
}
