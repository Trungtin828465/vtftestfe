import assert from "node:assert/strict";
import test from "node:test";
import { lineParts, lineSpecs, markSpread } from "../src/utils/stocktakeLine.ts";

// Mô tả dòng kiểm kê dùng chung cho phiếu từng kho và cách xem theo sản phẩm; cảnh báo mốc các kho lệch giờ.

test("mô tả dòng: mã · quy cách · HĐ · cont, bỏ đoạn trống", () => {
  const line = { vtf_itemcode: "PK-1820-F", quy_cach: ["1KG+", " "], ma_hop_dong: "26027", so_cont: "MSGU1111111" };
  assert.deepEqual(lineParts(line, "HĐ"), ["PK-1820-F", "1KG+", "HĐ 26027", "MSGU1111111"]);
  assert.deepEqual(lineParts(line, "HĐ", { withCode: false }), ["1KG+", "HĐ 26027", "MSGU1111111"]);
  assert.deepEqual(lineParts({ vtf_itemcode: "PK-1820-F", quy_cach: null, ma_hop_dong: null, so_cont: null }, "HĐ", { withCode: false }), []);
  assert.deepEqual(lineSpecs("1KG+"), []);
});

test("mốc lệch quá 60 phút → cảnh báo; trong 60 phút / một phiếu → không", () => {
  assert.deepEqual(markSpread(["2026-12-10T01:04:00Z", "2026-12-10T07:00:00Z", null]), { from: "2026-12-10T01:04:00.000Z", to: "2026-12-10T07:00:00.000Z" });
  assert.equal(markSpread(["2026-12-10T01:04:00Z", "2026-12-10T01:50:00Z"]), null);
  assert.equal(markSpread(["2026-12-10T01:04:00Z"]), null);
});
