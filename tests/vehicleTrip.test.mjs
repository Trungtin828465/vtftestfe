import assert from "node:assert/strict";
import test from "node:test";
import {
  distinctValues, emptyTrip, matchVehicles, plateKey, sameTrip, tripFromSlip, tripFromVehicle, tripPayload, withFirstVehicle,
} from "../src/utils/vehicleTrip.ts";

// Chuyến xe YCN / YCX (không danh mục nhà xe — BE phieu_kho.thong_tin_xe): CHỈ gợi ý từ dữ liệu cũ, bấm chọn xe mới điền, gõ tay không tự điền.
const vehicles = [
  { bien_so: "51C-123.45", nha_xe: "Ahamove", ten_tai_xe: "An", so_dien_thoai: "0901" },
  { bien_so: "59H-111.11", nha_xe: "Lalamove", ten_tai_xe: "Bình", so_dien_thoai: null },
  { bien_so: "51C-999.99", nha_xe: "Ahamove", ten_tai_xe: "an", so_dien_thoai: "0901" },
];

test("plateKey / matchVehicles: lọc theo phần đã gõ, xe của nhà xe đang ghi lên trước, giới hạn số dòng", () => {
  assert.equal(plateKey(" 51c-123.45 "), "51C12345");
  assert.deepEqual(matchVehicles(vehicles, "51c").map((item) => item.bien_so), ["51C-123.45", "51C-999.99"]);
  assert.deepEqual(matchVehicles(vehicles, "", "lalamove").map((item) => item.bien_so), ["59H-111.11", "51C-123.45", "51C-999.99"]);
  assert.equal(matchVehicles(vehicles, "", "", 1).length, 1);
  assert.deepEqual(matchVehicles(vehicles, "99X"), []);
});

test("withFirstVehicle: xe gợi ý của nguồn lên đầu, bỏ trùng biển; không có biển → giữ nguyên", () => {
  const list = withFirstVehicle(vehicles, { bien_so: "59h111.11", nha_xe: "Tấn Tới", ten_tai_xe: "Cường" });
  assert.deepEqual(list.map((item) => item.bien_so), ["59h111.11", "51C-123.45", "51C-999.99"]);
  assert.equal(list[0].nha_xe, "Tấn Tới");
  assert.equal(withFirstVehicle(vehicles, null), vehicles);
  assert.equal(withFirstVehicle(vehicles, { nha_xe: "X" }), vehicles);
});

test("tripFromVehicle: bấm chọn xe → điền cả bộ, giữ ghi chú xe", () => {
  const current = { ...emptyTrip(), ten_tai_xe: "Cũ", ghi_chu: "xe lạnh" };
  assert.deepEqual(tripFromVehicle(current, vehicles[1]), { bien_so: "59H-111.11", nha_xe: "Lalamove", ten_tai_xe: "Bình", so_dien_thoai: "", ghi_chu: "xe lạnh" });
});

test("distinctValues: tài xế / SĐT khác nhau (không phân biệt hoa thường), gần nhất trước", () => {
  assert.deepEqual(distinctValues(vehicles, "ten_tai_xe"), ["An", "Bình"]);
  assert.deepEqual(distinctValues(vehicles, "so_dien_thoai"), ["0901"]);
});

test("tripFromSlip / tripPayload / sameTrip", () => {
  const trip = tripFromSlip({ bien_so: "51C-123.45", ten_tai_xe: "An" });
  assert.deepEqual(trip, { bien_so: "51C-123.45", nha_xe: "", ten_tai_xe: "An", so_dien_thoai: "", ghi_chu: "" });
  assert.deepEqual(tripPayload({ ...trip, bien_so: " 51C  1 " }), { bien_so: "51C 1", ten_tai_xe: "An" });
  assert.equal(tripPayload(emptyTrip()), null);
  assert.equal(sameTrip(trip, { ...trip, ten_tai_xe: " An " }), true);
  assert.equal(sameTrip(trip, { ...trip, bien_so: "X" }), false);
});
