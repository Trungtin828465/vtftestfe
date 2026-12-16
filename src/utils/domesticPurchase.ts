// Mua hàng trong nước — hàm thuần phía FE (khớp BE utils/domesticPurchase.js): trạng thái, đọc số nhập tay, bản nháp form, đường dẫn.
// Test: tests/domesticPurchase.test.mjs.

/** Trạng thái đơn: đang xử lý / đã huỷ (hoàn thành khi có phiếu nhập kho — module kho chưa có). */
export type DomesticStatus = "dang_xu_ly" | "hoan_thanh" | "da_huy";

/** Số nhập tay: "1.234,5" (VN) / "1,234.5" (EN) / "1234.5" / "40.000"; trống → null; sai / âm → NaN (form báo lỗi). */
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
    // "40.000" / "1.234.567" kiểu VN = số nguyên.
    text = text.replace(/\./g, "");
  }
  const number = Number(text);
  return Number.isFinite(number) && number >= 0 ? number : Number.NaN;
}

const validNumber = (value: unknown) => {
  const number = parseNumberInput(value);
  return number !== null && !Number.isNaN(number) ? number : null;
};

/** Số hợp đồng như BE: chữ hoa, bỏ mọi khoảng trắng. */
/**
 * Số hợp đồng mua trong nước tự cấp (BE utils/domesticPurchase.autoContractCode — người dùng chốt 07/12/2026): <số 3 chữ số>/HĐMH-VTF, dãy riêng.
 * Form tạo đơn để trống ô số = BE cấp số tiếp theo lúc lưu; ô hiện số dự kiến.
 */
export const autoDomesticCode = (number: number) => `${String(number).padStart(3, "0")}/HĐMH-VTF`;

