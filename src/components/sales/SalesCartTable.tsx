"use client";

import { useEffect, useMemo, useState } from "react";
import { lifeText } from "@/components/sales/LotDateInfo";
import { useLanguage } from "@/context/LanguageContext";
import type { SalesLine, SalesStockRow } from "@/services/salesApi";
import { formatNumber } from "@/utils/domesticPurchase";
import { groupStockTypes, lineFromStock, lotKey, stockTypeKey, suggestLot, type SalesLineDraft } from "@/utils/salesOrder";
import { todayIso } from "@/utils/stockInsights";

/**
 * Node 0 · Hàng bán trong kho DẠNG BẢNG (người dùng duyệt bản vẽ CartTable 11/12/2026): STT · Loại sản phẩm · Hợp đồng / lô (kho · HĐ · cont · date) · Tồn lô ·
 * Đơn giá · ×. Chèn dòng như Word: rê chuột vào dòng → ⊕ ở mép trái chèn dòng trống ngay dưới; "+ Thêm dòng" ở cuối bảng. Dòng trống chọn Loại → tự gợi ý lô HSD
 * gần nhất (suggestLot), đổi lô được; dòng liền sau cùng loại ghi "↳ cùng loại". Dòng trống chỉ là chỗ nhập của màn (chưa vào bản nháp) tới khi chọn loại.
 * Khung hẹp (< @3xl của thẻ cha): mỗi dòng một thẻ, nút "Chèn dòng bên dưới" hiện sẵn.
 * Người dùng chốt 15/12/2026: node 0 CHỈ hiện hàng đã chọn (và chọn thêm hàng) + khách hàng — STT · Loại sản phẩm · Kho - Hợp đồng - Cont · Tồn khả dụng; không còn
 * đơn giá (tổng thùng · đơn giá · tổng số kg nhập ở node 2). Ô Loại / lô không viền (viền khi rê / mở), lô ghi "Kho - HĐ - Cont" (date chỉ trong danh sách chọn lô);
 * × xoá dòng là vòng nhỏ ở mép phải khi rê chuột, như ⊕ bên trái. Giỏ đã khoá: HĐ / cont của lô lấy từ dòng đã lưu (savedLines).
 */

/** Dòng trống: `after` = khoá dòng nằm trên; null = cuối bảng. */
type Blank = { id: number; after: string | null };
type Row = { kind: "line"; line: SalesLineDraft } | { kind: "blank"; blank: Blank };

const GRID = "@3xl:grid-cols-[2.75rem_11rem_minmax(0,1fr)_7rem]";
const REMOVE_WRAP = "order-2 flex items-center justify-end @3xl:absolute @3xl:-right-3 @3xl:top-1/2 @3xl:z-20 @3xl:-translate-y-1/2";
const REMOVE_BUTTON = "flex h-8 w-8 items-center justify-center rounded-lg text-lg text-gray-400 hover:bg-error-50 hover:text-error-600 dark:hover:bg-error-500/10 @3xl:h-6 @3xl:w-6 @3xl:rounded-full @3xl:border @3xl:border-error-300 @3xl:bg-white @3xl:text-[15px] @3xl:leading-none @3xl:text-error-500 @3xl:opacity-0 @3xl:group-hover:opacity-100 @3xl:group-focus-within:opacity-100 @3xl:focus:opacity-100 @3xl:[@media(hover:none)]:opacity-100 dark:@3xl:bg-gray-900";
const CELL = "@3xl:border-r @3xl:border-gray-200 @3xl:dark:border-gray-800";
const FIELD = "flex min-h-[38px] w-full min-w-0 items-center justify-between gap-2 rounded-lg border bg-white px-2.5 text-left text-sm text-gray-800 outline-none hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400 dark:bg-gray-900 dark:text-white dark:disabled:bg-white/[0.03]";
const POPOVER = "absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-theme-lg dark:border-gray-700 dark:bg-gray-900";

const lineType = (line: SalesLineDraft) => stockTypeKey(line.loai || line.ten_hang);
const earliestExpiry = (row: SalesStockRow) => (row.han_dung?.dong || []).map((item) => item?.han_su_dung || "").filter(Boolean).sort()[0] || null;

