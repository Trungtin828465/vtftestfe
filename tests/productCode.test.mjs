import assert from "node:assert/strict";
import test from "node:test";
import { buildVtfCode, englishLabel, hasProductName, missingSpec, normalizeItemCodeKey, lineExternalName, lineVetName, orderSpecs, productNameOf, searchProducts, slugValue, specList, specValues, variantLabel } from "../src/utils/productCode.ts";

const leg = { vtf_itemcode: "PK-1106-F", name_vn: "Nạc đùi", name_en: "Leg boneless", group_vn: "Đùi", status: "Active", thuoc_tinh_kha_dung: ["90vl / 4D", "95vl / 5D"] };
const belly = { vtf_itemcode: "PK-1604-F", name_vn: "Ba chỉ lóc sườn có da", name_en: "Belly sheet ribbed, rind on", group_vn: "Ba chỉ / Ba rọi", status: "Active" };
const old = { vtf_itemcode: "PK-1221-F", name_vn: "Khoanh giò trước 1kg+", name_en: "Front hock 1kg+", status: "Inactive" };

test("specList: chỉ giá trị, bỏ trống / trùng không phân biệt hoa thường; ô nhập cách dấu phẩy / xuống dòng", () => {
  assert.deepEqual(specList(["90vl / 4D", " 90VL / 4d ", "", "95vl / 5D"]), ["90vl / 4D", "95vl / 5D"]);
  assert.deepEqual(specList("S, M,\nL, "), ["S", "M", "L"]);
  assert.deepEqual(specList(null), []);
  assert.deepEqual(specList({ x: 1 }), []);
  assert.deepEqual(specList({ size: { gia_tri: ["1kg+"] } }), [], "không phải danh sách");
  assert.deepEqual(specList(["90vl / 4D", "90vl/4D", "Nhiều mỡ", "nhieu mo", "(*)", {}, 3]), ["90vl / 4D", "Nhiều mỡ", "3"], "trùng theo VTF code, bỏ quy cách rỗng / phần tử lạ");
});

test("dòng hàng nhiều quy cách: variantLabel / buildVtfCode (nối _) / orderSpecs giống BE; missingSpec khi chưa chọn quy cách nào", () => {
  const hock = ["1kg+", "1kg-", "Nhiều mỡ"];
  assert.deepEqual(specValues([" a ", "A", "", "b"]), ["a", "b"]);
  assert.deepEqual(specValues("x"), ["x"], "dữ liệu cũ một chữ");
  assert.deepEqual(specValues(null), []);
  assert.deepEqual(orderSpecs(hock, ["nhiều mỡ", "Da mỏng", "1KG+"]), ["1kg+", "Nhiều mỡ", "Da mỏng"], "theo danh mục, giá trị mới ở cuối");
  assert.equal(variantLabel(leg, ["90vl / 4D"]), "Nạc đùi – 90vl / 4D");
  assert.equal(variantLabel({ name_vn: "Khoanh giò trước" }, ["1kg+", "Nhiều mỡ"]), "Khoanh giò trước – 1kg+, Nhiều mỡ");
  assert.equal(variantLabel(belly, null), "Ba chỉ lóc sườn có da");
  assert.equal(slugValue("Có thịt (semi)"), "CO-THIT-SEMI");
  assert.equal(slugValue("1kg+"), "1KG+");
  assert.equal(buildVtfCode("PK-1106-F", ["90vl / 4D"]), "PK-1106-F/90VL-4D");
  assert.equal(buildVtfCode("PK-1220-F", ["1kg+", "Nhiều mỡ"]), "PK-1220-F/1KG+_NHIEU-MO");
  assert.equal(buildVtfCode("PK-1106-F", "90vl / 4D"), "PK-1106-F/90VL-4D");
  assert.equal(buildVtfCode("PK-1604-F", null), "PK-1604-F");
  assert.equal(missingSpec(leg.thuoc_tinh_kha_dung, null), true);
  assert.equal(missingSpec(leg.thuoc_tinh_kha_dung, []), true);
  assert.equal(missingSpec(leg.thuoc_tinh_kha_dung, ["90vl / 4D"]), false);
  assert.equal(missingSpec([], null), false);
  assert.equal(missingSpec(undefined, null), false);
});

