import assert from "node:assert/strict";
import test from "node:test";
import {
  autoSalesCode, defaultFrameworkEnd, draftFromDetail, draftToInput, emailedIssueCodes, estimateKg, frameworkList, frameworkOnDate, frameworkState, lineAmount, lineFromStock, orderKindOf, orderStepProgress, suggestFrameworkNumber, packingHint, parseSelection,
  salesOrderPath, selectionParam, validateDraft,
} from "../src/utils/salesOrder.ts";

// Bán hàng (demo): bản nháp đơn từ lô tồn kho, kg ước tính như BE (issueKg), kiểm tra trước khi gửi, lựa chọn lô trên URL.

const stockRow = { id_kho: "K1", ten_kho: "Kho Con Gấu", id_lo: "LO-000001", sku: "PK-1210-F/26027", vtf_itemcode: "PK-1210-F", ten_hang: "Sườn vai",
  so_thung_kha_dung: 40, so_kg_kha_dung: 800, ma_hop_dong_nhap: "26027", ma_container: "MSGU1111111", xuat_xu: "SPAIN" };

test("lineFromStock: tự điền tên, xuất xứ, quy cách theo kg / thùng; số thùng + giá để trống", () => {
  const line = lineFromStock(stockRow);
  assert.equal(line.key, "K1|LO-000001");
  assert.equal(line.xuat_xu, "SPAIN");
  assert.equal(line.quy_cach_dong_goi, "20 kg/thùng");
  assert.equal(line.nguon, "26027 · MSGU1111111");
  assert.equal(line.so_thung, "");
  assert.equal(packingHint(0, 10), "");
});

test("estimateKg / lineAmount: theo tỉ lệ phần khả dụng, lấy hết thùng = hết kg", () => {
  const line = { ...lineFromStock(stockRow), so_thung: "10", don_gia: "85.000" };
  assert.equal(estimateKg(line), 200);
  assert.equal(lineAmount(line), 17000000);
  assert.equal(estimateKg({ ...line, so_thung: "40" }), 800);
  assert.equal(estimateKg({ ...line, so_thung: "3", avail_kg: 100, avail_thung: 7 }), 42.857);
  assert.equal(estimateKg({ ...line, so_thung: "" }), null);
  assert.equal(lineAmount({ ...line, don_gia: "" }), null);
});

test("validateDraft / draftToInput: số HĐ trống = BE tự cấp; bắt buộc ngày / khách / dòng; thùng nguyên ≤ tồn; đã ký chỉ gửi ghi chú", () => {
  const draft = { ma_hop_dong: "", ngay_hop_dong: "2026-12-03", id_khach_hang: "", ghi_chu: "", lines: [] };
  assert.deepEqual(validateDraft(draft), { field: "id_khach_hang" }, "không bắt nhập số hợp đồng");
  assert.equal("ma_hop_dong" in draftToInput(draft, true), false, "không gửi số đơn — BE luôn tự cấp (09/12/2026)");
  assert.equal(autoSalesCode(7, "THT Mart"), "007-VTF-THTMART", "số đơn = <số>-VTF-<tên khách bỏ dấu in hoa> (09/12/2026)");
  assert.equal(autoSalesCode(42, "Tuệ Ngân"), "042-VTF-TUENGAN");
  draft.ma_hop_dong = " 01/hđmb-vtf/kh ";
  assert.deepEqual(validateDraft(draft), { field: "id_khach_hang" });
  draft.id_khach_hang = "KH01";
  assert.deepEqual(validateDraft(draft), { field: "lines" });
  draft.lines = [{ ...lineFromStock(stockRow), so_thung: "1.5" }];
  assert.deepEqual(validateDraft(draft), { field: "line_cartons", line: 1 });
  draft.lines[0].so_thung = "41";
  assert.deepEqual(validateDraft(draft), { field: "line_over", line: 1, max: 40 });
  draft.lines[0].so_thung = "40";
  draft.lines[0].don_gia = "abc";
  assert.deepEqual(validateDraft(draft), { field: "line_price", line: 1 });
  draft.lines[0].don_gia = "";
  assert.equal(validateDraft(draft), null, "chưa có giá vẫn lưu được (chưa tải được hợp đồng)");
  const input = draftToInput(draft, true);
  assert.equal("ma_hop_dong" in input, false, "số gõ trong bản nháp cũng không gửi");
  assert.deepEqual(input.lines, [{ id_kho: "K1", id_lo: "LO-000001", ten_hang: "Sườn vai", so_thung: 40, don_gia: null, quy_cach_dong_goi: "20 kg/thùng", xuat_xu: "SPAIN" }]);
  draft.id_khach_hang = "";
  assert.equal(validateDraft(draft, true), null);
  assert.deepEqual(draftToInput({ ...draft, ghi_chu: " Giao sáng " }, false, true), { ghi_chu: "Giao sáng", giao_hang: draft.giao_hang });
});

