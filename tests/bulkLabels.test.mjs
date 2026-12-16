import assert from "node:assert/strict";
import test from "node:test";
import { MAX_LABEL_CONTRACTS, filterLabelCandidates, labelCandidates, splitLabelTabs } from "../src/utils/bulkLabels.ts";

const shipment = (code, { status = "arrived", supplier = "", containers = [], deleted = false } = {}) => ({
  orderCode: code,
  supplier,
  status,
  database: {
    purchase: { ma_hop_dong: code, is_deleted: deleted },
    bills: [{ containers: containers.map(([no, lines]) => ({ ma_container: no, details: Array.from({ length: lines }, (_, i) => ({ id_chi_tiet_container: `${no}-${i}` })) })) }],
  },
});

test("chỉ đơn chưa huỷ, chưa hoàn thành, có hàng trong container; đếm dòng + số container, giữ thứ tự", () => {
  const list = labelCandidates([
    shipment("26027", { supplier: "Đông Á Foods", containers: [["MSKU1234567", 3], ["TGHU7654321", 2]] }),
    shipment("26009", { containers: [["CAIU0000001", 0]] }),
    shipment("26031", { status: "cancelled", containers: [["X", 1]] }),
    shipment("26040", { deleted: true, containers: [["Y", 1]] }),
    shipment("26050", { status: "completed", containers: [["Z", 1]] }),
    { orderCode: "26060", supplier: "", status: "arrived" },
  ]);
  assert.deepEqual(list.map((item) => [item.contract, item.lines, item.containers]), [["26027", 5, ["MSKU1234567", "TGHU7654321"]]]);
  assert.equal(MAX_LABEL_CONTRACTS, 50, "khớp BE receivingService.MAX_LABEL_CONTRACTS");
});

test("lọc theo số HĐ / NCC / container, không dấu, nhiều từ phải khớp hết", () => {
  const list = labelCandidates([
    shipment("26027", { supplier: "Đông Á Foods", containers: [["MSKU1234567", 1]] }),
    shipment("26009", { supplier: "Brasil Meat", containers: [["TGHU7654321", 1]] }),
  ]);
  assert.deepEqual(filterLabelCandidates(list, "").map((item) => item.contract), ["26027", "26009"]);
  assert.deepEqual(filterLabelCandidates(list, "dong a").map((item) => item.contract), ["26027"]);
  assert.deepEqual(filterLabelCandidates(list, "tghu").map((item) => item.contract), ["26009"]);
  assert.deepEqual(filterLabelCandidates(list, "26 brasil").map((item) => item.contract), ["26009"]);
  assert.deepEqual(filterLabelCandidates(list, "26027 brasil"), []);
});

test("chia 3 tab: In tem (đủ điều kiện, chưa in) · Đã in (mới in trước) · Chưa đủ dữ liệu; số tem theo BE, BE không trả thì bỏ", () => {
  const list = labelCandidates([
    shipment("26027", { containers: [["A", 3]] }),
    shipment("26009", { containers: [["B", 2]] }),
    shipment("26031", { containers: [["C", 1]] }),
    shipment("26040", { containers: [["D", 1]] }),
    shipment("26050", { containers: [["E", 1]] }),
  ]);
  const tabs = splitLabelTabs(list, [
    { ma_hop_dong: "26027", so_tem: 2, du_dieu_kien: true, ly_do: [], ngay_in_tem: null },
    { ma_hop_dong: "26009", so_tem: 2, du_dieu_kien: false, ly_do: ["Lô 1 (PK-1210-F): SKU chưa đủ — thiếu nhà máy"], ngay_in_tem: null },
    { ma_hop_dong: "26040", so_tem: 1, du_dieu_kien: true, ly_do: [], ngay_in_tem: "2026-12-06T02:00:00.000Z" },
    { ma_hop_dong: "26050", so_tem: 1, du_dieu_kien: true, ly_do: [], ngay_in_tem: "2026-12-07T02:00:00.000Z" },
  ]);
  assert.deepEqual(tabs.toPrint.map((item) => [item.contract, item.lines]), [["26027", 2]]);
  assert.deepEqual(tabs.printed.map((item) => item.contract), ["26050", "26040"]);
  assert.deepEqual(tabs.blocked.map((item) => [item.contract, item.reasons.length]), [["26009", 1]]);
});
