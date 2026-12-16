// Hàm thuần cho danh mục sản phẩm (danh sách quy cách) và mã + quy cách trên dòng hàng. Không gọi API, test bằng node --test.
import type { ProductRecord } from "@/types/product";

const clean = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();

/** Phần tử quy cách hợp lệ: chữ hoặc số (giống BE). */
const specItem = (item: unknown) => (typeof item === "string" || typeof item === "number" ? clean(item) : "");

/** Khoá so trùng của quy cách = phần viết trong VTF code: "90vl / 4D" và "90vl/4D", "Nhiều mỡ" và "nhieu mo" là một (giống BE specKey). */
export function specKey(value: unknown): string {
  return slugValue(String(value ?? ""));
}

/** Bỏ trống / trùng theo specKey, giữ thứ tự; quy cách không có chữ / số (VTF code rỗng) bị bỏ. */
function uniqueSpecs(raw: unknown[]): string[] {
  const result: string[] = [];
  for (const item of raw) {
    const text = specItem(item);
    if (text && specKey(text) && !result.some((existing) => specKey(existing) === specKey(text))) result.push(text);
  }
  return result;
}

/**
 * Danh sách quy cách của mã (giống BE normalizeSpecList): mảng chữ, bỏ trống / trùng theo VTF code, giữ thứ tự. Nhận mảng, hoặc chuỗi cách
 * nhau dấu phẩy / xuống dòng.
 */
export function specList(value: unknown): string[] {
  return uniqueSpecs(Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,\n]/) : []);
}

/** Quy cách của một dòng hàng / ghi nhớ dạng danh sách: nhận danh sách, một chữ hoặc null (giống BE specValues). */
export function specValues(value: unknown): string[] {
  return uniqueSpecs(Array.isArray(value) ? value : value === null || value === undefined ? [] : [value]);
}

/** Quy cách đã chọn xếp theo thứ tự trong danh mục của mã, giá trị mới ở cuối (giống BE normalizeSpecs) — để VTF code xem trước khớp BE. */
export function orderSpecs(available: unknown, selected: unknown): string[] {
  const list = specList(available);
  const chosen = specValues(selected);
  const keys = chosen.map(specKey);
  const known = list.filter((value) => keys.includes(specKey(value)));
  const knownKeys = known.map(specKey);
  return [...known, ...chosen.filter((value) => !knownKeys.includes(specKey(value)))];
}

/**
 * Hai tên tiếng Việt của mã, mỗi tên một việc (người dùng chốt 16/12/2026):
 * - Tên kiểm dịch (name_vn_goc): tên MẶC ĐỊNH của mã cho khai báo kiểm dịch, tem phụ, ảnh kiểm dịch, nhập kho và phần XNK. Mỗi đơn lưu tên riêng ở dòng
 *   item code (ten_thu_y — lineVetName).
 * - Tên bán hàng (name_vn): tên chung, cố định — bán hàng, tồn kho, yêu cầu xuất, kiểm kê, mua trong nước hiển thị và xử lý bằng tên này.
 */
export type ProductNameKind = "quarantine" | "sales";

/**
 * Tên thú y của một dòng item code (người dùng chốt 16/12/2026): tên lưu ở dòng lúc nhận (ten_thu_y), chưa lưu thì tên kiểm dịch mặc định của mã. Cùng một mã,
 * mỗi đơn có thể khai báo bằng tên khác nhau — phần XNK luôn đọc qua hàm này, không đọc thẳng danh mục. Trống = chưa có tên.
 */
export function lineVetName(line: { ten_thu_y?: string | null } | null | undefined, product: Pick<ProductRecord, "name_vn_goc"> | null | undefined): string {
  return clean(line?.ten_thu_y) || clean(product?.name_vn_goc);
}

/** Tên dòng dùng ra ngoài hệ thống (thư mục ảnh kiểm dịch, giống tem phụ ở BE): tên thú y của dòng, trống thì tên bán hàng (dữ liệu cũ). */
export function lineExternalName(line: { ten_thu_y?: string | null } | null | undefined, product: Pick<ProductRecord, "name_vn" | "name_vn_goc"> | null | undefined): string {
  return lineVetName(line, product) || clean(product?.name_vn);
}

/** Tên kiểm dịch (name_vn_goc) — không lấy tên bán hàng thay; trống = chưa nhập. */
export function quarantineName(product: Pick<ProductRecord, "name_vn_goc"> | null | undefined): string {
  return clean(product?.name_vn_goc);
}

/** Tên bán hàng (name_vn) — tên chung hiển thị trong hệ thống. */
export function salesName(product: Pick<ProductRecord, "name_vn"> | null | undefined): string {
  return clean(product?.name_vn);
}

