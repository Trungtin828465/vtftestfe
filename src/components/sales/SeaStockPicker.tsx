"use client";

import { useMemo, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import type { SeaStockRow } from "@/services/salesApi";
import { formatDate, formatNumber } from "@/utils/domesticPurchase";

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const CHECKBOX = "h-4 w-4 shrink-0 cursor-pointer accent-brand-500 disabled:cursor-not-allowed";
const fold = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
type T = ReturnType<typeof useLanguage>["t"];

/**
 * Chọn hàng trên biển (BE /ton-kho-tren-bien, phần I — người dùng chốt 05/12/2026): mỗi dòng = một dòng hàng trong container chưa nhập kho, chưa bán; bán cả
 * dòng (thùng / kg NET theo PKL). Tìm theo tên hàng / HĐ / container / B/L; tick để chọn. excluded = dòng đã có trong đơn (khoá). Dòng chưa có NET (thieu_net) khoá kèm
 * chữ đỏ nhắc XNK bổ sung (người dùng chốt 07/12/2026: chưa có khối lượng thì không bán). Thẻ dưới md, bảng từ md.
 * Người dùng chốt 09/12/2026: chỉ hàng đã có số B/L; dòng đang nằm trong đơn bán trên biển khác chưa có UNC (`giu_cho`) vẫn hiện chữ xám "Đang giữ cho đơn … · chờ UNC"
 * và không chọn được (có UNC thì BE không trả nữa, huỷ đơn thì chọn lại được).
 * Thứ tự: bán được → đang giữ → thiếu thông tin, trong mỗi nhóm theo ETA (sellRank).
 * Dòng thiếu thông tin chỉ ghi gọn chữ đỏ "Thiếu NET, cont, B/L" (missingOf).
 * Bản vẽ A1 gọn (người dùng duyệt 14/12/2026, cùng kiểu Hàng trong kho): chữ 14 / 12px, dòng tóm tắt dưới ô tìm, cột tick · Sản phẩm (SKU ở title) · HĐ · Cont ·
 * B/L · Về cảng ("còn x ngày") · Nhà máy / Xuất xứ · Số lượng (NET) — kg là NET của dòng container (BE `net_weight`), nhãn cột ghi rõ NET.
 */
const factoryOrigin = (row: SeaStockRow) => [row.ten_nha_may, row.xuat_xu].filter(Boolean).join(" / ");

/** Số ngày từ hôm nay tới ETA (theo ngày, giờ máy); null khi không đọc được. */
function daysUntil(date: string) {
  const day = new Date(`${date.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(day.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((day.getTime() - today.getTime()) / 86_400_000);
}

function Arrival({ row, t }: { row: SeaStockRow; t: T }) {
  if (row.ata) return <>{t("slSeaArrived", { date: formatDate(row.ata) })}</>;
  if (!row.eta) return <>—</>;
  const days = daysUntil(row.eta);
  return (
    <>
      {t("slSeaEta", { date: formatDate(row.eta) })}
      {days !== null && days >= 0 && <span className="block text-xs text-gray-500 dark:text-gray-400">{t("slSeaDaysLeft", { days })}</span>}
    </>
  );
}

/** Thông tin còn thiếu của dòng, viết gọn "Thiếu NET, B/L" (người dùng chốt 14/12/2026). Chỉ thiếu NET là chặn bán. */
const missingOf = (row: SeaStockRow) => [!row.ma_container && "cont", !row.ma_bl && "B/L", row.thieu_net && "NET"].filter(Boolean).join(", ");

/** 0 = bán được · 1 = đang giữ cho đơn khác · 2 = còn thiếu thông tin. */
const sellRank = (row: SeaStockRow) => (missingOf(row) ? 2 : row.giu_cho ? 1 : 0);

function Notes({ row, t }: { row: SeaStockRow; t: T }) {
  const missing = missingOf(row);
  return (
    <>
      {missing && <span className="block text-xs text-error-600 dark:text-error-400" title={row.thieu_net ? t("slSeaNetMissingLong") : undefined}>{t("slSeaMissing", { items: missing })}</span>}
      {row.giu_cho && <span className="block break-all text-xs text-gray-500 dark:text-gray-400">{t("slSeaHeld", { code: row.giu_cho })}</span>}
    </>
  );
}

export default function SeaStockPicker({ rows, selected, onChange, excluded }: {
  rows: SeaStockRow[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  excluded?: Set<string>;
}) {
  const { t } = useLanguage();
  const [keyword, setKeyword] = useState("");
  const filtered = useMemo(() => {
    const key = fold(keyword);
    return rows
      .filter((row) => !key || [row.ten_hang, row.vtf_itemcode, row.ma_hop_dong_nhap, row.ma_container, row.ma_bl].some((value) => fold(value).includes(key)))
      // Hàng bán được lên trước, rồi hàng đang giữ cho đơn khác, cuối cùng hàng còn thiếu thông tin (người dùng chốt 14/12/2026: ETA sớm mà thiếu NET thì chưa bán
      // được, không được đứng đầu). sort ổn định → trong mỗi nhóm giữ thứ tự ETA của BE.
      .sort((a, b) => sellRank(a) - sellRank(b));
  }, [rows, keyword]);
  const summary = useMemo(() => ({
    lines: filtered.length,
    bls: new Set(filtered.map((row) => row.ma_bl).filter(Boolean)).size,
    cartons: filtered.reduce((sum, row) => sum + (Number(row.so_thung_kha_dung) || 0), 0),
  }), [filtered]);
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    onChange(next);
  };
  const lockedOf = (row: SeaStockRow) => Boolean(excluded?.has(row.id_chi_tiet_container) || row.giu_cho || (row.thieu_net && !selected.has(row.id_chi_tiet_container)));
  const kgText = (row: SeaStockRow) => (row.thieu_net ? "—" : `${formatNumber(row.so_kg_kha_dung)} kg`);

  if (!rows.length) return <p className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400 dark:border-gray-700">{t("slSeaEmpty")}</p>;
  return (
    <div className="space-y-3 text-sm text-gray-800 dark:text-gray-200">
      <div>
        <input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder={t("slSeaSearch")} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} aria-label={t("slSeaSearch")} className={INPUT} />
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t("slSeaSummary", { lines: formatNumber(summary.lines), bls: formatNumber(summary.bls), cartons: formatNumber(summary.cartons) })}</p>
      </div>
      {!filtered.length ? <p className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400 dark:border-gray-700">{t("slSeaNoMatch")}</p> : (
        <>
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800 md:hidden">
            {filtered.map((row) => {
              const id = row.id_chi_tiet_container;
              const locked = lockedOf(row);
              return (
                <li key={id}>
                  <label title={row.vtf_itemcode || undefined} className={`flex min-w-0 gap-3 px-3 py-3 ${selected.has(id) ? "bg-brand-50/60 dark:bg-brand-500/10" : ""} ${locked ? "text-gray-400 dark:text-gray-500" : "cursor-pointer"}`}>
                    <input type="checkbox" checked={selected.has(id)} disabled={locked} onChange={() => toggle(id)} className={`mt-0.5 ${CHECKBOX}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words">{row.ten_hang}</span>
                        <span className="shrink-0 text-right"><span className={locked ? "" : "font-semibold"}>{formatNumber(row.so_thung_kha_dung)}</span> <span className="text-xs text-gray-500">{t("slCartonsShort")}</span></span>
                      </span>
                      <span className="block break-all text-xs text-gray-500 dark:text-gray-400">{row.ma_hop_dong_nhap} · {row.ma_container}{row.ma_bl ? ` · B/L ${row.ma_bl}` : ""}</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400"><Arrival row={row} t={t} />{factoryOrigin(row) ? ` · ${factoryOrigin(row)}` : ""} · NET {kgText(row)}</span>
                      <Notes row={row} t={t} />
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="custom-scrollbar hidden overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 md:block">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-xs font-semibold text-gray-500 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-400">
                <tr>
                  <th className="w-10 px-3 py-2.5" />
                  <th className="px-3 py-2.5">{t("productName")}</th>
                  <th className="px-3 py-2.5">{t("slSeaContractCont")}</th>
                  <th className="px-3 py-2.5">B/L</th>
                  <th className="px-3 py-2.5">{t("slSeaArrival")}</th>
                  <th className="px-3 py-2.5">{t("slSeaFactoryOrigin")}</th>
                  <th className="px-3 py-2.5 text-right">{t("slSeaQtyNet")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filtered.map((row) => {
                  const id = row.id_chi_tiet_container;
                  const locked = lockedOf(row);
                  return (
                    <tr key={id} title={row.vtf_itemcode || undefined} onClick={() => { if (!locked) toggle(id); }} className={`align-top ${selected.has(id) ? "bg-brand-50/60 dark:bg-brand-500/10" : ""} ${locked ? "text-gray-400 dark:text-gray-500" : "cursor-pointer hover:bg-gray-50 dark:hover:bg-white/[0.03]"}`}>
                      <td className="px-3 py-2.5"><input type="checkbox" checked={selected.has(id)} disabled={locked} onChange={() => toggle(id)} onClick={(event) => event.stopPropagation()} aria-label={row.ten_hang} className={CHECKBOX} /></td>
                      <td className="px-3 py-2.5"><span className="break-words">{row.ten_hang}</span><Notes row={row} t={t} /></td>
                      <td className="px-3 py-2.5"><span className="break-all">{row.ma_hop_dong_nhap}</span><span className="block break-all text-xs text-gray-500 dark:text-gray-400">{row.ma_container}</span></td>
                      <td className="break-all px-3 py-2.5 text-[13px]">{row.ma_bl || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5"><Arrival row={row} t={t} /></td>
                      <td className="break-words px-3 py-2.5">{factoryOrigin(row) || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                        <span className={locked ? "" : "font-semibold"}>{formatNumber(row.so_thung_kha_dung)}</span> <span className="text-xs text-gray-500">{t("slCartonsShort")}</span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400">{kgText(row)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
