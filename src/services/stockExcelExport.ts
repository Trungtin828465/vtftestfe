import type { LotInsight, ProductGroup } from "@/utils/stockInsights";
import { formatLotDay, lotDateLines } from "@/utils/lotExpiry";

// Xuất Excel trang Tồn kho (đúng bộ lọc đang xem): sheet 1 tổng theo sản phẩm, sheet 2 từng lô — để gửi khách / báo cáo bán hàng. Sheet lô có cột
// HSD / NSX kho báo (lấy từ kiểm kê — người dùng chốt 10/12/2026), như màn hình. Tồn kho (đã trừ YCX) tính như màn hình: tồn − hàng trên yêu cầu xuất
// chưa xác nhận, gồm cả lô hết hạn. xlsx (SheetJS) nạp khi bấm xuất.

type Translate = (key: string, params?: Record<string, string | number>) => string;
type Cell = string | number;

const day = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : "");
const blank = (value: number | null | undefined): Cell => (value === null || value === undefined ? "" : value);
const round3 = (value: number) => Math.round(value * 1000) / 1000;
/** Tồn kho (đã trừ YCX) của lô: thùng / kg. */
const stockCartons = (lot: LotInsight) => Math.max(0, lot.row.so_thung_kha_dung);
const stockKg = (lot: LotInsight) => Math.max(0, lot.row.so_kg_kha_dung);
/** HSD / NSX của lô một ô: "600 thùng: NSX 01/06/2025, HSD 31/05/2027; 320 thùng: HSD 07/2027". */
const lotDatesText = (lot: LotInsight, t: Translate) => lotDateLines(lot.row.han_dung, stockCartons(lot)).map((line) => {
  const dates = line.noDate ? t("whLotNoDate") : [line.ngay_san_xuat && t("whLotMfg", { date: formatLotDay(line.ngay_san_xuat) }), line.han_su_dung && t("whLotExp", { date: formatLotDay(line.han_su_dung) })]
    .filter(Boolean).join(", ");
  return line.cartons === null ? dates : `${line.cartons} ${t("whSlipCartonsUnit")}: ${dates}`;
}).join("; ");

export async function exportStockExcel({ groups, t, today }: { groups: ProductGroup[]; t: Translate; today: string }): Promise<string> {
  const XLSX = await import("xlsx");
  const stockKgHeader = `${t("whStockColStock")} (kg)`;

  const productHeader = [t("whStockColCode"), t("whStockColName"), t("whStockColSpecs"), t("whStockColStock"), stockKgHeader, t("whStockColHeld"),
    t("whStockColPhysical"), t("whStockColWarehouses"), t("whStockColOldest"), t("whStockColAgeDays")];
  const productRows: Cell[][] = groups.map((group) => {
    // Từng kho: "Tên kho: tồn (đã trừ YCX)/tồn thực tế".
    const warehouses = [...new Set(group.lots.map((lot) => lot.row.id_kho))].map((id) => {
      const lots = group.lots.filter((lot) => lot.row.id_kho === id);
      return { name: lots[0].row.ten_kho || id, stock: lots.reduce((total, lot) => total + stockCartons(lot), 0), cartons: lots.reduce((total, lot) => total + lot.row.so_thung, 0) };
    }).sort((a, b) => b.stock - a.stock || b.cartons - a.cartons);
    return [
      group.code, group.name, group.specs.join(", "),
      group.lots.reduce((total, lot) => total + stockCartons(lot), 0), round3(group.lots.reduce((total, lot) => total + stockKg(lot), 0)), group.held,
      group.cartons, warehouses.map((item) => `${item.name}: ${item.stock}/${item.cartons}`).join("; "), day(group.oldestReceived), blank(group.maxAgeDays),
    ];
  });

  const lotHeader = [t("whStockColCode"), t("whStockColName"), t("whStockColSpecs"), t("whStockColWarehouse"), t("whStockColLot"), t("whStockColSku"),
    t("whStockReceivedDate"), t("whStockColAgeDays"), t("whStockColPhysical"), t("whStockColStock"), t("whStockColHeld"), t("whStockColKg"), stockKgHeader,
    t("whStockColContract"), t("whStockColContainer"), t("whLotDates")];
  const lotRows: Cell[][] = groups.flatMap((group) => group.lots.map((lot) => [
    group.code, group.name, group.specs.join(", "), lot.row.ten_kho || lot.row.id_kho, lot.row.id_lo, lot.row.sku,
    day(lot.row.ngay_nhap), blank(lot.ageDays), lot.row.so_thung, stockCartons(lot), lot.held, lot.row.so_kg, round3(stockKg(lot)),
    lot.row.ma_hop_dong || "", lot.row.ma_container || "", lotDatesText(lot, t),
  ]));

  const sheet = (header: string[], rows: Cell[][], widths: number[]) => {
    const result = XLSX.utils.aoa_to_sheet([header, ...rows]);
    result["!cols"] = widths.map((wch) => ({ wch }));
    if (rows.length) result["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: header.length - 1 } }) };
    return result;
  };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet(productHeader, productRows, [16, 28, 18, 14, 16, 10, 12, 36, 12, 10]), t("whStockSheetProducts"));
  XLSX.utils.book_append_sheet(workbook, sheet(lotHeader, lotRows, [16, 28, 18, 18, 12, 28, 12, 10, 10, 14, 10, 10, 16, 14, 14, 44]), t("whStockSheetLots"));
  const fileName = `ton-kho-${today.replace(/-/g, "")}.xlsx`;
  XLSX.writeFile(workbook, fileName);
  return fileName;
}
