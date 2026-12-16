import assert from "node:assert/strict";
import test from "node:test";
import { groupByProduct, lotInsight, matchesKeyword } from "../src/utils/stockInsights.ts";

// Tồn kho không còn NSX / HSD (DB đã bỏ cột — người dùng chốt 27/11/2026): lô xếp nhập trước đứng trước.
const TODAY = "2026-11-20";
let seq = 0;
const row = (over) => ({
  id_kho: "KHO001", ten_kho: "Con Gấu", id_lo: `LO-${String(++seq).padStart(6, "0")}`, sku: "PK-1106-F", vtf_itemcode: "PK-1106-F",
  name_vn: "Nạc đùi", quy_cach: [], nguon: "quoc_te",
  so_thung: 100, so_kg: 1000, so_thung_kha_dung: 100, so_kg_kha_dung: 1000, ma_hop_dong: "26027", ma_container: "MSGU1", ngay_nhap: "2026-11-01",
  phieu_cho_xuat: [],
  ...over,
});
const lot = (over) => lotInsight(row(over), TODAY);

test("số ngày nằm kho, tồn lâu, mới nhập, thùng đang giữ", () => {
  assert.equal(lot({}).ageDays, 19);
  assert.equal(lot({ ngay_nhap: "2026-08-01" }).aging, true);
  assert.equal(lot({ ngay_nhap: "2026-08-01", so_thung_kha_dung: 0 }).aging, false, "đã giữ hết cho yêu cầu xuất thì không tính tồn lâu");
  assert.equal(lot({ ngay_nhap: "2026-11-15" }).fresh, true);
  assert.equal(lot({ ngay_nhap: null }).ageDays, null);
  assert.equal(lot({ so_thung_kha_dung: 60 }).held, 40);
});

test("tìm không dấu, nhiều từ", () => {
  assert.equal(matchesKeyword(row({}), "nac dui gau"), true);
  assert.equal(matchesKeyword(row({}), "26027"), true);
  assert.equal(matchesKeyword(row({}), "ba chi"), false);
});

test("gom theo sản phẩm, lô nhập trước đứng trước, cộng theo kho", () => {
  const groups = groupByProduct([
    lot({ ngay_nhap: "2026-10-01", id_kho: "KHO002", ten_kho: "Meito" }),
    lot({ so_thung_kha_dung: 70 }),
    lot({ ngay_nhap: "2026-07-01" }),
    lot({ vtf_itemcode: "PK-1604-F", sku: "PK-1604-F", name_vn: "Ba chỉ", ngay_nhap: "2026-06-01", so_thung: 25, so_kg: 1000, so_thung_kha_dung: 25 }),
  ]);
  assert.equal(groups.length, 2);
  const leg = groups.find((group) => group.code === "PK-1106-F");
  assert.deepEqual(leg.lots.map((item) => item.row.ngay_nhap), ["2026-07-01", "2026-10-01", "2026-11-01"]);
  assert.equal(leg.cartons, 300);
  assert.equal(leg.available, 270);
  assert.equal(leg.held, 30);
  assert.equal(leg.warehouses[0].id, "KHO001");
  assert.equal(leg.warehouses[0].cartons, 200);
  assert.equal(leg.maxAgeDays, 142);
  assert.equal(leg.oldestReceived, "2026-07-01");
  const belly = groups.find((group) => group.code === "PK-1604-F");
  assert.equal(belly.kgPerCarton, 40);
  assert.equal(belly.aging, true);
});