test("normalizeItemCodeKey: giống khoá ghi nhớ của BE", () => {
  assert.equal(normalizeItemCodeKey(" 2111c "), "2111C");
  assert.equal(normalizeItemCodeKey(null), "");
});

test("searchProducts: bỏ mã ngừng dùng, tìm không dấu theo mã / tên VN / EN / nhóm, mọi từ phải có", () => {
  const all = [belly, old, leg];
  assert.deepEqual(searchProducts(all, "").map((p) => p.vtf_itemcode), ["PK-1106-F", "PK-1604-F"]);
  assert.deepEqual(searchProducts(all, "nac dui").map((p) => p.vtf_itemcode), ["PK-1106-F"]);
  assert.deepEqual(searchProducts(all, "BA CHI co da").map((p) => p.vtf_itemcode), ["PK-1604-F"]);
  assert.deepEqual(searchProducts(all, "front 1kg+"), [], "mã Inactive không hiện");
});

test("hasProductName: chỉ tính Tên sản phẩm (name_vn_goc), không lấy Loại (name_vn) thay — mã chưa có tên không chọn được", () => {
  assert.equal(hasProductName({ name_vn_goc: "Sườn vai nhiều thịt" }), true);
  assert.equal(hasProductName({ name_vn_goc: "   ", name_vn: "Sườn" }), false);
  assert.equal(hasProductName({ name_vn_goc: null }), false);
  assert.equal(hasProductName(undefined), false);
});

test("hai tên tiếng Việt: XNK = tên kiểm dịch (không lấy tên bán hàng thay), còn lại = tên bán hàng; tem / ảnh kiểm dịch dự phòng tên bán hàng", () => {
  const ham = { name_vn: "Đùi nguyên cái có xương", name_vn_goc: "Đùi sau có xương, còn chân" };
  assert.equal(productNameOf(ham, "quarantine"), "Đùi sau có xương, còn chân");
  assert.equal(productNameOf(ham, "sales"), "Đùi nguyên cái có xương");
  assert.equal(productNameOf({ name_vn: "Da mông", name_vn_goc: null }, "quarantine"), "", "chưa có tên kiểm dịch → trống");
  assert.equal(variantLabel(ham, ["1kg+"], "quarantine"), "Đùi sau có xương, còn chân – 1kg+");
  assert.equal(variantLabel(ham, ["1kg+"]), "Đùi nguyên cái có xương – 1kg+", "mặc định tên bán hàng");
});

test("tên thú y theo từng đơn: cùng mã, đơn cũ giữ tên đã lưu khi tên mặc định của mã đổi", () => {
  const renamed = { name_vn: "Ba chỉ", name_vn_goc: "Ba chỉ heo không da" };
  assert.equal(lineVetName({ ten_thu_y: "Ba chỉ lóc da" }, renamed), "Ba chỉ lóc da", "26009 giữ tên cũ");
  assert.equal(lineVetName({ ten_thu_y: " " }, renamed), "Ba chỉ heo không da", "chưa lưu riêng → tên mặc định");
  assert.equal(lineVetName(null, { name_vn_goc: null }), "");
  assert.equal(lineExternalName({ ten_thu_y: null }, { name_vn: "Da mông", name_vn_goc: " " }), "Da mông", "thư mục ảnh: dự phòng tên bán hàng");
});

test("englishLabel: ghép trạng thái · loài · nhóm · tên tiếng Anh (không quy cách), bỏ phần đã có trong tên, thiếu thì bỏ", () => {
  assert.equal(englishLabel({ state: "F (Frozen)", species: "PK", group_en: "Rib", name_en: "Pork riblets sternum on" }),
    "Frozen · Rib · Pork riblets sternum on");
  assert.equal(englishLabel({ state: "C (Chilled)", species: "BF", group_en: "Leg", name_en: "Shank boneless" }), "Chilled · Beef · Leg · Shank boneless");
  assert.equal(englishLabel({ state: "", species: "", group_en: "", name_en: "" }), "");
});
