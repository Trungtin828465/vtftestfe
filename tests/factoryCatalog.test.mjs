import assert from "node:assert/strict";
import test from "node:test";
import {
  draftsForSupplier, duplicateDraft, factoryChoicePayload, factoryCodeKey, factoryKey, factoryLabel, factoryMatchesQuery,
  planSupplierFactoryChanges, rankFactoriesForSupplier, sameFactoryChoice, singleSupplierFactory,
} from "../src/utils/factoryCatalog.ts";

// Mỗi dòng một cơ sở: tên + một mã + quốc gia; id_ncc trống = nhà máy độc lập.
const tonNw = { id_nha_may: "NM001", id_ncc: "NCC_TON", ten_nha_may: "TONNIES", ma_nha_may: "DE NW 20202 EG", quoc_gia: "GERMANY" };
const tonDk = { id_nha_may: "NM002", id_ncc: "NCC_TON", ten_nha_may: "TONNIES", ma_nha_may: "DK 1234", quoc_gia: "DENMARK" };
const ccv = { id_nha_may: "NM003", id_ncc: "NCC_CCV", ten_nha_may: "CCV", ma_nha_may: "ES-10.07957/Z/CE", quoc_gia: "SPAIN" };
const corall = { id_nha_may: "NM004", id_ncc: null, ten_nha_may: "CORALL", ma_nha_may: null, quoc_gia: "RUSSIA" };
const factories = [tonNw, tonDk, ccv, corall];
const direct = { id_ncc: "NCC_TON", loai_ncc: "quoc_te" };
const trader = { id_ncc: "NCC_VET", loai_ncc: "trung_gian" };

test("nhãn, khoá không trùng (tên, mã), tìm theo tên / mã / quốc gia", () => {
  assert.equal(factoryLabel(tonNw), "TONNIES · DE NW 20202 EG · GERMANY");
  assert.equal(factoryLabel(corall), "CORALL · RUSSIA");
  assert.equal(factoryKey(" tonnies ", "de-nw-20202-eg"), factoryKey("TONNIES", "DE NW 20202 EG"));
  assert.notEqual(factoryKey("TONNIES", "DK 1234"), factoryKey("TONNIES", "DE NW 20202 EG"));
  assert.equal(factoryCodeKey(" es-10.07957/z/ce "), "ES1007957ZCE");
  assert.equal(factoryMatchesQuery(tonNw, "tönn"), true);
  assert.equal(factoryMatchesQuery(ccv, "10.07957"), true);
  assert.equal(factoryMatchesQuery(tonDk, "denmark"), true);
  assert.equal(factoryMatchesQuery(corall, "spain"), false);
});

test("ô chọn: NCC thật chỉ thấy nhà máy của mình (gõ thì thấy thêm nhà máy khác); trader thấy mọi nhà máy kể cả độc lập", () => {
  const idle = rankFactoriesForSupplier(factories, direct, "");
  assert.deepEqual(idle.own.map((f) => f.id_nha_may), ["NM001", "NM002"], "sắp theo tên · mã · quốc gia");
  assert.deepEqual(idle.others, []);
  assert.deepEqual(rankFactoriesForSupplier(factories, direct, "coral").others.map((f) => f.id_nha_may), ["NM004"]);
  const all = rankFactoriesForSupplier(factories, trader, "");
  assert.deepEqual(all.own, []);
  assert.equal(all.others.length, 4);
});

test("tự điền: chỉ NCC thật có đúng một nhà máy", () => {
  assert.equal(singleSupplierFactory(factories, { id_ncc: "NCC_CCV", loai_ncc: "quoc_te" })?.id_nha_may, "NM003");
  assert.equal(singleSupplierFactory(factories, direct), null, "TONNIES có 2 cơ sở: không tự điền");
  assert.equal(singleSupplierFactory(factories, { id_ncc: "NCC_CCV", loai_ncc: "trung_gian" }), null, "trader: không tự điền");
});

