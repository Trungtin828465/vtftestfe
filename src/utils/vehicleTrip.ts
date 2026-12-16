// Chuyến xe trên YCN / YCX (BE phieu_kho.thong_tin_xe { bien_so, nha_xe, ten_tai_xe, so_dien_thoai, ghi_chu } — người dùng chốt 08/12/2026): không có danh
// mục nhà xe, mỗi phiếu tự ghi chuyến xe của nó; một phiếu một xe, biển số bắt buộc, đổi xe = ghi đè. **Chỉ gợi ý** từ dữ liệu cũ (BE /api/kho/goi-y-xe),
// không tự điền: người dùng bấm chọn một xe gợi ý thì mới điền biển + nhà xe + tài xế + SĐT; gõ tay không điền gì thêm.
// Hàm thuần — test tests/vehicleTrip.test.mjs (không import "@/").

export interface TripValue {
  bien_so: string;
  nha_xe: string;
  ten_tai_xe: string;
  so_dien_thoai: string;
  ghi_chu: string;
}

/** Xe gợi ý (lần gần nhất của một biển số). */
export interface SuggestedVehicle {
  bien_so: string;
  nha_xe: string | null;
  ten_tai_xe: string | null;
  so_dien_thoai: string | null;
}

export const emptyTrip = (): TripValue => ({ bien_so: "", nha_xe: "", ten_tai_xe: "", so_dien_thoai: "", ghi_chu: "" });

/** Khoá so khớp biển số: chữ + số viết hoa ("51c-123.45" → "51C12345"), cùng quy tắc BE utils/plateLookup.plateKey. */
export const plateKey = (value: unknown) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Xe gợi ý cho ô biển số: khớp phần đã gõ (so plateKey; trống = mọi xe), xe của nhà xe đang ghi lên trước; tối đa `limit`. */
export function matchVehicles(vehicles: SuggestedVehicle[], query: string, unit = "", limit = 8): SuggestedVehicle[] {
  const key = plateKey(query);
  const name = unit.trim().toLocaleLowerCase("vi");
  const sameUnit = (vehicle: SuggestedVehicle) => Boolean(name) && String(vehicle.nha_xe || "").trim().toLocaleLowerCase("vi") === name;
  const found = vehicles.filter((vehicle) => !key || plateKey(vehicle.bien_so).includes(key));
  return [...found.filter(sameUnit), ...found.filter((vehicle) => !sameUnit(vehicle))].slice(0, limit);
}

/** Thêm xe gợi ý riêng của nguồn (vd chuyến vận chuyển container của YCN) lên đầu danh sách, bỏ trùng biển. */
export function withFirstVehicle(vehicles: SuggestedVehicle[], first: { [K in keyof SuggestedVehicle]?: string | null } | null | undefined): SuggestedVehicle[] {
  if (!first?.bien_so || !plateKey(first.bien_so)) return vehicles;
  const head: SuggestedVehicle = { bien_so: first.bien_so, nha_xe: first.nha_xe || null, ten_tai_xe: first.ten_tai_xe || null, so_dien_thoai: first.so_dien_thoai || null };
  return [head, ...vehicles.filter((vehicle) => plateKey(vehicle.bien_so) !== plateKey(head.bien_so))];
}

/** Người dùng bấm chọn một xe gợi ý → điền biển + nhà xe + tài xế + SĐT của xe đó (ghi chú xe giữ nguyên). */
export const tripFromVehicle = (current: TripValue, vehicle: SuggestedVehicle): TripValue => ({
  ...current, bien_so: vehicle.bien_so, nha_xe: vehicle.nha_xe || "", ten_tai_xe: vehicle.ten_tai_xe || "", so_dien_thoai: vehicle.so_dien_thoai || "",
});

/** Giá trị khác nhau của một ô trong các xe gợi ý (gợi ý ô tài xế / SĐT), giữ thứ tự gần nhất trước. */
export function distinctValues(vehicles: SuggestedVehicle[], key: "ten_tai_xe" | "so_dien_thoai", limit = 200): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const vehicle of vehicles) {
    const value = String(vehicle[key] || "").trim();
    const id = value.toLocaleLowerCase("vi");
    if (!value || seen.has(id)) continue;
    seen.add(id);
    out.push(value);
    if (out.length >= limit) break;
  }
  return out;
}

/** Chuyến xe từ phiếu đã lưu / gợi ý của nguồn (BE thong_tin_xe). */
export function tripFromSlip(info: Partial<Record<keyof TripValue, string | null>> | null | undefined): TripValue {
  return {
    bien_so: info?.bien_so || "",
    nha_xe: info?.nha_xe || "",
    ten_tai_xe: info?.ten_tai_xe || "",
    so_dien_thoai: info?.so_dien_thoai || "",
    ghi_chu: info?.ghi_chu || "",
  };
}

/** Dữ liệu gửi BE (thong_tin_xe): gọn khoảng trắng, chỉ giữ ô có giá trị; trống hết → null. */
export function tripPayload(trip: TripValue): Partial<TripValue> | null {
  const entries = (Object.keys(trip) as Array<keyof TripValue>)
    .map((key) => [key, trip[key].replace(/\s+/g, " ").trim()] as const)
    .filter(([, value]) => value);
  return entries.length ? Object.fromEntries(entries) : null;
}

/** So hai chuyến xe (bỏ khoảng trắng thừa) — FE biết có đổi xe để gửi thong_tin_xe khi sửa phiếu. */
export const sameTrip = (a: TripValue, b: TripValue) => JSON.stringify(tripPayload(a)) === JSON.stringify(tripPayload(b));