test("draftFromDetail: giữ tồn khả dụng hiện tại làm giới hạn; lựa chọn lô trên URL; đường dẫn mã hoá '/'", () => {
  const draft = draftFromDetail({
    ma_hop_dong: "01/HĐMB-VTF/KH", ngay_hop_dong: "2026-12-03", id_khach_hang: "KH01", ghi_chu: null,
    lines: [{ id_kho: "K1", id_lo: "LO-1", ten_hang: "Sườn", so_thung: 10, don_gia: 85000, quy_cach_dong_goi: null, xuat_xu: "SPAIN", so_thung_kha_dung: 30, so_kg_kha_dung: 600 }],
  });
  assert.equal(draft.lines[0].so_thung, "10");
  assert.equal(draft.lines[0].avail_thung, 30);
  assert.deepEqual(parseSelection(selectionParam(["K1|LO-1", "K2|LO-2"]) + ",bad,K1|LO-1"), ["K1|LO-1", "K2|LO-2"]);
  assert.equal(salesOrderPath("01/HĐMB-VTF/KH"), "/sales/01%2FH%C4%90MB-VTF%2FKH");
});

test("HĐNT: còn hiệu lực tại ngày đơn → đơn hàng; hết hạn / trước ngày ký / chưa có file → hợp đồng (khớp BE orderKind)", () => {
  const framework = { so_hop_dong: "01/HĐNT", ngay_bat_dau: "2026-01-02", ngay_ket_thuc: "2026-12-31", fileUrl: "https://drive/x" };
  assert.equal(frameworkState(framework, "2026-12-31"), "valid");
  assert.equal(orderKindOf(framework, "2026-12-04"), "don_hang");
  assert.equal(frameworkState(framework, "2027-01-01"), "expired");
  assert.equal(frameworkState(framework, "2026-01-01"), "not_started");
  assert.equal(orderKindOf(framework, "2026-01-01"), "hop_dong");
  assert.equal(frameworkState({ ...framework, fileUrl: "" }, "2026-06-01"), "none");
  assert.equal(frameworkState(null, "2026-06-01"), "none");
  assert.equal(defaultFrameworkEnd("2026-03-15"), "2026-12-31");
  assert.equal(defaultFrameworkEnd(""), "");
});

test("HĐNT nhiều bản (ghi thêm): khớp theo ngày đơn, đơn cũ vẫn theo HĐNT cũ; nhận bản cũ một object", () => {
  const y2026 = { so_hop_dong: "01/2026", ngay_bat_dau: "2026-01-01", ngay_ket_thuc: "2026-12-31", fileUrl: "u26" };
  const y2027 = { so_hop_dong: "01/2027", ngay_bat_dau: "2027-01-01", ngay_ket_thuc: "2027-12-31", fileUrl: "u27" };
  assert.deepEqual(frameworkList([y2026, y2027]).map((f) => f.so_hop_dong), ["01/2027", "01/2026"]);
  assert.equal(frameworkOnDate([y2026, y2027], "2026-03-10")?.so_hop_dong, "01/2026");
  assert.equal(orderKindOf([y2026, y2027], "2027-02-01"), "don_hang");
  assert.equal(orderKindOf([y2026, y2027], "2025-12-31"), "hop_dong");
  assert.equal(frameworkOnDate(y2026, "2026-05-05")?.so_hop_dong, "01/2026", "bản cũ một object");
  assert.deepEqual(frameworkList(null), []);
  assert.deepEqual(frameworkList([{ ...y2026, fileUrl: "" }]), [], "thiếu file = không tính");
});