function Chevron() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-gray-400"><path d="m6 9 6 6 6-6" /></svg>;
}

export default function SalesCartTable({ lines, onChange, stock, frozen, savedLines = [] }: {
  lines: SalesLineDraft[];
  onChange: (lines: SalesLineDraft[]) => void;
  /** Tồn khả dụng mọi lô (null = đang tải). */
  stock: SalesStockRow[] | null;
  frozen: boolean;
  /** Dòng đã lưu của đơn — giỏ đã khoá (không tải tồn) vẫn ghi đủ Kho - HĐ - Cont của lô. */
  savedLines?: SalesLine[];
}) {
  const { t } = useLanguage();
  const today = todayIso();
  const [blanks, setBlanks] = useState<Blank[]>([]);
  const [nextId, setNextId] = useState(1);
  // Ô đang mở danh sách: "type:<id dòng>" / "lot:<id dòng>".
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    const onMouse = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("[data-cart-pop]")) setOpen(null);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(null); };
    document.addEventListener("mousedown", onMouse);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onMouse);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const groups = useMemo(() => groupStockTypes(stock || []), [stock]);
  const groupByKey = useMemo(() => new Map(groups.map((group) => [group.key, group])), [groups]);
  const stockByKey = useMemo(() => new Map((stock || []).map((row) => [lotKey(row), row])), [stock]);
  const used = new Set(lines.map((line) => line.key));
  const usedExcept = (key: string) => new Set([...used].filter((item) => item !== key));

  // Thứ tự hiện: từng dòng của bản nháp, dòng trống nằm ngay dưới dòng `after`; dòng trống không còn dòng neo → cuối bảng.
  const rows: Row[] = [];
  for (const line of lines) {
    rows.push({ kind: "line", line });
    for (const blank of blanks) if (blank.after === line.key) rows.push({ kind: "blank", blank });
  }
  for (const blank of blanks) if (!blank.after || !used.has(blank.after)) rows.push({ kind: "blank", blank });

  const toggle = (key: string) => { setQuery(""); setOpen(open === key ? null : key); };
  const insertBlank = (after: string | null) => {
    setBlanks([...blanks, { id: nextId, after }]);
    setNextId(nextId + 1);
    setQuery("");
    setOpen(`type:b${nextId}`);
  };
  /** Thay một dòng bằng lô khác (đổi lô / đổi loại): giữ đơn giá + số thùng; dòng trống neo vào dòng cũ chuyển theo. */
  const replaceLine = (line: SalesLineDraft, row: SalesStockRow) => {
    const next = { ...lineFromStock(row), don_gia: line.don_gia, so_thung: line.so_thung };
    setBlanks(blanks.map((blank) => (blank.after === line.key ? { ...blank, after: next.key } : blank)));
    setOpen(null);
    onChange(lines.map((item) => (item.key === line.key ? next : item)));
  };
  const pickTypeForLine = (line: SalesLineDraft, typeKey: string) => {
    if (typeKey === lineType(line)) { setOpen(null); return; }
    const row = suggestLot(groupByKey.get(typeKey)?.rows || [], usedExcept(line.key));
    if (row) replaceLine(line, row);
  };
  /** Dòng trống chọn loại → thành dòng thật ngay dưới dòng neo, lô gợi ý HSD gần nhất; đơn giá theo dòng trên nếu cùng loại. */
  const pickTypeForBlank = (blank: Blank, typeKey: string) => {
    const row = suggestLot(groupByKey.get(typeKey)?.rows || [], used);
    if (!row) return;
    const anchorIndex = blank.after ? lines.findIndex((line) => line.key === blank.after) : -1;
    const anchor = anchorIndex >= 0 ? lines[anchorIndex] : null;
    const next = [...lines];
    next.splice(anchorIndex >= 0 ? anchorIndex + 1 : lines.length, 0, { ...lineFromStock(row), don_gia: anchor && lineType(anchor) === typeKey ? anchor.don_gia : "" });
    setBlanks(blanks.filter((item) => item.id !== blank.id));
    setOpen(null);
    onChange(next);
  };
  const removeLine = (line: SalesLineDraft) => {
    const index = lines.findIndex((item) => item.key === line.key);
    const above = index > 0 ? lines[index - 1].key : null;
    setBlanks(blanks.map((blank) => (blank.after === line.key ? { ...blank, after: above } : blank)));
    onChange(lines.filter((item) => item.key !== line.key));
  };
  const savedByKey = new Map(savedLines.filter((line) => line.id_kho && line.id_lo).map((line) => [lotKey({ id_kho: line.id_kho || "", id_lo: line.id_lo || "" }), line]));

  const lotText = (row: SalesStockRow) => [row.ten_kho || row.id_kho, row.ma_hop_dong_nhap, row.ma_container].filter(Boolean).join(" - ");
  const lotLife = (row: SalesStockRow) => lifeText(earliestExpiry(row), today, t) || t("whLotNoDate");

  const typeMenu = (exceptKey: string | null, currentType: string | null, onPick: (typeKey: string) => void) => {
    const usedHere = exceptKey ? usedExcept(exceptKey) : used;
    const q = stockTypeKey(query);
    const options = groups.filter((group) => !q || group.key.includes(q));
    return (
      <div className={`${POPOVER} @3xl:right-auto @3xl:w-72`} role="listbox" aria-label={t("slColProductType")}>
        <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("slTypeSearch")} aria-label={t("slTypeSearch")}
          className="mb-1 h-9 w-full rounded-lg border border-gray-200 px-2.5 text-sm outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white" />
        {!stock && <p className="px-2.5 py-2 text-sm text-gray-500">{t("dpLoading")}</p>}
        {stock && !options.length && <p className="px-2.5 py-2 text-sm text-gray-500">{t("slCartTypeNone")}</p>}
        {options.map((group) => {
          const free = Boolean(suggestLot(group.rows, usedHere));
          const active = group.key === currentType;
          return (
            <button key={group.key} type="button" role="option" aria-selected={active} disabled={!free && !active} onClick={() => onPick(group.key)}
              className={`flex w-full items-baseline justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm disabled:cursor-not-allowed disabled:text-gray-400 ${active ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "text-gray-800 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/[0.04]"}`}>
              <span className="min-w-0 break-words">{group.name || "—"}</span>
              <span className="shrink-0 text-xs text-gray-500">{free || active ? `${formatNumber(group.cartons)} ${t("slCartonsShort")}` : t("slCartTypeNoLot")}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="mt-3">
      <div className="rounded-[10px] border border-gray-300 dark:border-gray-700">
        <div className={`hidden rounded-t-[10px] border-b border-gray-300 bg-gray-100 text-xs font-semibold text-gray-600 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300 @3xl:grid ${GRID}`}>
          <span className={`${CELL} px-2 py-2.5 text-center`}>{t("slCartNo")}</span>
          <span className={`${CELL} px-3 py-2.5`}>{t("slColProductType")}</span>
          <span className={`${CELL} px-3 py-2.5`}>{t("slIssueColLot")}</span>
          <span className="px-3 py-2.5 text-right">{t("slIssueColAvail")}</span>
        </div>

        {rows.map((item, rowIndex) => {
          const no = rowIndex + 1;
          const prev = rows[rowIndex - 1];
          const rowClass = `group relative grid grid-cols-2 gap-2 p-3 hover:bg-gray-50/60 dark:hover:bg-white/[0.02] @3xl:gap-0 @3xl:p-0 ${GRID} ${rowIndex ? "border-t border-gray-200 dark:border-gray-800" : ""}`;
          const noCell = (
            <span className={`${CELL} order-1 flex items-center text-xs font-semibold text-gray-500 @3xl:order-none @3xl:justify-center @3xl:text-[13px] @3xl:font-normal`}>
              <span className="@3xl:hidden">{t("slCartRowNo", { number: no })}</span><span className="hidden @3xl:inline">{no}</span>
            </span>
          );

          if (item.kind === "blank") {
            const { blank } = item;
            const typeKey = `type:b${blank.id}`;
            return (
              <div key={`b${blank.id}`} className={rowClass}>
                {noCell}
                <div data-cart-pop className={`${CELL} relative order-3 col-span-2 @3xl:order-none @3xl:col-span-1 @3xl:px-2 @3xl:py-1.5`}>
                  <button type="button" onClick={() => toggle(typeKey)} aria-expanded={open === typeKey}
                    className={`${FIELD} ${open === typeKey ? "border-brand-400" : "border-gray-300 dark:border-gray-700"}`}>
                    <span className="truncate text-gray-400">{t("slCartPickType")}</span><Chevron />
                  </button>
                  {open === typeKey && typeMenu(null, null, (key) => pickTypeForBlank(blank, key))}
                </div>
                <div className={`${CELL} order-4 col-span-2 @3xl:order-none @3xl:col-span-1 @3xl:px-2 @3xl:py-1.5`}>
                  <button type="button" disabled className={`${FIELD} border-gray-200 dark:border-gray-800`}><span className="truncate">{t("slCartPickTypeFirst")}</span><Chevron /></button>
                </div>
                <span className="order-5 flex items-center text-sm text-gray-400 @3xl:order-none @3xl:justify-end @3xl:px-3">—</span>
                <span className={REMOVE_WRAP}>
                  <button type="button" onClick={() => setBlanks(blanks.filter((other) => other.id !== blank.id))} aria-label={t("dpRemoveLine", { number: no })} title={t("dpRemoveLine", { number: no })}
                    className={REMOVE_BUTTON}>×</button>
                </span>
              </div>
            );
          }

          const { line } = item;
          const type = lineType(line);
          const sameType = prev?.kind === "line" && lineType(prev.line) === type;
          const row = stockByKey.get(line.key);
          const typeKey = `type:${line.key}`;
          const lotKeyOpen = `lot:${line.key}`;
          const lotOptions = (groupByKey.get(type)?.rows || []).filter((option) => lotKey(option) === line.key || !used.has(lotKey(option)));
          const savedLine = savedByKey.get(line.key);
          const fallbackText = savedLine
            ? [savedLine.ten_kho || savedLine.id_kho, savedLine.ma_hop_dong_lo, savedLine.ma_container_lo].filter(Boolean).join(" - ")
            : [line.ten_kho, line.nguon].filter(Boolean).join(" - ");
          return (
            <div key={line.key} className={rowClass}>
              {noCell}

              <div data-cart-pop className={`${CELL} relative order-3 col-span-2 @3xl:order-none @3xl:col-span-1 @3xl:px-2 @3xl:py-1.5`}>
                {sameType ? (
                  <span className="flex min-h-[38px] items-center px-2.5 text-[13px] text-gray-400">{t("slCartSameType")}</span>
                ) : frozen || !stock ? (
                  <span className="flex min-h-[38px] items-center break-words px-2.5 text-sm font-semibold text-gray-900 dark:text-white">{line.loai || line.ten_hang || "—"}</span>
                ) : (
                  <>
                    <button type="button" onClick={() => toggle(typeKey)} aria-expanded={open === typeKey}
                      className={`${FIELD} font-semibold ${open === typeKey ? "border-brand-400" : "border-transparent hover:border-gray-300 dark:hover:border-gray-600"}`}>
                      <span className="truncate">{line.loai || line.ten_hang || "—"}</span><Chevron />
                    </button>
                    {open === typeKey && typeMenu(line.key, type, (key) => pickTypeForLine(line, key))}
                  </>
                )}
              </div>

              <div data-cart-pop className={`${CELL} relative order-4 col-span-2 @3xl:order-none @3xl:col-span-1 @3xl:px-2 @3xl:py-1.5`}>
                {frozen || !stock ? (
                  <span className="flex min-h-[38px] items-center break-words px-2.5 text-sm text-gray-700 dark:text-gray-300" title={line.sku || undefined}>
                    <span className="min-w-0 break-words @3xl:truncate">{frozen && <span aria-hidden="true">🔒 </span>}{row ? lotText(row) : fallbackText}</span>
                  </span>
                ) : (
                  <>
                    <button type="button" onClick={() => toggle(lotKeyOpen)} aria-expanded={open === lotKeyOpen} title={line.sku || undefined}
                      className={`${FIELD} ${open === lotKeyOpen ? "border-brand-400" : "border-transparent hover:border-gray-300 dark:hover:border-gray-600"}`}>
                      <span className="truncate">{row ? lotText(row) : fallbackText}</span><Chevron />
                    </button>
                    {open === lotKeyOpen && (
                      <div className={POPOVER} role="listbox" aria-label={t("slCartLot")}>
                        {lotOptions.map((option) => {
                          const active = lotKey(option) === line.key;
                          return (
                            <button key={lotKey(option)} type="button" role="option" aria-selected={active} onClick={() => (active ? setOpen(null) : replaceLine(line, option))} title={option.sku || undefined}
                              className={`block w-full rounded-lg px-2.5 py-2 text-left text-sm ${active ? "bg-brand-50 dark:bg-brand-500/15" : "hover:bg-gray-50 dark:hover:bg-white/[0.04]"} text-gray-800 dark:text-gray-200`}>
                              {lotText(option)} · {formatNumber(option.so_thung_kha_dung)} {t("slCartonsShort")} · <b className="font-bold">{lotLife(option)}</b>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>

              <span className="order-5 flex items-center whitespace-nowrap text-sm tabular-nums text-gray-700 dark:text-gray-300 @3xl:order-none @3xl:justify-end @3xl:px-3">
                <span className="mr-1 text-xs font-normal text-gray-400 @3xl:hidden">{t("slIssueColAvail")}:</span>{formatNumber(line.avail_thung)} {t("slCartonsShort")}
              </span>


              {!frozen && (
                <span className={REMOVE_WRAP}>
                  <button type="button" onClick={() => removeLine(line)} aria-label={t("dpRemoveLine", { number: no })} title={t("dpRemoveLine", { number: no })}
                    className={REMOVE_BUTTON}>×</button>
                </span>
              )}

              {!frozen && (
                <>
                  {/* Khung rộng: ⊕ ở mép trái, hiện khi rê chuột / focus (màn cảm ứng hiện sẵn). Khung hẹp: nút chữ cuối thẻ. */}
                  <button type="button" onClick={() => insertBlank(line.key)} aria-label={t("slCartInsertBelow", { number: no })} title={t("slCartInsertShort")}
                    className="absolute -bottom-3 -left-3 z-20 hidden h-6 w-6 items-center justify-center rounded-full border border-brand-500 bg-white text-[15px] font-bold leading-none text-brand-500 opacity-0 transition-opacity hover:bg-brand-500 hover:text-white focus:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 dark:bg-gray-900 @3xl:inline-flex">+</button>
                  <button type="button" onClick={() => insertBlank(line.key)} aria-label={t("slCartInsertBelow", { number: no })}
                    className="order-7 col-span-2 justify-self-start text-[13px] font-semibold text-brand-600 hover:underline dark:text-brand-300 @3xl:hidden">＋ {t("slCartInsertShort")}</button>
                </>
              )}
            </div>
          );
        })}

        {!frozen && (
          <button type="button" onClick={() => insertBlank(null)}
            className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-b-[10px] bg-white text-sm font-semibold text-brand-600 hover:bg-brand-50 dark:bg-transparent dark:text-brand-300 dark:hover:bg-brand-500/10 ${rows.length ? "border-t border-dashed border-gray-300 dark:border-gray-700" : "rounded-t-[10px] @3xl:rounded-t-none"}`}>
            <span aria-hidden="true" className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-full border border-brand-500 text-[15px] leading-none">+</span>
            {t("slCartAddRow")}
          </button>
        )}
        {frozen && !rows.length && <p className="p-4 text-center text-sm text-gray-400">{t("slNoLines")}</p>}
      </div>
    </div>
  );
}
