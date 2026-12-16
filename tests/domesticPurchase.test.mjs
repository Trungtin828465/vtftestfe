import assert from "node:assert/strict";
import test from "node:test";
import {
  autoDomesticCode,
  domesticPurchasePath, draftFromDetail, draftToInput, emptyDraft, filledLines, formatDate, lineAmount, normalizeContractCode,
  parseNumberInput, supplierContractGaps, validateDraft,
} from "../src/utils/domesticPurchase.ts";

// Mua hàng trong nước (bảng riêng): đọc số nhập tay, bản nháp form, kiểm tra trước khi gửi (khớp BE utils/domesticPurchase.js).

test("parseNumberInput: số kiểu VN / EN, trống → null, sai / âm → NaN", () => {
  assert.equal(parseNumberInput("1.234,5"), 1234.5);
  assert.equal(parseNumberInput("1,234.5"), 1234.5);
  assert.equal(parseNumberInput("1,5"), 1.5);
  assert.equal(parseNumberInput("12,345,678"), 12345678);
  assert.equal(parseNumberInput("1.234.567"), 1234567);
  assert.equal(parseNumberInput("40.000"), 40000);
  assert.equal(parseNumberInput(" 95000 "), 95000);
  assert.equal(parseNumberInput(""), null);
  assert.ok(Number.isNaN(parseNumberInput("abc")));
  assert.ok(Number.isNaN(parseNumberInput("-5")));
});

test("lineAmount: thành tiền nhập tay ưu tiên, không thì kg × đơn giá làm tròn", () => {
  assert.equal(lineAmount({ so_kg: "1.234,5", don_gia: "95000" }), 117277500);
  assert.equal(lineAmount({ so_kg: "10", don_gia: "5", thanh_tien: "60" }), 60);
  assert.equal(lineAmount({ so_kg: "10" }), null);
});

test("số hợp đồng: chữ hoa bỏ khoảng trắng; đường dẫn mã hoá được dấu '/'", () => {
  assert.equal(normalizeContractCode(" hđ 12/2026 "), "HĐ12/2026");
  assert.equal(domesticPurchasePath("HĐ12/2026"), "/domestic-purchases/H%C4%9012%2F2026");
});

test("validateDraft / draftToInput: bỏ dòng trống, số HĐ trống = BE tự cấp, bắt buộc ngày / NCC / tên hàng, không gửi tiền khi không có quyền", () => {
  const draft = emptyDraft("2026-11-14");
  assert.deepEqual(validateDraft(draft, true), { field: "id_ncc" }, "không bắt nhập số hợp đồng");
  assert.equal(autoDomesticCode(7), "007/HĐMH-VTF");
  draft.ma_hop_dong = " hđ 01 ";
  assert.deepEqual(validateDraft(draft, true), { field: "id_ncc" });
  draft.id_ncc = "VN01";
  assert.deepEqual(validateDraft(draft, true), { field: "lines" });
  draft.lines[0] = { ...draft.lines[0], so_kg: "100" };
  assert.deepEqual(validateDraft(draft, true), { field: "line_name", line: 1 });
  draft.lines[0] = { ...draft.lines[0], ten_hang: "Mỡ lưng", don_gia: "x" };
  assert.deepEqual(validateDraft(draft, true), { field: "line_number", line: 1, column: "don_gia" });
  assert.equal(validateDraft(draft, false), null);
  draft.lines[0].don_gia = "40.000";
  draft.lines.push({ ...draft.lines[0], key: "x", ten_hang: "", so_kg: "", don_gia: "" });
  assert.equal(validateDraft(draft, true), null);
  assert.equal(filledLines(draft.lines).length, 1);
  const input = draftToInput(draft, true);
  assert.equal(input.ma_hop_dong, "HĐ01");
  assert.equal(input.so_hoa_don_vat, null);
  assert.deepEqual(input.lines, [{
    id_chi_tiet: null, ten_hang: "Mỡ lưng", so_kien: null, don_vi_kien: null, so_kg: 100, quy_cach_dong_goi: null, xuat_xu: null, don_gia: 40000, thanh_tien: null,
  }]);
  const hidden = draftToInput(draft, false, false);
  assert.equal("don_gia" in hidden.lines[0], false);
  assert.equal("ma_hop_dong" in hidden, false); // sửa: không gửi số hợp đồng
});