test("YCX đã gửi email kho: danh sách số YCX, bản cũ một số, chưa có", () => {
  assert.deepEqual([...emailedIssueCodes({ gui_email_ycx: { so_phieu: ["YCX-1", "YCX-2"] } })], ["YCX-1", "YCX-2"]);
  assert.deepEqual([...emailedIssueCodes({ gui_email_ycx: { so_phieu: "YCX-9" } })], ["YCX-9"]);
  assert.equal(emailedIssueCodes({}).size, 0);
  assert.equal(emailedIssueCodes(null).size, 0);
});

test("node 1 nhập số thùng + kg cân (09/12/2026): bản nháp gửi so_kg_can, thành tiền theo kg đang nhập, kg ≤ 0 báo lỗi, dòng mới thêm không gửi kg", () => {
  const draft = draftFromDetail({
    ma_hop_dong: "01/ĐH-VTF", ngay_hop_dong: "2026-12-09", id_khach_hang: "KH1", ghi_chu: null,
    lines: [{ id_kho: "K1", id_lo: "L1", ten_hang: "Sườn", so_thung: 0, don_gia: 50000, quy_cach_dong_goi: null, xuat_xu: null, so_thung_kha_dung: 40, so_kg_kha_dung: 800, so_kg_can: null }],
  });
  assert.equal(draft.lines[0].kg_can_text, "");
  const typed = { ...draft, lines: [{ ...draft.lines[0], so_thung: "10", kg_can_text: "201,5" }] };
  assert.equal(lineAmount(typed.lines[0]), 10075000, "thành tiền theo kg cân đang nhập");
  assert.equal(validateDraft(typed), null);
  const input = draftToInput(typed, false);
  assert.equal(input.lines[0].so_thung, 10);
  assert.equal(input.lines[0].so_kg_can, 201.5);
  assert.equal("so_kg_can" in draftToInput(draft, false).lines[0], false, "không sửa ô kg → không gửi, BE giữ số đang lưu");
  // Đơn đã có kg cân 300 (lưu ở node 2 / người khác): bản nháp không sửa kg → không ghi đè; xoá trắng ô → gửi null (chưa cân).
  const weighed = draftFromDetail({ ...draft, ghi_chu: null, lines: [{ id_kho: "K1", id_lo: "L1", ten_hang: "Sườn", so_thung: 10, don_gia: 50000, quy_cach_dong_goi: null, xuat_xu: null, so_thung_kha_dung: 40, so_kg_kha_dung: 800, so_kg_can: 300 }] });
  assert.equal("so_kg_can" in draftToInput({ ...weighed, lines: [{ ...weighed.lines[0], don_gia: "51000" }] }, false).lines[0], false, "chỉ sửa giá: không gửi kg");
  assert.equal(draftToInput({ ...weighed, lines: [{ ...weighed.lines[0], kg_can_text: "" }] }, false).lines[0].so_kg_can, null);
  assert.deepEqual(validateDraft({ ...draft, lines: [{ ...draft.lines[0], so_thung: "", kg_can_text: "50" }] }), { field: "line_kg_cartons", line: 1 }, "kg mà chưa có số thùng");
  assert.deepEqual(validateDraft({ ...draft, lines: [{ ...draft.lines[0], kg_can_text: "0" }] }), { field: "line_kg", line: 1 });
  const added = { ...draft, lines: [{ ...draft.lines[0], kg_can_text: undefined }] };
  assert.equal("so_kg_can" in draftToInput(added, false).lines[0], false, "dòng mới thêm: BE giữ số cũ");
});

