import assert from "node:assert/strict";
import test from "node:test";
import { shipmentJourney } from "../src/utils/shipmentJourney.ts";

const doc = (id, status = "ok") => ({ id, status });

test("Chưa về cảng: chưa có đơn đăng ký kiểm dịch (gồm đơn đang lên đơn và đơn đang trên biển)", () => {
  assert.equal(shipmentJourney({ status: "missing_docs", documents: [] }), "not_arrived");
  assert.equal(shipmentJourney({ status: "shipping", documents: [doc("INV"), doc("BL"), doc("DON_KD", "missing")] }), "not_arrived");
});

test("Đã cập cảng: có đơn đăng ký kiểm dịch, kể cả còn thiếu B/L / CO / HC hoặc đã sang bước sau", () => {
  assert.equal(shipmentJourney({ status: "shipping", documents: [doc("CO", "missing"), doc("DON_KD")] }), "arrived");
  assert.equal(shipmentJourney({ status: "shipping", documents: [doc("DON_KD"), doc("TK"), doc("QDTQ")] }), "arrived");
});

test("đơn hủy / hoàn thành không thuộc hai ô này (mỗi đơn đúng một ô)", () => {
  assert.equal(shipmentJourney({ status: "cancelled", documents: [doc("DON_KD")] }), null);
  assert.equal(shipmentJourney({ status: "cancelled", documents: [] }), null);
  assert.equal(shipmentJourney({ status: "completed", documents: [doc("DON_KD")] }), null);
});
