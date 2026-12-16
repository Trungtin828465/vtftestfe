import assert from "node:assert/strict";
import test from "node:test";
import { formatViDateTime, formatViNumber, formatViShortDateTime } from "../src/utils/warehouseFormat.ts";

// Formatter dùng lại phải ra đúng chuỗi như toLocaleString("vi-VN", ...) cũ của các màn Kho.
test("formatViNumber = toLocaleString vi-VN với cùng số chữ số lẻ", () => {
  for (const value of [0, 1, 999, 1000, 21883.456789, -1234.5, 0.0005, NaN]) {
    for (const digits of [0, 1, 3]) {
      assert.equal(formatViNumber(value, digits), Number(value).toLocaleString("vi-VN", { maximumFractionDigits: digits }), `${value} / ${digits}`);
    }
  }
  assert.equal(formatViNumber(1234.5678), (1234.5678).toLocaleString("vi-VN", { maximumFractionDigits: 3 }), "mặc định 3 chữ số lẻ");
});

test("formatViDateTime / formatViShortDateTime = toLocaleString vi-VN", () => {
  for (const value of ["2026-11-21T02:30:05.000Z", "2026-01-02T23:59:59.000Z", 0]) {
    assert.equal(formatViDateTime(value), new Date(value).toLocaleString("vi-VN"));
    assert.equal(formatViShortDateTime(value), new Date(value).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }));
  }
  assert.equal(formatViDateTime("không phải ngày"), new Date("không phải ngày").toLocaleString("vi-VN"), "ngày sai: như toLocaleString (Invalid Date), không ném lỗi");
});
