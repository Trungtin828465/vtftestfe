import type { FactoryRecord, SupplierRecord } from "@/types/postgresShipment";

/** Trader (nha_cung_cap.loai_ncc = trung_gian): ô chọn nhà máy của đơn hiện mọi nhà máy, không tự điền nhà máy. */
export function isTraderSupplier(supplier: Pick<SupplierRecord, "loai_ncc"> | null | undefined): boolean {
  return supplier?.loai_ncc === "trung_gian";
}

// Hàm thuần cho nhà máy (bảng nha_may): mỗi dòng một cơ sở — tên + một mã + quốc gia, thuộc tối đa một nhà cung cấp (id_ncc trống
// = nhà máy độc lập). Không trùng cặp (tên, mã) — khớp quy tắc BE be/src/utils/factoryCatalog.js + nhaMayService.

/** Khoá tìm kiếm: bỏ dấu, chữ thường, chỉ chữ + số cách nhau một khoảng trắng ("Tönnies" ~ "tonnies"). */
export function factorySearchKey(value: unknown): string {
  return String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Khoá so sánh mã nhà máy (như BE + index uq_nha_may_ten_ma: chỉ giữ chữ / số ASCII): "ES-10.07957/Z/CE" ~ "es 10.07957 z ce". */
export function factoryCodeKey(value: unknown): string {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Khoá không trùng của nhà máy: tên (viết hoa, bỏ khoảng trắng thừa) + mã (factoryCodeKey). */
export function factoryKey(name: unknown, code: unknown): string {
  return `${String(name ?? "").replace(/\s+/g, " ").trim().toUpperCase()}|${factoryCodeKey(code)}`;
}

/** "TONNIES · DE NW 20202 EG · GERMANY" (bỏ phần trống). */
export function factoryLabel(factory: Pick<FactoryRecord, "ten_nha_may" | "ma_nha_may" | "quoc_gia"> | null | undefined): string {
  if (!factory) return "";
  return [factory.ten_nha_may, factory.ma_nha_may, factory.quoc_gia].map((value) => String(value || "").trim()).filter(Boolean).join(" · ");
}

/** Gõ để lọc: theo tên, mã, quốc gia (bỏ dấu, không phân biệt hoa / thường; mã so theo chữ + số). */
export function factoryMatchesQuery(factory: FactoryRecord, query: string): boolean {
  const key = factorySearchKey(query);
  if (!key) return true;
  const codeKey = factoryCodeKey(query);
  return [factory.ten_nha_may, factory.quoc_gia].some((value) => factorySearchKey(value).includes(key))
    || (codeKey.length >= 2 && factoryCodeKey(factory.ma_nha_may).includes(codeKey));
}

/** Tên đã gõ trùng đúng tên một nhà máy (bỏ dấu, hoa / thường). */
export function factoryNameMatches(factory: FactoryRecord, text: string): boolean {
  const key = factorySearchKey(text);
  return Boolean(key) && factorySearchKey(factory.ten_nha_may) === key;
}

const byLabel = (a: FactoryRecord, b: FactoryRecord) => factoryLabel(a).localeCompare(factoryLabel(b), "vi");

/**
 * Danh sách cho ô chọn nhà máy của dòng item code:
 * - own: nhà máy của nhà cung cấp của đơn (id_ncc), luôn hiện;
 * - others: trader (hoặc chưa chọn nhà cung cấp) → mọi nhà máy khác (kể cả nhà máy độc lập); nhà cung cấp thật → chỉ hiện khi
 *   đang gõ, để thấy nhà máy đã có trước khi tạo trùng.
 */
export function rankFactoriesForSupplier(factories: FactoryRecord[], supplier: Pick<SupplierRecord, "id_ncc" | "loai_ncc"> | null, query: string): { own: FactoryRecord[]; others: FactoryRecord[] } {
  const supplierId = supplier?.id_ncc || "";
  const isOwn = (factory: FactoryRecord) => Boolean(supplierId) && factory.id_ncc === supplierId;
  const own = factories.filter((factory) => isOwn(factory) && factoryMatchesQuery(factory, query)).sort(byLabel);
  const showOthers = !supplier || isTraderSupplier(supplier) || Boolean(factorySearchKey(query));
  const others = showOthers ? factories.filter((factory) => !isOwn(factory) && factoryMatchesQuery(factory, query)).sort(byLabel) : [];
  return { own, others };
}

/**
 * Quốc gia của nhà máy khi chọn nhà cung cấp gắn với nhà máy (người dùng chốt 25/11/2026: chọn NCC thì quốc gia đổi theo NCC đó, không cứng theo NCC
 * trên PI): ô quốc gia trống hoặc vẫn là nước của NCC trước (chưa sửa tay) → nước NCC mới; đã sửa tay (nhà máy ở nước khác) hoặc NCC mới không có
 * nước → giữ. Viết hoa.
 */
export function countryForFactoryOwner(current: unknown, previousOwnerCountry: unknown, ownerCountry: unknown): string {
  const upper = (value: unknown) => String(value ?? "").trim().toUpperCase();
  const now = upper(current);
  const next = upper(ownerCountry);
  return next && (!now || now === upper(previousOwnerCountry)) ? next : now;
}

/** Nhà cung cấp thật (không phải trader) có đúng một nhà máy → tự điền nhà máy đó. */
export function singleSupplierFactory(factories: FactoryRecord[], supplier: Pick<SupplierRecord, "id_ncc" | "loai_ncc"> | null): FactoryRecord | null {
  if (!supplier?.id_ncc || isTraderSupplier(supplier)) return null;
  const own = factories.filter((factory) => factory.id_ncc === supplier.id_ncc);
  return own.length === 1 ? own[0] : null;
}

/**
 * Nhà máy của một dòng item code trên form: chọn nhà máy có sẵn (id_nha_may) hoặc gõ tay nhà máy mới (nha_may_moi — BE tạo khi lưu
 * dòng, gắn với nhà cung cấp người dùng chọn hoặc để độc lập; trùng (tên, mã) thì dùng lại nhà máy đã có).
 */
export interface FactoryChoice {
  id_nha_may: string | null;
  nha_may_moi: { ten_nha_may: string; ma_nha_may: string; quoc_gia: string; id_ncc: string } | null;
}

export const EMPTY_FACTORY_CHOICE: FactoryChoice = { id_nha_may: null, nha_may_moi: null };

export function factoryChoiceFromItem(item: { id_nha_may?: string | null } | null | undefined): FactoryChoice {
  return { id_nha_may: item?.id_nha_may || null, nha_may_moi: null };
}

export function isFactoryChoiceEmpty(choice: FactoryChoice): boolean {
  return !choice.id_nha_may && !choice.nha_may_moi?.ten_nha_may.trim();
}

export function sameFactoryChoice(a: FactoryChoice, b: FactoryChoice): boolean {
  const newKey = (choice: FactoryChoice) => (choice.nha_may_moi
    ? `${factoryKey(choice.nha_may_moi.ten_nha_may, choice.nha_may_moi.ma_nha_may)}|${choice.nha_may_moi.quoc_gia.trim().toUpperCase()}|${choice.nha_may_moi.id_ncc}`
    : "");
  return (a.id_nha_may || "") === (b.id_nha_may || "") && newKey(a) === newKey(b);
}

/** Phần gửi kèm POST / PATCH chi-tiet-mua-hang-item-code (BE: id_nha_may hoặc nha_may_moi). */
export function factoryChoicePayload(choice: FactoryChoice): { id_nha_may: string | null; nha_may_moi?: { ten_nha_may: string; ma_nha_may: string | null; quoc_gia: string | null; id_ncc: string | null } } {
  if (choice.id_nha_may) return { id_nha_may: choice.id_nha_may };
  const created = choice.nha_may_moi;
  if (created?.ten_nha_may.trim()) {
    return {
      id_nha_may: null,
      nha_may_moi: {
        ten_nha_may: created.ten_nha_may.trim(),
        ma_nha_may: created.ma_nha_may.trim() || null,
        quoc_gia: created.quoc_gia.trim() || null,
        id_ncc: created.id_ncc || null,
      },
    };
  }
  return { id_nha_may: null };
}

/** Nhãn để hiển thị / ghi nhật ký. */
export function describeFactoryChoice(choice: FactoryChoice, factories: FactoryRecord[]): { label: string; isNew: boolean } {
  if (choice.id_nha_may) {
    const factory = factories.find((item) => item.id_nha_may === choice.id_nha_may);
    return { label: factory ? factoryLabel(factory) : choice.id_nha_may, isNew: false };
  }
  const created = choice.nha_may_moi;
  if (created?.ten_nha_may.trim()) {
    return { label: factoryLabel({ ten_nha_may: created.ten_nha_may.trim().toUpperCase(), ma_nha_may: created.ma_nha_may.trim().toUpperCase(), quoc_gia: created.quoc_gia.trim().toUpperCase() }), isNew: true };
  }
  return { label: "", isNew: false };
}

/** Một dòng nhà máy trong form nhà cung cấp (id_nha_may null = nhà máy mới, tạo khi lưu nhà cung cấp). */
export interface SupplierFactoryDraft {
  key: string;
  id_nha_may: string | null;
  ten_nha_may: string;
  ma_nha_may: string;
  quoc_gia: string;
}

export function draftsForSupplier(factories: FactoryRecord[], supplierId: string | null | undefined): SupplierFactoryDraft[] {
  if (!supplierId) return [];
  return factories
    .filter((factory) => factory.id_ncc === supplierId)
    .sort(byLabel)
    .map((factory) => ({
      key: factory.id_nha_may,
      id_nha_may: factory.id_nha_may,
      ten_nha_may: factory.ten_nha_may,
      ma_nha_may: String(factory.ma_nha_may || ""),
      quoc_gia: String(factory.quoc_gia || ""),
    }));
}

/** Hai dòng trong form trùng cặp (tên, mã) → nhãn dòng trùng đầu tiên, không trùng → null. */
export function duplicateDraft(drafts: SupplierFactoryDraft[]): string | null {
  const seen = new Set<string>();
  for (const draft of drafts) {
    const key = factoryKey(draft.ten_nha_may, draft.ma_nha_may);
    if (seen.has(key)) return factoryLabel({ ten_nha_may: draft.ten_nha_may.toUpperCase(), ma_nha_may: draft.ma_nha_may.toUpperCase(), quoc_gia: "" });
    seen.add(key);
  }
  return null;
}

export type SupplierFactoryChange =
  | { kind: "create"; data: { ten_nha_may: string; ma_nha_may: string | null; quoc_gia: string | null; id_ncc: string } }
  | { kind: "update"; id: string; label: string; patch: Partial<Pick<FactoryRecord, "ten_nha_may" | "ma_nha_may" | "quoc_gia" | "id_ncc">> };

const sameText = (a: unknown, b: unknown) => String(a ?? "").trim().toUpperCase() === String(b ?? "").trim().toUpperCase();

/**
 * Lưu form nhà cung cấp: các lệnh ghi nhà máy chạy sau khi đã có id nhà cung cấp.
 * - Dòng mới → tạo nhà máy thuộc nhà cung cấp.
 * - Dòng có sẵn: đổi tên / mã / quốc gia → sửa; nhà máy độc lập hoặc của NCC khác được đưa vào form → chuyển về NCC này.
 * - Nhà máy đang thuộc NCC này mà bị bỏ khỏi form → thành nhà máy độc lập (không xoá: dòng item code có thể đang dùng).
 */
export function planSupplierFactoryChanges(drafts: SupplierFactoryDraft[], factories: FactoryRecord[], supplierId: string): SupplierFactoryChange[] {
  const changes: SupplierFactoryChange[] = [];
  const keptIds = new Set(drafts.map((draft) => draft.id_nha_may).filter(Boolean));
  for (const factory of factories) {
    if (factory.id_ncc === supplierId && !keptIds.has(factory.id_nha_may)) {
      changes.push({ kind: "update", id: factory.id_nha_may, label: factoryLabel(factory), patch: { id_ncc: null } });
    }
  }
  for (const draft of drafts) {
    const name = draft.ten_nha_may.trim().toUpperCase();
    const code = draft.ma_nha_may.trim().toUpperCase();
    const country = draft.quoc_gia.trim().toUpperCase();
    if (!draft.id_nha_may) {
      changes.push({ kind: "create", data: { ten_nha_may: name, ma_nha_may: code || null, quoc_gia: country || null, id_ncc: supplierId } });
      continue;
    }
    const original = factories.find((factory) => factory.id_nha_may === draft.id_nha_may);
    if (!original) continue;
    const patch: Partial<Pick<FactoryRecord, "ten_nha_may" | "ma_nha_may" | "quoc_gia" | "id_ncc">> = {};
    if (!sameText(original.ten_nha_may, name)) patch.ten_nha_may = name;
    if (!sameText(original.ma_nha_may, code)) patch.ma_nha_may = code || null;
    if (!sameText(original.quoc_gia, country)) patch.quoc_gia = country || null;
    if (original.id_ncc !== supplierId) patch.id_ncc = supplierId;
    if (Object.keys(patch).length) changes.push({ kind: "update", id: original.id_nha_may, label: factoryLabel(original), patch });
  }
  return changes;
}

/** BE trả kèm dòng item code khi gửi nha_may_moi (trường nha_may_moi_ket_qua, không phải cột). */
export interface FactorySaveResult {
  id_nha_may: string;
  ten_nha_may: string;
  ma_nha_may: string | null;
  id_ncc: string | null;
  created: boolean;
}

/**
 * Câu báo sau khi lưu nhà máy gõ tay: đã thêm vào nhà cung cấp nào (người dùng thấy sai — vd nhà cung cấp là trader — thì vào Danh
 * mục › Nhà cung cấp để chuyển sang nhà cung cấp khác hoặc bỏ ra thành nhà máy độc lập), chưa gắn nhà cung cấp, hay đã có sẵn.
 */
export function factorySaveNotice(result: FactorySaveResult, supplierName: (id: string) => string): { key: string; params: Record<string, string> } {
  const factory = factoryLabel({ ten_nha_may: result.ten_nha_may, ma_nha_may: result.ma_nha_may, quoc_gia: "" });
  if (!result.created) return { key: "factoryReusedNotice", params: { factory } };
  if (result.id_ncc) return { key: "factoryAddedToSupplierNotice", params: { factory, supplier: supplierName(result.id_ncc) } };
  return { key: "factoryAddedIndependentNotice", params: { factory } };
}