test("lựa chọn nhà máy của dòng: payload nhà máy có sẵn / nhà máy mới (độc lập hoặc gắn NCC)", () => {
  assert.deepEqual(factoryChoicePayload({ id_nha_may: "NM001", nha_may_moi: null }), { id_nha_may: "NM001" });
  assert.deepEqual(factoryChoicePayload({ id_nha_may: null, nha_may_moi: { ten_nha_may: " Agro ", ma_nha_may: "", quoc_gia: "RUSSIA", id_ncc: "" } }), {
    id_nha_may: null, nha_may_moi: { ten_nha_may: "Agro", ma_nha_may: null, quoc_gia: "RUSSIA", id_ncc: null },
  });
  assert.deepEqual(factoryChoicePayload({ id_nha_may: null, nha_may_moi: null }), { id_nha_may: null });
  assert.equal(sameFactoryChoice({ id_nha_may: "NM001", nha_may_moi: null }, { id_nha_may: "NM001", nha_may_moi: null }), true);
  assert.equal(sameFactoryChoice({ id_nha_may: null, nha_may_moi: null }, { id_nha_may: "NM001", nha_may_moi: null }), false);
});

test("form nhà cung cấp: tạo mới, sửa, chuyển nhà máy độc lập về NCC, bỏ ra thành độc lập; trùng (tên, mã) trong form", () => {
  const drafts = draftsForSupplier(factories, "NCC_TON");
  assert.deepEqual(drafts.map((draft) => draft.id_nha_may), ["NM001", "NM002"]);
  const edited = [
    { ...drafts[1], quoc_gia: "denmark " }, // NM002: không đổi thật (chỉ khác hoa / thường, khoảng trắng)
    // NM001 bỏ khỏi form → thành độc lập
    { key: "x", id_nha_may: "NM004", ten_nha_may: "CORALL", ma_nha_may: "RU-069/KX14227", quoc_gia: "RUSSIA" }, // nhận nhà máy độc lập + thêm mã
    { key: "y", id_nha_may: null, ten_nha_may: " tonnies ", ma_nha_may: "st-00688", quoc_gia: "germany" },
  ];
  assert.deepEqual(planSupplierFactoryChanges(edited, factories, "NCC_TON"), [
    { kind: "update", id: "NM001", label: "TONNIES · DE NW 20202 EG · GERMANY", patch: { id_ncc: null } },
    { kind: "update", id: "NM004", label: "CORALL · RUSSIA", patch: { ma_nha_may: "RU-069/KX14227", id_ncc: "NCC_TON" } },
    { kind: "create", data: { ten_nha_may: "TONNIES", ma_nha_may: "ST-00688", quoc_gia: "GERMANY", id_ncc: "NCC_TON" } },
  ]);
  assert.deepEqual(planSupplierFactoryChanges(drafts, factories, "NCC_TON"), [], "không sửa gì: không ghi");
  assert.equal(duplicateDraft([...drafts, { key: "z", id_nha_may: null, ten_nha_may: "tonnies", ma_nha_may: "dk-1234", quoc_gia: "" }]), "TONNIES · DK-1234");
  assert.equal(duplicateDraft(drafts), null);
});

test("nhà máy mới: chọn nhà cung cấp thì quốc gia đổi theo nước NCC đó (ô trống / chưa sửa tay), sửa tay thì giữ", async () => {
  const { countryForFactoryOwner } = await import("../src/utils/factoryCatalog.ts");
  // Mặc định là nước NCC trên PI (SPAIN) → chọn NCC Đức thì đổi sang GERMANY.
  assert.equal(countryForFactoryOwner("SPAIN", "Spain", "germany"), "GERMANY");
  // Ô trống (PI là trader) → theo nước NCC vừa chọn.
  assert.equal(countryForFactoryOwner("", "", "Denmark"), "DENMARK");
  // Đã sửa tay sang nước khác → giữ.
  assert.equal(countryForFactoryOwner("POLAND", "SPAIN", "GERMANY"), "POLAND");
  // NCC mới không ghi nước → giữ.
  assert.equal(countryForFactoryOwner("SPAIN", "SPAIN", ""), "SPAIN");
});
