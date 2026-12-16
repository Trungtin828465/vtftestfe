// Mô tả một dòng kiểm kê — DÙNG CHUNG cho phiếu từng kho (StocktakeDrawer) và cách xem theo sản phẩm (StocktakeProductView) để hai cách xem hiện dòng
// hàng giống nhau (người dùng chốt 10/12/2026): mã hàng · quy cách · HĐ · cont (rê chuột thấy SKU đầy đủ). Hàm thuần, không import "@/".

export interface StocktakeLineLike {
  vtf_itemcode?: string | null;
  quy_cach?: unknown;
  ma_hop_dong?: string | null;
  so_cont?: string | null;
}

/** Quy cách của lô (lo_hang.quy_cach — mảng chữ); khác mảng → []. */
export const lineSpecs = (value: unknown): string[] => (Array.isArray(value) ? value.map((item) => String(item ?? "").trim()).filter(Boolean) : []);

/**
 * Các đoạn mô tả dòng: [mã hàng], quy cách, "HĐ <số>", cont — bỏ đoạn trống. `withCode = false` khi dòng nằm dưới mã hàng đã ghi (cách xem theo sản phẩm).
 * `contractLabel` = chữ "HĐ" theo ngôn ngữ.
 */
export function lineParts(line: StocktakeLineLike, contractLabel: string, { withCode = true }: { withCode?: boolean } = {}): string[] {
  return [
    withCode ? line.vtf_itemcode : null,
    lineSpecs(line.quy_cach).join(", "),
    line.ma_hop_dong ? `${contractLabel} ${line.ma_hop_dong}` : null,
    line.so_cont,
  ].filter((part): part is string => Boolean(part && String(part).trim()));
}

/** Mốc kiểm kê của các phiếu trong đợt lệch nhau quá `minutes` phút → { from, to } (ISO) để cảnh báo; không lệch / thiếu → null. */
export function markSpread(marks: Array<string | null | undefined>, minutes = 60): { from: string; to: string } | null {
  const times = marks.map((value) => (value ? new Date(value).getTime() : NaN)).filter((value) => Number.isFinite(value));
  if (times.length < 2) return null;
  const min = Math.min(...times);
  const max = Math.max(...times);
  return max - min > minutes * 60_000 ? { from: new Date(min).toISOString(), to: new Date(max).toISOString() } : null;
}