test("draftFromDetail: giữ id dòng và hoá đơn VAT; số thành chuỗi để sửa", () => {
  const draft = draftFromDetail({
    ma_hop_dong: "HD01", ngay_hop_dong: "2026-11-14", id_ncc: "VN01", so_hoa_don_vat: "0001234", ngay_hoa_don_vat: null,
    lines: [{ id_chi_tiet: 5, ten_hang: "Mỡ lưng", so_kien: null, don_vi_kien: null, so_kg: 100, don_gia: 40000 }],
  });
  assert.equal(draft.so_hoa_don_vat, "0001234");
  assert.equal(draft.ngay_hoa_don_vat, "");
  assert.equal(draft.lines[0].id_chi_tiet, 5);
  assert.equal(draft.lines[0].so_kg, "100");
  assert.equal(draft.lines[0].thanh_tien, "");
});

test("hợp đồng mua: quy cách / xuất xứ theo dòng; đã có hợp đồng ký chỉ gửi hoá đơn VAT; thông tin bên bán còn thiếu", () => {
  const draft = draftFromDetail({
    ma_hop_dong: "HD02", ngay_hop_dong: "2026-12-03", id_ncc: "VN01", so_hoa_don_vat: null, ngay_hoa_don_vat: null,
    lines: [{ id_chi_tiet: 9, ten_hang: "Ba chỉ", so_kien: 10, don_vi_kien: null, so_kg: 200, don_gia: 85000, quy_cach_dong_goi: "20kg/thùng", xuat_xu: "Brazil" }],
  });
  assert.equal(draft.lines[0].quy_cach_dong_goi, "20kg/thùng");
  assert.equal(draftToInput(draft, true, false).lines[0].xuat_xu, "Brazil");
  draft.lines[0].xuat_xu = "  ";
  assert.equal(draftToInput(draft, true, false).lines[0].xuat_xu, null);
  // Chỉ nhập xuất xứ cũng là dòng có dữ liệu.
  assert.equal(filledLines([{ ...draft.lines[0], id_chi_tiet: null, ten_hang: "", so_kien: "", so_kg: "", don_gia: "", quy_cach_dong_goi: "", xuat_xu: "Úc" }]).length, 1);

  draft.so_hoa_don_vat = " VAT-1 ";
  draft.id_ncc = "";
  assert.deepEqual(validateDraft(draft, true), { field: "id_ncc" });
  assert.equal(validateDraft(draft, true, true), null, "đã ký: không xét phần hợp đồng");
  assert.deepEqual(draftToInput(draft, true, false, true), { so_hoa_don_vat: "VAT-1", ngay_hoa_don_vat: null });

  assert.deepEqual(supplierContractGaps({}), ["ncc_dia_chi", "ncc_ma_so_thue", "ncc_nguoi_dai_dien", "ncc_tai_khoan"]);
  assert.deepEqual(supplierContractGaps({ dia_chi: "Q1", ma_so_thue: "03", nguoi_dai_dien: "A", so_tai_khoan: "1", ngan_hang: " " }), ["ncc_tai_khoan"]);
  assert.deepEqual(supplierContractGaps({ dia_chi: "Q1", ma_so_thue: "03", nguoi_dai_dien: "A", so_tai_khoan: "1", ngan_hang: "ACB" }), []);
});

test("formatDate", () => {
  assert.equal(formatDate("2026-11-14"), "14/11/2026");
  assert.equal(formatDate(null), "");
});
