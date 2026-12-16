// Tồn kho cho người bán hàng (trang Kho › Tồn kho): gom lô theo sản phẩm (mã SP + quy cách), số ngày nằm kho, phần đang giữ cho yêu cầu xuất.
// Không quản lý NSX / HSD (DB đã bỏ cột — người dùng chốt 27/11/2026: kho làm theo bao bì) → lô xếp nhập trước đứng trước. Hàm thuần — test
// tests/stockInsights.test.mjs. Ngưỡng (ngày) là hằng số ở đây, đổi thì sửa một chỗ.
import type { StockRow } from "@/services/warehouseApi";

export const AGING_DAYS = 90;
export const FRESH_DAYS = 7;

const DAY_MS = 86400000;

/** Ngày hôm nay (giờ máy, YYYY-MM-DD). */
export const todayIso = () => new Date().toLocaleDateString("sv-SE");
const toTime = (value: string) => new Date(`${value}T00:00:00Z`).getTime();
/** Số ngày từ `from` tới `to` (YYYY-MM-DD); thiếu → null. */
export const daysBetween = (from: string | null, to: string | null) => (from && to ? Math.round((toTime(to) - toTime(from)) / DAY_MS) : null);

export interface LotInsight {
  row: StockRow;
  /** Số ngày đã nằm kho (từ ngày nhập đầu tiên của lô vào kho này). */
  ageDays: number | null;
  /** Tồn lâu (> AGING_DAYS ngày, còn hàng khả dụng). */
  aging: boolean;
  /** Mới nhập (≤ FRESH_DAYS ngày). */
  fresh: boolean;
  /** Thùng đang giữ cho yêu cầu xuất chờ xác nhận. */
  held: number;
}

export function lotInsight(row: StockRow, today: string): LotInsight {
  const ageDays = daysBetween(row.ngay_nhap, today);
  return {
    row,
    ageDays,
    aging: ageDays !== null && ageDays > AGING_DAYS && row.so_thung_kha_dung > 0,
    fresh: ageDays !== null && ageDays <= FRESH_DAYS,
    held: Math.max(0, row.so_thung - row.so_thung_kha_dung),
  };
}

const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
/** Tìm theo mã SP, tên, SKU, quy cách, kho, hợp đồng, container, mã lô (không phân biệt dấu / hoa thường; nhiều từ = phải có đủ). */
export function matchesKeyword(row: StockRow, keyword: string): boolean {
  const words = normalize(keyword).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = normalize([row.vtf_itemcode, row.name_vn, row.sku, row.quy_cach.join(" "), row.ten_kho, row.ma_hop_dong, row.ma_container, row.id_lo].filter(Boolean).join(" "));
  return words.every((word) => text.includes(word));
}

/** Thứ tự xuất trước: nhập trước đứng trước (chưa có ngày nhập xếp cuối), rồi mã lô. */
export function fifoCompare(a: LotInsight, b: LotInsight): number {
  return (a.row.ngay_nhap || "9999-12-31").localeCompare(b.row.ngay_nhap || "9999-12-31") || a.row.id_lo.localeCompare(b.row.id_lo);
}

export interface WarehouseShare { id: string; name: string; cartons: number; available: number; kg: number }
export interface ProductGroup {
  key: string;
  code: string;
  name: string;
  specs: string[];
  /** Lô theo thứ tự nhập trước. */
  lots: LotInsight[];
  cartons: number;
  /** Thùng khả dụng (tồn − đang giữ cho yêu cầu xuất). */
  available: number;
  held: number;
  kg: number;
  availableKg: number;
  warehouses: WarehouseShare[];
  /** Kg trung bình một thùng (theo tồn thực tế); 0 = không tính được. */
  kgPerCarton: number;
  aging: boolean;
  fresh: boolean;
  maxAgeDays: number | null;
  oldestReceived: string | null;
}

/** Gom lô theo sản phẩm (mã SP + quy cách). */
export function groupByProduct(lots: LotInsight[]): ProductGroup[] {
  const groups = new Map<string, ProductGroup>();
  for (const lot of lots) {
    const row = lot.row;
    const code = row.vtf_itemcode || row.sku;
    const key = `${code}__${row.quy_cach.join("|")}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key, code, name: row.name_vn || "", specs: row.quy_cach, lots: [], cartons: 0, available: 0, held: 0, kg: 0, availableKg: 0,
        warehouses: [], kgPerCarton: 0, aging: false, fresh: false, maxAgeDays: null, oldestReceived: null,
      };
      groups.set(key, group);
    }
    group.lots.push(lot);
    group.cartons += row.so_thung;
    group.available += Math.max(0, row.so_thung_kha_dung);
    group.availableKg += Math.max(0, row.so_kg_kha_dung);
    group.held += lot.held;
    group.kg += row.so_kg;
    group.aging ||= lot.aging;
    group.fresh ||= lot.fresh;
    if (lot.ageDays !== null && (group.maxAgeDays === null || lot.ageDays > group.maxAgeDays)) {
      group.maxAgeDays = lot.ageDays;
      group.oldestReceived = row.ngay_nhap;
    }
    const available = Math.max(0, row.so_thung_kha_dung);
    const share = group.warehouses.find((item) => item.id === row.id_kho);
    if (share) { share.cartons += row.so_thung; share.available += available; share.kg += row.so_kg; }
    else group.warehouses.push({ id: row.id_kho, name: row.ten_kho || row.id_kho, cartons: row.so_thung, available, kg: row.so_kg });
  }
  for (const group of groups.values()) {
    group.lots.sort(fifoCompare);
    group.warehouses.sort((a, b) => b.available - a.available || b.cartons - a.cartons);
    group.kgPerCarton = group.cartons > 0 ? group.kg / group.cartons : 0;
  }
  return [...groups.values()];
}
