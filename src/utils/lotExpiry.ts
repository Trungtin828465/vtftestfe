// HSD / NSX của lô kho báo, lấy từ kiểm kê (BE lo_hang.han_dung — nang_cap_db_host_2.sql phần S, DEPLOY.md 8.94; người dùng chốt 10/12/2026).
// Ngày dạng 'YYYY-MM-DD', kho chỉ báo tháng thì 'YYYY-MM'. Một lô có thể nhiều HSD → mỗi HSD một dòng "số thùng : date". Số thùng luôn theo hệ thống
// (chuẩn sau khi vận hành); BigQuery chỉ cho date + tỉ lệ chia giữa các date (lotDateLines).
// Hàm thuần (test tests/lotExpiry.test.mjs) — không import "@/".

export interface LotDateRow {
  han_su_dung: string | null;
  ngay_san_xuat: string | null;
  /** Số thùng kho báo của HSD này lúc kiểm kê (null = kho báo kg chưa quy đổi). */
  so_thung: number | null;
  can_xem_lai?: boolean;
}

export interface LotDates {
  luc: string;
  so_kiem_ke: string;
  dong: LotDateRow[];
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH = /^(\d{4})-(\d{2})$/;

/** 'YYYY-MM-DD' → 'dd/mm/yyyy', 'YYYY-MM' → 'mm/yyyy'; khác → ''. */
export function formatLotDay(value: string | null | undefined): string {
  const text = String(value || "").trim();
  const day = DAY.exec(text);
  if (day) return `${day[3]}/${day[2]}/${day[1]}`;
  const month = MONTH.exec(text);
  return month ? `${month[2]}/${month[1]}` : "";
}

/** Tháng / năm: 'YYYY-MM-DD' hoặc 'YYYY-MM' → 'mm/yyyy'; khác → ''. */
export function formatLotMonth(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})/.exec(String(value || "").trim());
  return match ? `${match[2]}/${match[1]}` : "";
}

/** Ngày cuối của HSD: ngày đủ giữ nguyên; chỉ có tháng → ngày cuối tháng. [năm, tháng 1-12, ngày] hoặc null. */
function expiryParts(value: string | null | undefined): [number, number, number] | null {
  const text = String(value || "").trim();
  const day = DAY.exec(text);
  if (day) return [Number(day[1]), Number(day[2]), Number(day[3])];
  const month = MONTH.exec(text);
  if (!month) return null;
  const year = Number(month[1]);
  const monthNo = Number(month[2]);
  return [year, monthNo, new Date(Date.UTC(year, monthNo, 0)).getUTCDate()];
}

export type ShelfLife = { kind: "expired" } | { kind: "days"; value: number } | { kind: "months"; value: number };

/**
 * Còn bao lâu tới HSD tính từ `today` ('YYYY-MM-DD'): đã qua → hết hạn; còn dưới 1 tháng → số ngày; còn lại → số tháng tròn (bỏ phần lẻ).
 * Không có HSD → null.
 */
export function shelfLife(expiry: string | null | undefined, today: string): ShelfLife | null {
  const end = expiryParts(expiry);
  const now = DAY.exec(today);
  if (!end || !now) return null;
  const [y1, m1, d1] = [Number(now[1]), Number(now[2]), Number(now[3])];
  const [y2, m2, d2] = end;
  const endTime = Date.UTC(y2, m2 - 1, d2);
  const nowTime = Date.UTC(y1, m1 - 1, d1);
  if (endTime < nowTime) return { kind: "expired" };
  let months = (y2 - y1) * 12 + (m2 - m1);
  if (d2 < d1) months -= 1;
  if (months < 1) return { kind: "days", value: Math.round((endTime - nowTime) / 86_400_000) };
  return { kind: "months", value: months };
}

/** Danh sách HSD hợp lệ của lô (bỏ dòng không có ngày nào). */
export function lotDateRows(value: LotDates | null | undefined): LotDateRow[] {
  const rows = Array.isArray(value?.dong) ? value.dong : [];
  return rows.filter((row) => row && (row.han_su_dung || row.ngay_san_xuat));
}

export interface LotDateLine extends LotDateRow {
  /** Số thùng hiện của dòng — luôn từ số hệ thống; null = chỉ hiện date (không chia được). */
  cartons: number | null;
  /** Phần thùng hệ thống nhiều hơn số kho báo lúc kiểm kê (nhập thêm sau đó) — chưa biết date. */
  noDate?: boolean;
}

const expiryOrder = (a: LotDateRow, b: LotDateRow) => String(a.han_su_dung || "9999").localeCompare(String(b.han_su_dung || "9999"));

/**
 * Dòng "số thùng : date" của lô. Người dùng chốt 10/12/2026: **số thùng của hệ thống là chuẩn**, BigQuery (kho) chỉ cho date — tổng các dòng luôn bằng
 * `currentCartons` (số hệ thống), số kho báo từng HSD chỉ dùng để chia:
 * - một HSD → cả số hệ thống;
 * - nhiều HSD → theo số kho báo lúc kiểm kê; hệ thống ít hơn (đã xuất bớt) thì trừ dần từ HSD gần nhất (xuất HSD gần trước), hết thì bỏ dòng; hệ thống nhiều hơn
 *   (nhập thêm sau kiểm kê) thì phần dư là một dòng "chưa có date";
 * - kho báo kg chưa quy đổi được / hệ thống 0 thùng → chỉ hiện date, không số.
 * Không có ngày → [].
 */
export function lotDateLines(value: LotDates | null | undefined, currentCartons: number): LotDateLine[] {
  const rows = lotDateRows(value);
  if (!rows.length) return [];
  const total = Math.max(0, Math.round(Number(currentCartons) || 0));
  if (rows.length === 1) return [{ ...rows[0], cartons: total || null }];
  const sorted = [...rows].sort(expiryOrder);
  if (!total || sorted.some((row) => row.so_thung === null || row.so_thung === undefined)) return sorted.map((row) => ({ ...row, cartons: null }));
  let excess = sorted.reduce((sum, row) => sum + Math.max(0, Number(row.so_thung) || 0), 0) - total;
  const lines: LotDateLine[] = sorted.map((row) => {
    let cartons = Math.max(0, Number(row.so_thung) || 0);
    if (excess > 0) {
      const take = Math.min(cartons, excess);
      cartons -= take;
      excess -= take;
    }
    return { ...row, cartons };
  }).filter((line) => (line.cartons ?? 0) > 0);
  if (excess < 0) lines.push({ han_su_dung: null, ngay_san_xuat: null, so_thung: null, cartons: -excess, noDate: true });
  return lines;
}

