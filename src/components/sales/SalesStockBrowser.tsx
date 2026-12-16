"use client";

import { useMemo, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import type { SalesStockRow } from "@/services/salesApi";
import LotDateInfo, { lifeText } from "@/components/sales/LotDateInfo";
import { formatLotMonth } from "@/utils/lotExpiry";
import { groupStockTypes, lotKey, stockTypeKey } from "@/utils/salesOrder";
import { todayIso } from "@/utils/stockInsights";
import { formatViNumber } from "@/utils/warehouseFormat";

type T = (key: string, params?: Record<string, string | number>) => string;

const INPUT = "h-11 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const CHECKBOX = "h-4 w-4 cursor-pointer accent-brand-500";
const num = (value: number, digits = 0) => formatViNumber(Number(value || 0), digits);

/** HSD gần nhất kho báo của một lô (ngày / tháng, dạng so được bằng chuỗi); không có → null. */
const earliestExpiry = (row: SalesStockRow) => (row.han_dung?.dong || []).map((item) => item?.han_su_dung || "").filter(Boolean).sort()[0] || null;

/**
 * Bán hàng › Hàng trong kho — bản vẽ S1 gọn (người dùng duyệt 14/12/2026; trước đó bản chốt 11/12/2026): chữ chính 14px, chữ phụ 12px xám, không ô số tổng chữ to /
 * chip nhóm / thanh %. Trái (1/3): ô tìm + một dòng "n loại · n thùng · n kho" + danh sách LOẠI sản phẩm (tên · nhóm · "✓ n lô đã chọn" · số thùng; không ô tick). Phải (2/3):
 * tên loại + tổng thùng · kg, dòng phụ nhóm · từng kho · date gần nhất, rồi BẢNG lô: tick · Sản phẩm · Kho · HĐ (dưới là cont) · Date · Khả dụng (thùng) = "khả dụng / PKL − mẫu"
 * + chữ "i" khi có hàng chờ xuất; SKU xem bằng rê chuột vào dòng. Tick lô ở nhiều loại được (giữ khi đổi loại); nút "Tạo đơn hàng bán" ở thanh đáy của trang (sales/page.tsx).
 * `selected` / `onChange` = khoá lô (lotKey = "kho|lô"). Màn hẹp: chi tiết xuống dưới danh sách (cuộn tới khi chọn); bảng thành thẻ dưới md.
 */
export default function SalesStockBrowser({ rows, selected, onChange, canSelect }: {
  rows: SalesStockRow[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  /** Có quyền tạo đơn bán (salesOrders:edit) — không thì ẩn ô tick. */
  canSelect: boolean;
}) {
  const { t } = useLanguage();
  const today = todayIso();
  const [keyword, setKeyword] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [infoKey, setInfoKey] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement>(null);

  const types = useMemo(() => groupStockTypes(rows).filter((type) => type.cartons > 0).map((type) => ({
    ...type,
    group: type.rows.find((row) => row.nhom_san_pham)?.nhom_san_pham || "",
    kg: type.rows.reduce((sum, row) => sum + Math.max(0, Number(row.so_kg_kha_dung) || 0), 0),
  })), [rows]);
  const key = stockTypeKey(keyword);
  // Một ô nhập tên sản phẩm (người dùng chốt 11/12/2026: bỏ nút lọc nhóm) — khớp cả mã / HĐ / cont.
  const shown = types.filter((type) => (!key || type.key.includes(key)
    || type.rows.some((row) => [row.vtf_itemcode, row.ma_hop_dong_nhap, row.ma_container].some((value) => stockTypeKey(String(value || "")).includes(key)))));
  const current = shown.find((type) => type.key === openKey) || shown[0] || null;
  const totalCartons = types.reduce((sum, type) => sum + type.cartons, 0);
  const warehouseCount = new Set(rows.filter((row) => row.so_thung_kha_dung > 0).map((row) => row.id_kho)).size;
  const pickedIn = (typeRows: SalesStockRow[]) => typeRows.filter((row) => selected.has(lotKey(row))).length;

  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(selected);
    for (const item of keys) {
      if (on) next.add(item); else next.delete(item);
    }
    onChange(next);
  };
  const open = (typeKey: string) => {
    setOpenKey(typeKey);
    setInfoKey(null);
    // Màn hẹp: chi tiết nằm dưới danh sách — cuộn tới.
    if (typeof window !== "undefined" && window.innerWidth < 1024) window.requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  // Chi tiết sản phẩm đang xem (tính thẳng — vài chục lô, không cần nhớ).
  const detail = (() => {
    if (!current) return null;
    const byWarehouse = new Map<string, { name: string; cartons: number }>();
    for (const row of current.rows) {
      const item = byWarehouse.get(row.id_kho) || { name: row.ten_kho || row.id_kho, cartons: 0 };
      item.cartons += Math.max(0, row.so_thung_kha_dung);
      byWarehouse.set(row.id_kho, item);
    }
    // Date gần nhất của sản phẩm (HSD sớm nhất trong các lô còn hàng + NSX đi cùng).
    const nearestLine = current.rows.filter((row) => row.so_thung_kha_dung > 0).flatMap((row) => row.han_dung?.dong || [])
      .filter((item) => item?.han_su_dung).sort((a, b) => String(a.han_su_dung).localeCompare(String(b.han_su_dung)))[0] || null;
    const lots = [...current.rows].filter((row) => row.so_thung_kha_dung > 0).sort((a, b) => {
      const ea = earliestExpiry(a);
      const eb = earliestExpiry(b);
      if (ea !== eb) return ea === null ? 1 : eb === null ? -1 : ea.localeCompare(eb);
      return b.so_thung_kha_dung - a.so_thung_kha_dung;
    });
    return {
      warehouses: [...byWarehouse.values()].sort((a, b) => b.cartons - a.cartons),
      nearestMfg: nearestLine?.ngay_san_xuat ? t("slLotMfg", { date: formatLotMonth(nearestLine.ngay_san_xuat) }) : "",
      nearestLife: nearestLine ? lifeText(nearestLine.han_su_dung || null, today, t) : "",
      lots,
    };
  })();

  if (!types.length) {
    return <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-gray-400 dark:border-gray-700 dark:bg-white/[0.02]">{t("slStockEmpty")}</p>;
  }

  const lotKeys = detail ? detail.lots.map(lotKey) : [];
  const allPicked = lotKeys.length > 0 && lotKeys.every((item) => selected.has(item));
  const pendingButton = (row: SalesStockRow) => {
    const rowKey = lotKey(row);
    if (!(row.so_thung_cho_xuat && row.so_thung_cho_xuat > 0)) return null;
    const opened = infoKey === rowKey;
    return (
      <span className="relative inline-flex">
        <button type="button" onClick={(event) => { event.stopPropagation(); setInfoKey(opened ? null : rowKey); }} aria-expanded={opened}
          aria-label={t("sbPendingAria")} title={t("sbPendingInfo", { count: num(row.so_thung_cho_xuat) })}
          className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-gray-300 font-serif text-[11px] font-bold italic text-gray-500 hover:border-brand-400 hover:text-brand-600 dark:border-gray-600 dark:text-gray-400">i</button>
        {opened && (
          <span role="dialog" onClick={(event) => event.stopPropagation()}
            className="absolute right-0 top-7 z-20 block w-64 max-w-[80vw] rounded-xl border border-gray-200 bg-white p-3 text-left text-xs font-normal text-gray-700 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
            <span className="block font-semibold text-gray-900 dark:text-white">{t("sbPendingInfo", { count: num(row.so_thung_cho_xuat) })}</span>
            {(row.phieu_cho_xuat || []).map((slip) => (
              <span key={slip.so_phieu} className="mt-1 block break-all">
                <b className="font-semibold">{slip.so_phieu}</b>{slip.ten_khach_hang ? ` · ${slip.ten_khach_hang}` : ""} · {num(slip.so_thung)} {t("slCartonsShort")}
              </span>
            ))}
          </span>
        )}
      </span>
    );
  };

  const nearestText = detail && (detail.nearestMfg || detail.nearestLife)
    ? `${detail.nearestMfg}${detail.nearestMfg && detail.nearestLife ? " · " : ""}${detail.nearestLife}`
    : t("whLotNoDate");
  const contractCell = (row: SalesStockRow) => (
    <>{row.ma_hop_dong_nhap || "—"}{row.ma_container && <span className="block text-xs text-gray-500 dark:text-gray-400">{row.ma_container}</span>}</>
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start">
      {/* Danh sách loại sản phẩm (1/3): ô tìm + một dòng số tổng nhỏ (thay 3 ô số tổng — bản vẽ S1 gọn, người dùng duyệt 14/12/2026). */}
      <section className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.02]">
        <div className="border-b border-gray-100 px-4 py-3 dark:border-gray-800">
          <input value={keyword} onChange={(event) => setKeyword(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
            placeholder={t("sbSearch")} aria-label={t("sbSearch")} className={INPUT} />
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t("sbSummary", { types: num(types.length), cartons: num(totalCartons), warehouses: num(warehouseCount) })}</p>
        </div>
        {!shown.length ? (
          <p className="p-6 text-center text-sm text-gray-400">{t("slStockNoMatch")}</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {shown.map((type) => {
              const active = current?.key === type.key;
              const picked = pickedIn(type.rows);
              return (
                <li key={type.key}>
                  <button type="button" onClick={() => open(type.key)} aria-pressed={active}
                    className={`flex min-h-[52px] w-full min-w-0 items-center justify-between gap-2 px-4 py-2 text-left text-sm ${active ? "bg-brand-50/70 dark:bg-brand-500/10" : "hover:bg-gray-50 dark:hover:bg-white/[0.03]"}`}>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="break-words font-semibold text-gray-900 dark:text-white">{type.name}</span>
                      {(type.group || picked > 0) && (
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                          {type.group}{type.group && picked > 0 ? " · " : ""}
                          {picked > 0 && <span className="text-brand-600 dark:text-brand-300">✓ {t("sbPickedInType", { count: picked })}</span>}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 whitespace-nowrap">
                      <b className="font-semibold tabular-nums text-gray-900 dark:text-white">{num(type.cartons)}</b> <span className="text-xs text-gray-500">{t("slCartonsShort")}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Chi tiết loại đang xem (2/3): tên + tổng một dòng, dòng phụ nhóm · từng kho · date gần nhất, rồi bảng lô. */}
      {current && detail && (
        <aside ref={detailRef} aria-label={t("sbDetailAria")} className="min-w-0 scroll-mt-24 space-y-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="min-w-0 break-words text-base font-semibold text-gray-900 dark:text-white">{current.name}</h2>
              <p className="text-sm">
                <b className="font-semibold tabular-nums text-gray-900 dark:text-white">{num(current.cartons)} {t("slCartonsShort")}</b>
                <span className="text-xs text-gray-500 dark:text-gray-400"> · {num(current.kg, 2)} kg</span>
              </p>
            </div>
            <p className="mt-1 break-words text-xs text-gray-500 dark:text-gray-400">
              {[current.group, ...detail.warehouses.map((item) => `${item.name} ${num(item.cartons)}`), `${t("sbNearestDate")}: ${nearestText}`].filter(Boolean).join(" · ")}
            </p>
          </div>

          {/* Từ md: bảng (cuộn ngang trong khung khi hẹp). SKU không còn là cột — rê chuột vào dòng để xem. */}
          <div className="hidden overflow-x-auto rounded-lg border border-gray-200 custom-scrollbar dark:border-gray-700 md:block">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                <tr>
                  {canSelect && (
                    <th className="w-10 px-3 py-2.5">
                      <input type="checkbox" className={CHECKBOX} checked={allPicked} onChange={() => toggle(lotKeys, !allPicked)} aria-label={t("sbPickAll")} />
                    </th>
                  )}
                  <th className="px-3 py-2.5">{t("sbColName")}</th>
                  <th className="px-3 py-2.5">{t("sbColWarehouse")}</th>
                  <th className="px-3 py-2.5">{t("sbColContract")}</th>
                  <th className="px-3 py-2.5">{t("sbColDate")}</th>
                  <th className="px-3 py-2.5 text-right">{t("sbColAvailable")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {detail.lots.map((row) => {
                  const rowKey = lotKey(row);
                  const picked = selected.has(rowKey);
                  return (
                    <tr key={rowKey} title={row.sku || row.vtf_itemcode} onClick={canSelect ? () => toggle([rowKey], !picked) : undefined}
                      className={`${canSelect ? "cursor-pointer" : ""} ${picked ? "bg-brand-50/60 dark:bg-brand-500/10" : "hover:bg-gray-50 dark:hover:bg-white/[0.03]"}`}>
                      {canSelect && (
                        <td className="px-3 py-2.5 align-top">
                          <input type="checkbox" className={CHECKBOX} checked={picked} onChange={() => toggle([rowKey], !picked)} onClick={(event) => event.stopPropagation()}
                            aria-label={t("sbPickLot", { sku: row.sku || row.vtf_itemcode })} />
                        </td>
                      )}
                      <td className="px-3 py-2.5 align-top text-gray-900 dark:text-white">{row.ten_san_pham || row.ten_hang}</td>
                      <td className="px-3 py-2.5 align-top text-gray-700 dark:text-gray-300">{row.ten_kho || row.id_kho}</td>
                      <td className="px-3 py-2.5 align-top text-gray-700 dark:text-gray-300">{contractCell(row)}</td>
                      <td className="px-3 py-2.5 align-top"><span className="flex flex-col gap-0.5"><LotDateInfo row={row} today={today} t={t} /></span></td>
                      <td className="px-3 py-2.5 text-right align-top"><AvailableCell row={row} t={t} info={pendingButton(row)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Điện thoại: mỗi lô một thẻ, cùng nội dung. */}
          <ul className="space-y-2 md:hidden">
            {detail.lots.map((row) => {
              const rowKey = lotKey(row);
              const picked = selected.has(rowKey);
              return (
                <li key={rowKey} className={`rounded-lg border px-3 py-2.5 text-sm ${picked ? "border-brand-300 bg-brand-50/60 dark:border-brand-500/40 dark:bg-brand-500/10" : "border-gray-200 dark:border-gray-700"}`}>
                  <div className="flex items-start gap-2">
                    {canSelect && (
                      <input type="checkbox" className={`${CHECKBOX} mt-0.5 shrink-0`} checked={picked} onChange={() => toggle([rowKey], !picked)}
                        aria-label={t("sbPickLot", { sku: row.sku || row.vtf_itemcode })} />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 break-words text-gray-900 dark:text-white">{row.ten_san_pham || row.ten_hang} <span className="text-gray-500">· {row.ten_kho || row.id_kho}</span></p>
                        <AvailableCell row={row} t={t} info={pendingButton(row)} />
                      </div>
                      <p className="break-all text-xs text-gray-500 dark:text-gray-400">{row.ma_hop_dong_nhap || "—"}{row.ma_container ? ` · ${row.ma_container}` : ""}</p>
                      <p className="flex flex-wrap gap-x-3"><LotDateInfo row={row} today={today} t={t} /></p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-gray-500 dark:text-gray-400">{t("sbAvailableNote")}</p>
        </aside>
      )}
    </div>
  );
}

/**
 * Ô "Khả dụng (thùng)" (bản vẽ S1 gọn, người dùng duyệt 14/12/2026): "khả dụng / số thùng trên cont (PKL − mẫu)" + chữ "i" nhỏ khi lô có hàng chờ xuất (bấm xem số thùng,
 * YCX, khách — như UI cũ), dưới là thanh tiến trình mảnh khả dụng so với PKL − mẫu (người dùng yêu cầu giữ thanh). Lô không có PKL thì chỉ số khả dụng, không thanh.
 * Rê chuột xem tồn lô / PKL / mẫu.
 */
function AvailableCell({ row, t, info }: { row: SalesStockRow; t: T; info: React.ReactNode }) {
  const available = Math.max(0, Number(row.so_thung_kha_dung) || 0);
  const pkl = Number(row.so_thung_pkl) || 0;
  const sampleCount = Number(row.so_thung_lay_mau) || 0;
  const full = Math.max(0, pkl - sampleCount);
  const title = pkl > 0
    ? t("sbContTitle", { available: num(available), stock: num(Math.max(0, Number(row.so_thung_ton_lo) || 0)), pkl: num(pkl), sample: sampleCount > 0 ? t("sbPklSample", { count: num(sampleCount) }) : "" })
    : t("sbNoPkl");
  const percent = full > 0 ? Math.min(100, Math.round((available / full) * 100)) : 0;
  return (
    <span className="inline-flex flex-col items-end gap-1" title={title}>
      <span className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
        <b className="font-semibold tabular-nums text-gray-900 dark:text-white">{num(available)}</b>
        {pkl > 0 && <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">/ {num(full)}</span>}
        {info}
      </span>
      {pkl > 0 && (
        <span className="block h-1.5 w-28 overflow-hidden rounded-full bg-gray-100 dark:bg-white/[0.08]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span className="block h-full rounded-full bg-brand-500" style={{ width: `${percent}%` }} />
        </span>
      )}
    </span>
  );
}