/** Tên của mã theo chỗ dùng: XNK = tên kiểm dịch, còn lại = tên bán hàng. */
export function productNameOf(product: Pick<ProductRecord, "name_vn" | "name_vn_goc"> | null | undefined, kind: ProductNameKind): string {
  return kind === "quarantine" ? quarantineName(product) : salesName(product);
}

/**
 * Mã đã có Tên kiểm dịch (name_vn_goc — tên in tem phụ). Chưa có thì không chọn / tự điền được cho dòng hàng (người dùng chốt 07/12/2026; BE chặn
 * PRODUCT_NAME_MISSING) — ô chọn mã có nút nhập tên kiểm dịch ngay tại chỗ (người dùng chốt 16/12/2026).
 */
export function hasProductName(product: Pick<ProductRecord, "name_vn_goc"> | null | undefined): boolean {
  return Boolean(clean(product?.name_vn_goc));
}

const SPECIES_EN: Record<string, string> = { PK: "Pork", CK: "Chicken", BF: "Beef", BU: "Buffalo" };

/**
 * Câu tiếng Anh ghép từ danh mục — trạng thái · loài · nhóm · tên tiếng Anh, vd "Frozen · Rib · Pork riblets sternum on" (người dùng chốt 08/12/2026:
 * hiện cạnh ô Tên sản phẩm để người phụ trách hình dung khi đặt tên tiếng Việt; không ghép quy cách). Phần đã có trong tên tiếng Anh thì bỏ
 * (không lặp "Pork"); thiếu phần nào bỏ phần đó. Chỉ để xem, không lưu.
 */
export function englishLabel(product: { state?: string | null; species?: string | null; group_en?: string | null; name_en?: string | null }): string {
  const name = clean(product.name_en);
  const state = clean(product.state).match(/\(([^)]+)\)/)?.[1] || "";
  // So theo nguyên từ ("Rib" không trùng "riblets"): phần nào mọi từ đều đã có trong tên tiếng Anh thì bỏ.
  const nameWords = new Set(name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const inName = (part: string) => {
    const words = part.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return words.length > 0 && words.every((word) => nameWords.has(word));
  };
  const parts = [state, SPECIES_EN[clean(product.species).toUpperCase()] || "", clean(product.group_en)].filter((part) => part && !inName(part));
  return [...parts, name].filter(Boolean).join(" · ");
}

/** "Khoanh giò trước – 1kg+, Nhiều mỡ": tên tiếng Việt (theo chỗ dùng — mặc định tên bán hàng) + các quy cách. */
export function variantLabel(product: Pick<ProductRecord, "name_vn" | "name_vn_goc"> | null | undefined, specs: unknown, kind: ProductNameKind = "sales"): string {
  const name = productNameOf(product, kind);
  const values = specValues(specs);
  return values.length ? `${name || "—"} – ${values.join(", ")}` : name;
}

/** Quy cách trong VTF code: bỏ dấu, viết hoa, chỉ giữ chữ / số / + / -, khoảng cách → "-" (giống BE slugValue). */
export function slugValue(value: string): string {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toUpperCase()
    .replace(/[^A-Z0-9+-]+/g, " ").trim().replace(/ +/g, "-");
}

/** VTF code hiển thị / mã tồn: mã SP / các quy cách viết hoa nối "_", vd PK-1106-F/90VL-4D, PK-1220-F/1KG+_NHIEU-MO; không có → mã SP. */
export function buildVtfCode(itemcode: string, specs: unknown): string {
  const values = specValues(specs);
  return values.length ? `${itemcode}/${values.map(slugValue).join("_")}` : itemcode;
}

/** Dòng hàng thuộc mã có quy cách mà chưa chọn quy cách nào. */
export function missingSpec(available: unknown, specs: unknown): boolean {
  return specList(available).length > 0 && specValues(specs).length === 0;
}

/** Item code như BE dùng làm khoá ghi nhớ: bỏ mọi khoảng trắng, viết hoa. */
export function normalizeItemCodeKey(value: unknown): string {
  return value === null || value === undefined ? "" : String(value).replace(/\s+/g, "").toUpperCase();
}

const fold = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().trim();

/**
 * Tìm mã đang dùng (Active) theo mã / tên tiếng Việt / tên tiếng Anh / nhóm, không phân biệt dấu và hoa thường; mọi từ của câu tìm phải
 * có. Trống = toàn bộ (theo mã). Tối đa `limit` kết quả.
 */
export function searchProducts(products: ProductRecord[], query: string, limit = 50): ProductRecord[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return products
    .filter((product) => product.status !== "Inactive")
    .filter((product) => {
      if (!words.length) return true;
      const text = fold([product.vtf_itemcode, product.name_vn_goc, product.name_vn, product.name_en, product.group_vn, product.group_en].join(" "));
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => a.vtf_itemcode.localeCompare(b.vtf_itemcode))
    .slice(0, limit);
}