test("bán theo loại sản phẩm: gộp loại, gợi ý lô HSD gần nhất, chọn loại trên URL", async () => {
  const { groupStockTypes, suggestLot, parseTypeSelection, typeSelectionParam, lotKey: key, lineFromStock: fromStock } = await import("../src/utils/salesOrder.ts");
  const lot = (id_lo, extra) => ({ id_kho: "K1", ten_kho: "Kho A", id_lo, ten_hang: "Sườn", vtf_itemcode: "PK-1820-F", so_thung_kha_dung: 10, so_kg_kha_dung: 200, ...extra });
  const rows = [
    lot("L1", { loai_san_pham: "Sườn heo", han_dung: { dong: [{ han_su_dung: "2027-07-31" }] } }),
    lot("L2", { loai_san_pham: "sườn HEO", han_dung: { dong: [{ han_su_dung: "2027-05" }] }, so_thung_kha_dung: 5 }),
    lot("L3", { loai_san_pham: "Sườn heo", han_dung: null, so_thung_kha_dung: 50 }),
    lot("L4", { loai_san_pham: null, ten_hang: "Ba chỉ" }),
  ];
  const groups = groupStockTypes(rows);
  assert.deepEqual(groups.map((group) => [group.name, group.cartons, group.rows.length]), [["Ba chỉ", 10, 1], ["Sườn heo", 65, 3]]);
  const ribs = groups[1].rows;
  assert.equal(suggestLot(ribs).id_lo, "L2", "HSD gần nhất trước");
  assert.equal(suggestLot(ribs, new Set([key(ribs[1])])).id_lo, "L1");
  assert.equal(suggestLot(ribs, new Set(ribs.slice(0, 2).map(key))).id_lo, "L3", "chưa có HSD xếp sau");
  assert.equal(suggestLot([lot("L9", { so_thung_kha_dung: 0 })]), null);
  assert.deepEqual(parseTypeSelection(typeSelectionParam(["Sườn heo", "Ba chỉ", "Sườn heo"])), ["Sườn heo", "Ba chỉ"]);
  assert.equal(fromStock(rows[0]).loai, "Sườn heo");
});

test("orderStepProgress: bỏ giỏ hàng + node không áp dụng, liệt kê bước còn thiếu theo thứ tự", () => {
  const land = [{ key: "gio_hang", done: true }, { key: "hop_dong", done: true }, { key: "ycx", done: true }, { key: "xuat_kho", done: false },
    { key: "giao_hang", done: false, na: true }, { key: "hoa_don_vat", done: false }];
  assert.deepEqual(orderStepProgress(land), { done: 2, total: 4, missing: ["xuat_kho", "hoa_don_vat"] });
  const sea = [{ key: "gio_hang", done: true }, { key: "hop_dong", done: true }, { key: "nhan_tien", done: true }, { key: "hoa_don_vat", done: true }];
  assert.deepEqual(orderStepProgress(sea), { done: 3, total: 3, missing: [] });
  assert.deepEqual(orderStepProgress(null), { done: 0, total: 0, missing: [] });
});

test("suggestFrameworkNumber: <STT>-HDNT-VTF-<KHÁCH>-<năm>, STT tiếp theo trong cùng năm của khách", () => {
  assert.equal(suggestFrameworkNumber([], "Tuệ Ngân", "2026-03-01"), "01-HDNT-VTF-TUENGAN-26");
  assert.equal(suggestFrameworkNumber(["01-HDNT-VTF-TUENGAN-26", "03-HDNT-VTF-TUENGAN-26", "05-HDNT-VTF-TUENGAN-25", "01/HĐNT-VTF/KH"], "Tuệ Ngân", "2026-09-01"), "04-HDNT-VTF-TUENGAN-26");
  assert.equal(suggestFrameworkNumber(["01-HDNT-VTF-TUENGAN-26"], "Tuệ Ngân", "2027-01-02"), "01-HDNT-VTF-TUENGAN-27", "năm mới đếm lại");
  assert.equal(suggestFrameworkNumber([], "", "2026-01-01"), "01-HDNT-VTF-KH-26", "chưa có tên khách");
});

test("draftFromDetail: dòng trên biển mở lại vẫn ghi 'HĐ nhập · cont' (không chỉ số cont)", () => {
  const draft = draftFromDetail({
    ma_hop_dong: "015-VTF-MINHPHAT", ngay_hop_dong: "2026-12-14", id_khach_hang: "KH1", ghi_chu: null, hinh_thuc_ban: "tren_bien",
    lines: [{ id_kho: null, id_lo: null, id_chi_tiet_container: "CC1", ma_container: "MSKU5551234", ma_hop_dong_nhap: "26045", ten_hang: "Sườn", so_thung: 100, don_gia: null, quy_cach_dong_goi: null, xuat_xu: null }],
  });
  assert.equal(draft.lines[0].nguon, "26045 · MSKU5551234");
  assert.equal(draft.lines[0].ten_kho, "MSKU5551234");
});
