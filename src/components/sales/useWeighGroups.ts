"use client";

import { useState } from "react";
import type { SalesLine } from "@/services/salesApi";

/**
 * Kg cân dùng chung cho bảng hàng node 0 (giỏ hàng) và node 2 (hàng xuất) — người dùng chốt 15/12/2026: hai node nhập liệu như nhau.
 * MỘT ô kg cho mỗi loại hàng ở một kho (mã cân — người dùng chốt 09/12/2026), ô nằm ở dòng đầu của nhóm, BE chia theo thùng (saveSalesWeights / splitWeight).
 * Rời ô / Enter là TỰ LƯU (người dùng chốt 11/12/2026). Chỉ dòng ĐÃ LƯU (có id_dong) mới cân được — dòng mới thêm ở giỏ hàng lưu đơn trước.
 * Ô đang gõ giữ theo chữ ký kg đã lưu: tải lại đơn (kg đổi) → ô về số đã lưu.
 */
export type WeighLine = SalesLine & { id_dong: number };

export const weighGroupKey = (line: Pick<SalesLine, "id_kho" | "vtf_itemcode" | "ten_hang">) => `${line.id_kho || ""}|${line.vtf_itemcode || line.ten_hang}`;
/** Kg gõ tay: dấu phẩy thập phân → chấm; phải > 0. */
export const kgValue = (raw: string) => { const value = Number(raw.trim().replace(",", ".")); return raw.trim() !== "" && value > 0 ? value : null; };

/**
 * Kg ước tính của một dòng khi CHƯA cân (gợi ý "≈ x kg" + thành tiền tạm): số thùng bằng số đã lưu và BE đã tính kg cho dòng → kg đó; khác → tỉ lệ kg ÷ thùng của
 * lô (tồn khả dụng). Không tính được → null.
 */
export function estimateKgFor(count: number, saved: { cartons?: number | null; kg?: number | null }, avail: { cartons?: number | null; kg?: number | null }): number | null {
  if (!(count > 0)) return null;
  if (count === Number(saved.cartons) && Number(saved.kg) > 0) return Number(saved.kg);
  const cartons = Number(avail.cartons) || 0;
  return cartons > 0 ? ((Number(avail.kg) || 0) * count) / cartons : null;
}

export function useWeighGroups({ lines, cartonsOf, busy, onSaveWeights }: {
  /** Dòng đã lưu, theo thứ tự hiện trên bảng. */
  lines: WeighLine[];
  /** Số thùng đang dùng để chia kg (ô đang nhập hoặc số đã lưu). */
  cartonsOf: (line: WeighLine) => number;
  busy: boolean;
  onSaveWeights?: (groups: Array<{ ids: number[]; so_kg_can: number | null }>) => void;
}) {
  const groups = new Map<string, WeighLine[]>();
  for (const line of lines) groups.set(weighGroupKey(line), [...(groups.get(weighGroupKey(line)) || []), line]);
  const savedKg = (key: string) => {
    const members = groups.get(key) || [];
    if (!members.length || members.some((line) => line.so_kg_can === null || line.so_kg_can === undefined)) return "";
    return String(Math.round(members.reduce((sum, line) => sum + Number(line.so_kg_can), 0) * 1000) / 1000);
  };
  const signature = lines.map((line) => `${line.id_dong}:${line.so_kg_can ?? ""}`).join(",");
  const [typed, setTyped] = useState<{ sig: string; values: Record<string, string> } | null>(null);
  const values = typed?.sig === signature ? typed.values : {};
  const value = (key: string) => values[key] ?? savedKg(key);
  const change = (key: string, text: string) => setTyped({ sig: signature, values: { ...values, [key]: text } });

  /** Rời ô kg / Enter: đổi và hợp lệ thì lưu ngay nhóm đó (trống = bỏ kg cân); sai thì chỉ báo lỗi, không lưu. */
  const commit = (key: string) => {
    const raw = value(key).trim();
    if (busy || !onSaveWeights || raw === savedKg(key)) return;
    if (raw !== "" && kgValue(raw) === null) return;
    onSaveWeights([{ ids: (groups.get(key) || []).map((line) => line.id_dong), so_kg_can: raw === "" ? null : kgValue(raw) }]);
  };

  /** Kg cân của dòng = kg nhóm chia theo thùng (như BE splitWeight); nhóm một dòng = cả kg; chưa cân → null. */
  const lineKg = (line: WeighLine): number | null => {
    const key = weighGroupKey(line);
    const total = kgValue(value(key));
    if (total === null) return null;
    const members = groups.get(key) || [];
    if (members.length === 1) return total;
    const sum = members.reduce((acc, item) => acc + cartonsOf(item), 0);
    return sum > 0 ? (total * cartonsOf(line)) / sum : null;
  };
  const isFirst = (line: WeighLine) => (groups.get(weighGroupKey(line)) || [])[0]?.id_dong === line.id_dong;
  const invalid = [...groups.keys()].some((key) => value(key).trim() !== savedKg(key) && value(key).trim() !== "" && kgValue(value(key)) === null);
  return { value, change, commit, lineKg, isFirst, invalid, canSave: Boolean(onSaveWeights) };
}