export function normalizeContractCode(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/** Đường dẫn trang chi tiết (số hợp đồng có thể có '/', mã hoá như /shipments/<mã>). */
export function domesticPurchasePath(code: string): string {
  return `/domestic-purchases/${encodeURIComponent(code)}`;
}

/** Thành tiền của dòng: nhập tay thì dùng, không thì kg × đơn giá (làm tròn đồng); thiếu → null. */
export function lineAmount(line: { so_kg?: unknown; don_gia?: unknown; thanh_tien?: unknown }): number | null {
  const entered = validNumber(line.thanh_tien);
  if (entered !== null) return entered;
  const kg = validNumber(line.so_kg);
  const price = validNumber(line.don_gia);
  return kg !== null && price !== null ? Math.round(kg * price) : null;
}

/** Định dạng số kiểu VN (1.234,5); null → "". */
export function formatNumber(value: number | null | undefined, maximumFractionDigits = 3): string {
  return value === null || value === undefined || Number.isNaN(value) ? "" : value.toLocaleString("vi-VN", { maximumFractionDigits });
}

/** Ngày YYYY-MM-DD → dd/mm/yyyy; trống → "". */
export function formatDate(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** Hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (giá trị mặc định ô ngày). */
export function todayInVietnam(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Dòng hàng đang sửa trên form (ô nhập giữ chuỗi). */
export interface DomesticLineDraft {
  key: string;
  id_chi_tiet: number | null;
  ten_hang: string;
  so_kien: string;
  don_vi_kien: string;
  so_kg: string;
  don_gia: string;
  thanh_tien: string;
  quy_cach_dong_goi: string;
  xuat_xu: string;
}

export interface DomesticDraft {
  ma_hop_dong: string;
  ngay_hop_dong: string;
  id_ncc: string;
  so_hoa_don_vat: string;
  ngay_hoa_don_vat: string;
  lines: DomesticLineDraft[];
}

let lineCounter = 0;
/** Khoá React cho dòng mới (chưa có id). */
function newLineKey(): string {
  lineCounter += 1;
  return `new-${Date.now().toString(36)}-${lineCounter}`;
}

export function emptyLine(): DomesticLineDraft {
  return {
    key: newLineKey(), id_chi_tiet: null, ten_hang: "", so_kien: "", don_vi_kien: "", so_kg: "", don_gia: "", thanh_tien: "", quy_cach_dong_goi: "", xuat_xu: "",
  };
}

export function emptyDraft(today: string): DomesticDraft {
  return { ma_hop_dong: "", ngay_hop_dong: today, id_ncc: "", so_hoa_don_vat: "", ngay_hoa_don_vat: "", lines: [emptyLine()] };
}

const numberText = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));

/** Bản nháp từ đơn đã lưu (form sửa). */
export function draftFromDetail(detail: {
  ma_hop_dong: string; ngay_hop_dong: string; id_ncc: string; so_hoa_don_vat: string | null; ngay_hoa_don_vat: string | null;
  lines: Array<{ id_chi_tiet: number | null; ten_hang: string; so_kien: number | null; don_vi_kien: string | null; so_kg: number | null;
    don_gia?: number | null; thanh_tien?: number | null; quy_cach_dong_goi?: string | null; xuat_xu?: string | null }>;
}): DomesticDraft {
  return {
    ma_hop_dong: detail.ma_hop_dong || "",
    ngay_hop_dong: detail.ngay_hop_dong || "",
    id_ncc: detail.id_ncc || "",
    so_hoa_don_vat: detail.so_hoa_don_vat || "",
    ngay_hoa_don_vat: detail.ngay_hoa_don_vat || "",
    lines: detail.lines.map((line) => ({
      key: `line-${line.id_chi_tiet}`,
      id_chi_tiet: line.id_chi_tiet,
      ten_hang: line.ten_hang || "",
      so_kien: numberText(line.so_kien),
      don_vi_kien: line.don_vi_kien || "",
      so_kg: numberText(line.so_kg),
      don_gia: numberText(line.don_gia),
      thanh_tien: numberText(line.thanh_tien),
      quy_cach_dong_goi: line.quy_cach_dong_goi || "",
      xuat_xu: line.xuat_xu || "",
    })),
  };
}

export type DomesticDraftError =
  | { field: "ma_hop_dong" | "ngay_hop_dong" | "id_ncc" | "lines" }
  | { field: "line_name"; line: number }
  | { field: "line_number"; line: number; column: "so_kien" | "so_kg" | "don_gia" | "thanh_tien" };

/** Dòng có nhập gì đó (dòng trống hoàn toàn không gửi). */
export function filledLines(lines: DomesticLineDraft[]): DomesticLineDraft[] {
  return lines.filter((line) => line.id_chi_tiet !== null
    || [line.ten_hang, line.so_kien, line.don_vi_kien, line.so_kg, line.don_gia, line.thanh_tien, line.quy_cach_dong_goi, line.xuat_xu].some((value) => value.trim()));
}

/**
 * Lỗi đầu tiên của bản nháp (dòng hoàn toàn trống bị bỏ qua); không lỗi → null. Số hợp đồng trống = BE tự cấp. showAmounts = false: không xét ô tiền. contractLocked (đã có
 * hợp đồng ký): chỉ sửa hoá đơn VAT, không xét phần hợp đồng.
 */
export function validateDraft(draft: DomesticDraft, showAmounts: boolean, contractLocked = false): DomesticDraftError | null {
  if (contractLocked) return null;
  if (!draft.ngay_hop_dong) return { field: "ngay_hop_dong" };
  if (!draft.id_ncc) return { field: "id_ncc" };
  const lines = filledLines(draft.lines);
  if (!lines.length) return { field: "lines" };
  for (const [index, line] of lines.entries()) {
    if (!line.ten_hang.trim()) return { field: "line_name", line: index + 1 };
    const columns = showAmounts ? (["so_kien", "so_kg", "don_gia", "thanh_tien"] as const) : (["so_kien", "so_kg"] as const);
    for (const column of columns) if (Number.isNaN(parseNumberInput(line[column]))) return { field: "line_number", line: index + 1, column };
  }
  return null;
}

/**
 * Dữ liệu gửi BE (đã kiểm tra). showAmounts = false: không gửi đơn giá / thành tiền. isNew = false (sửa): không gửi số hợp đồng. contractLocked
 * (đã có hợp đồng ký — BE chặn sửa ngày / nhà cung cấp / dòng hàng): chỉ gửi hoá đơn VAT.
 */
export function draftToInput(draft: DomesticDraft, showAmounts: boolean, isNew = true, contractLocked = false) {
  if (contractLocked && !isNew) {
    return { so_hoa_don_vat: draft.so_hoa_don_vat.trim() || null, ngay_hoa_don_vat: draft.ngay_hoa_don_vat || null };
  }
  return {
    ...(isNew ? { ma_hop_dong: normalizeContractCode(draft.ma_hop_dong) } : {}),
    ngay_hop_dong: draft.ngay_hop_dong,
    id_ncc: draft.id_ncc,
    so_hoa_don_vat: draft.so_hoa_don_vat.trim() || null,
    ngay_hoa_don_vat: draft.ngay_hoa_don_vat || null,
    lines: filledLines(draft.lines).map((line) => ({
      id_chi_tiet: line.id_chi_tiet,
      ten_hang: line.ten_hang.trim(),
      so_kien: parseNumberInput(line.so_kien),
      don_vi_kien: line.don_vi_kien.trim() || null,
      so_kg: parseNumberInput(line.so_kg),
      quy_cach_dong_goi: line.quy_cach_dong_goi.trim() || null,
      xuat_xu: line.xuat_xu.trim() || null,
      ...(showAmounts ? { don_gia: parseNumberInput(line.don_gia), thanh_tien: parseNumberInput(line.thanh_tien) } : {}),
    })),
  };
}

/** Thông tin bên bán còn thiếu để tải hợp đồng (khớp BE contractMissing, phần nhà cung cấp). */
export type SupplierContractGap = "ncc_dia_chi" | "ncc_ma_so_thue" | "ncc_nguoi_dai_dien" | "ncc_tai_khoan";
export function supplierContractGaps(supplier: {
  dia_chi?: string | null; ma_so_thue?: string | null; nguoi_dai_dien?: string | null; so_tai_khoan?: string | null; ngan_hang?: string | null;
}): SupplierContractGap[] {
  const blank = (value: string | null | undefined) => !String(value ?? "").trim();
  const gaps: SupplierContractGap[] = [];
  if (blank(supplier.dia_chi)) gaps.push("ncc_dia_chi");
  if (blank(supplier.ma_so_thue)) gaps.push("ncc_ma_so_thue");
  if (blank(supplier.nguoi_dai_dien)) gaps.push("ncc_nguoi_dai_dien");
  if (blank(supplier.so_tai_khoan) || blank(supplier.ngan_hang)) gaps.push("ncc_tai_khoan");
  return gaps;
}
