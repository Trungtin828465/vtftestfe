import assert from "node:assert/strict";
import test from "node:test";
import { formatLotDay, formatLotMonth, lotDateLines, lotDateRows, shelfLife } from "../src/utils/lotExpiry.ts";

// HSD / NSX của lô lấy từ kiểm kê (BE lo_hang.han_dung): định dạng ngày, còn bao lâu tới HSD, dòng "số thùng : date".

test("định dạng ngày đủ / chỉ tháng", () => {
  assert.equal(formatLotDay("2027-05-31"), "31/05/2027");
  assert.equal(formatLotDay("2027-05"), "05/2027");
  assert.equal(formatLotDay(null), "");
  assert.equal(formatLotDay("abc"), "");
  assert.equal(formatLotMonth("2025-06-14"), "06/2025");
  assert.equal(formatLotMonth("2025-06"), "06/2025");
  assert.equal(formatLotMonth(""), "");
});

test("còn bao nhiêu tháng tới HSD", () => {
  assert.deepEqual(shelfLife("2027-05-31", "2026-12-10"), { kind: "months", value: 5 });
  assert.deepEqual(shelfLife("2027-05-09", "2026-12-10"), { kind: "months", value: 4 });
  // Chỉ có tháng → tính tới ngày cuối tháng.
  assert.deepEqual(shelfLife("2027-02", "2026-12-10"), { kind: "months", value: 2 });
  assert.deepEqual(shelfLife("2026-12-25", "2026-12-10"), { kind: "days", value: 15 });
  assert.deepEqual(shelfLife("2026-12-10", "2026-12-10"), { kind: "days", value: 0 });
  assert.deepEqual(shelfLife("2026-12-09", "2026-12-10"), { kind: "expired" });
  assert.deepEqual(shelfLife("2026-11", "2026-12-10"), { kind: "expired" });
  assert.equal(shelfLife(null, "2026-12-10"), null);
});

const dates = (dong) => ({ luc: "2026-12-10T01:00:00Z", so_kiem_ke: "KK-12-CG", dong });

const view = (lines) => lines.map((line) => [line.cartons, line.han_su_dung, Boolean(line.noDate)]);

test("số thùng luôn theo hệ thống; một HSD → cả số hệ thống", () => {
  const one = dates([{ han_su_dung: "2027-05-31", ngay_san_xuat: "2025-06-01", so_thung: 600, can_xem_lai: false }]);
  assert.deepEqual(view(lotDateLines(one, 540)), [[540, "2027-05-31", false]]);
  assert.deepEqual(view(lotDateLines(one, 0)), [[null, "2027-05-31", false]], "hệ thống 0 thùng → chỉ date");
});

test("nhiều HSD: chia số hệ thống theo số kho báo — xuất bớt trừ HSD gần trước, nhập thêm là 'chưa có date'", () => {
  const many = dates([
    { han_su_dung: "2027-07", ngay_san_xuat: null, so_thung: 320, can_xem_lai: true },
    { han_su_dung: "2027-05-31", ngay_san_xuat: "2025-06-01", so_thung: 600, can_xem_lai: false },
  ]);
  assert.deepEqual(view(lotDateLines(many, 920)), [[600, "2027-05-31", false], [320, "2027-07", false]], "bằng nhau → như kho báo, HSD gần trước");
  assert.deepEqual(view(lotDateLines(many, 700)), [[380, "2027-05-31", false], [320, "2027-07", false]], "đã xuất 220 → trừ HSD gần nhất");
  assert.deepEqual(view(lotDateLines(many, 200)), [[200, "2027-07", false]], "hết HSD gần → bỏ dòng");
  assert.deepEqual(view(lotDateLines(many, 1000)), [[600, "2027-05-31", false], [320, "2027-07", false], [80, null, true]], "nhập thêm 80 → chưa có date");
  for (const total of [920, 700, 200, 1000]) assert.equal(lotDateLines(many, total).reduce((sum, line) => sum + line.cartons, 0), total, `tổng = hệ thống (${total})`);
  const unknown = dates([{ han_su_dung: "2027-05-31", ngay_san_xuat: null, so_thung: null }, { han_su_dung: "2027-07", ngay_san_xuat: null, so_thung: 5 }]);
  assert.deepEqual(view(lotDateLines(unknown, 50)), [[null, "2027-05-31", false], [null, "2027-07", false]], "kho báo kg chưa quy đổi → chỉ date");
});

test("lô chưa có HSD / NSX → không có dòng", () => {
  assert.deepEqual(lotDateLines(null, 10), []);
  assert.deepEqual(lotDateLines(dates([]), 10), []);
  assert.deepEqual(lotDateRows(dates([{ han_su_dung: null, ngay_san_xuat: null, so_thung: 5 }])), []);
});

