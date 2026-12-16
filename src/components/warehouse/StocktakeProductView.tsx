"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { StocktakeKindBadge, StocktakeStatusBadge } from "@/components/warehouse/StocktakeDrawer";
import { getStocktakeByProduct, type StocktakeByProduct } from "@/services/warehouseApi";
import { formatViNumber } from "@/utils/warehouseFormat";
import { lineParts, markSpread } from "@/utils/stocktakeLine";

// Kiểm kê theo sản phẩm (người dùng chốt 10/12/2026): tab Kiểm kê có hai cách xem — theo kho (danh sách phiếu, mỗi kho một phiếu, như cũ) và theo sản phẩm.
// Theo sản phẩm: chọn NGÀY kiểm kê (các kho tạo lệnh cùng đợt) → mỗi mặt hàng một dòng, cộng mọi kho của đợt; bấm dòng đổ ra từng lô — "HĐ · cont · kho (mã phiếu)"
// trên một dòng (người dùng chốt 10/12/2026: không tách dòng kho riêng).
// Chỉ xem (ghi chú / chốt vẫn làm trong phiếu của từng kho — bấm mã phiếu để mở). Một API cho cả đợt (BE GET /kiem-ke/theo-san-pham).

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-[15px] text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const num = (value: number) => formatViNumber(Number(value || 0), 0);
const dayText = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
/** Giờ mốc kiểm kê (giờ VN) — các phiếu của một đợt cùng ngày nên chỉ cần giờ. */
const clock = (value: string | null | undefined) => (value ? new Date(value).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }) : "");
const fold = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

type Line = StocktakeByProduct["dong"][number] & { fetched: boolean; diff: number };

interface Props {
  /** Bấm mã phiếu: chuyển về cách xem theo kho và mở phiếu đó. */
  onOpenStocktake: (code: string) => void;
}

export default function StocktakeProductView({ onOpenStocktake }: Props) {
  const { t } = useLanguage();
  const [day, setDay] = useState("");
  const [data, setData] = useState<StocktakeByProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(true);
  const [headsOpen, setHeadsOpen] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const seq = useRef(0);

  // day trống = ngày kiểm kê mới nhất (BE chọn); ô chọn hiện ngày BE trả về.
  const load = useCallback(async (target: string) => {
    const current = ++seq.current;
    setLoading(true);
    setError("");
    try {
      const result = await getStocktakeByProduct(target || undefined);
      if (current !== seq.current) return;
      setData(result);
      setOpen(new Set());
    } catch (loadError) {
      if (current === seq.current) setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      if (current === seq.current) setLoading(false);
    }
  }, []);
  useEffect(() => { void load(day); }, [day, load]);

  const heads = useMemo(() => new Map((data?.phieu || []).map((head) => [head.so_kiem_ke, head])), [data]);
  // Mốc các kho trong đợt lệch nhau > 1 giờ → cảnh báo (tổng của mặt hàng cộng số ở các thời điểm khác nhau).
  const spread = markSpread((data?.phieu || []).map((head) => head.moc_kiem_ke));
  /** Mỗi mặt hàng: tổng kế toán / thực tế / lệch (thùng) của mọi kho trong đợt; phiếu chưa lấy số không tính thực tế / lệch. */
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; name: string; code: string; lines: Line[] }>();
    for (const row of data?.dong || []) {
      const fetched = Boolean(heads.get(row.so_kiem_ke)?.ngay_lay_so);
      const line: Line = { ...row, fetched, diff: fetched ? row.so_thung_thuc_te - row.so_thung_ke_toan : 0 };
      const key = row.vtf_itemcode || `?${row.ten_hang || row.id_dong}`;
      const group = map.get(key) || { key, name: row.ten_hang || row.vtf_itemcode || "", code: row.vtf_itemcode || "", lines: [] };
      if (!group.name && row.ten_hang) group.name = row.ten_hang;
      group.lines.push(line);
      map.set(key, group);
    }
    return [...map.values()].map((group) => ({
      ...group,
      book: group.lines.reduce((sum, line) => sum + line.so_thung_ke_toan, 0),
      actual: group.lines.reduce((sum, line) => sum + (line.fetched ? line.so_thung_thuc_te : 0), 0),
      diff: group.lines.reduce((sum, line) => sum + line.diff, 0),
      diffLots: group.lines.filter((line) => line.fetched && (line.diff !== 0 || !line.id_lo)).length,
      pending: group.lines.some((line) => !line.fetched),
      warehouses: [...new Set(group.lines.map((line) => line.so_kiem_ke))],
    })).sort((a, b) => a.code.localeCompare(b.code, "vi") || a.name.localeCompare(b.name, "vi"));
  }, [data, heads]);
  type Group = (typeof groups)[number];

  const key = fold(keyword.trim());
  const matched = groups.filter((group) => !key || [group.name, group.code, ...group.lines.flatMap((line) => [line.ma_hop_dong, line.so_cont])].some((value) => fold(value).includes(key)));
  const shown = onlyDiff ? matched.filter((group) => group.diffLots > 0) : matched;
  const short = groups.reduce((sum, group) => sum + group.lines.reduce((s, line) => s + (line.id_lo && line.diff < 0 ? -line.diff : 0), 0), 0);
  const extra = groups.reduce((sum, group) => sum + group.lines.reduce((s, line) => s + (line.diff > 0 ? line.diff : 0), 0), 0);
  const toggle = (groupKey: string) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(groupKey)) next.delete(groupKey); else next.add(groupKey);
    return next;
  });

  const diffText = (diff: number, fetched = true) => (
    <span className={`font-semibold tabular-nums ${!fetched ? "text-gray-400" : diff < 0 ? "text-error-600 dark:text-error-400" : diff > 0 ? "text-warning-700 dark:text-warning-400" : "text-success-700 dark:text-success-400"}`}>
      {!fetched ? "—" : diff === 0 ? t("stMatch") : diff > 0 ? `+${num(diff)}` : num(diff)}
    </span>
  );
  const groupDiff = (group: Group) => (
    <span className="inline-flex flex-col items-end">
      {diffText(group.diff, group.lines.some((line) => line.fetched))}
      {group.diffLots > 0 && <span className="text-[12px] font-normal text-gray-500">{t("stGroupDiffLots", { count: group.diffLots })}</span>}
    </span>
  );
  const codeButton = (code: string) => (
    <button type="button" onClick={(event) => { event.stopPropagation(); onOpenStocktake(code); }} className="break-all font-semibold text-brand-600 hover:underline dark:text-brand-300">{code}</button>
  );
  // Mô tả dòng dùng chung với phiếu từng kho (utils/stocktakeLine): quy cách · HĐ · cont (mã hàng đã ở dòng cha).
  const sourceText = (line: Line) => lineParts(line, t("whSlipContract"), { withCode: false }).join(" · ") || t("stNoContractCont");
  /** Một lô khi mở mặt hàng: HĐ · cont · tên kho (mã phiếu bấm mở) — kho ghi ngay sau cont, không tách dòng kho riêng. */
  const lotLabel = (line: Line) => (
    <span className="break-all" title={line.sku || undefined}>
      {sourceText(line)} · <span className="font-medium text-gray-800 dark:text-gray-100">{heads.get(line.so_kiem_ke)?.ten_kho || line.so_kiem_ke}</span> ({codeButton(line.so_kiem_ke)} · {clock(heads.get(line.so_kiem_ke)?.moc_kiem_ke)})
      {!line.id_lo && <span className="text-warning-700 dark:text-warning-400"> · {t("stNoLotYet")}</span>}
    </span>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <select value={day || data?.ngay || ""} onChange={(event) => setDay(event.target.value)} aria-label={t("stDay")} title={t("stDay")} disabled={!data?.cac_ngay.length} className={`${INPUT} sm:w-60`}>
          {!data?.cac_ngay.length && <option value="">{t("stDay")}</option>}
          {(data?.cac_ngay || []).map((item) => <option key={item.ngay} value={item.ngay}>{t("stDayOption", { date: dayText(item.ngay), done: item.so_da_chot ?? 0, count: item.so_phieu })}</option>)}
        </select>
        <input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder={t("stProductSearch")} aria-label={t("stProductSearch")} className={`${INPUT} sm:flex-1`} />
        <label className="inline-flex min-h-10 items-center gap-2 text-[15px] text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={onlyDiff} onChange={(event) => setOnlyDiff(event.target.checked)} className="h-4 w-4" />
          {t("stShowDiffOnly")}
        </label>
      </div>

      {error && <p className="rounded-lg bg-error-50 px-3 py-2 text-[15px] text-error-700 dark:bg-error-500/10 dark:text-error-300">{error}</p>}
      {!data ? (
        loading ? <p className="py-10 text-center text-[15px] text-gray-400">{t("whSlipLoading")}</p> : null
      ) : !data.phieu.length ? (
        <p className="rounded-2xl border border-dashed border-gray-200 py-10 text-center text-[15px] text-gray-400 dark:border-gray-700">{t("stEmpty")}</p>
      ) : (
        <div aria-busy={loading} className={`space-y-3 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {/* Ô số tổng (người dùng chốt 10/12/2026: gọn — không liệt kê thẳng các kho): ô đầu = số kho của đợt, bấm mới mở danh sách phiếu từng kho
              (đã chốt / đang kiểm / chưa lấy số; bấm mã mở phiếu). */}
          <dl className="grid grid-cols-2 gap-2 sm:flex sm:gap-6">
            <div className="min-w-0">
              <dt className="truncate text-[12px] text-gray-500">{t("stProductWarehouses")}</dt>
              <dd>
                <button type="button" onClick={() => setHeadsOpen((value) => !value)} aria-expanded={headsOpen}
                  className="inline-flex items-baseline gap-1 text-lg font-semibold tabular-nums text-brand-600 hover:underline dark:text-brand-300">
                  {num(data.phieu.length)}
                  <span aria-hidden="true" className={`text-[11px] transition-transform ${headsOpen ? "rotate-90" : ""}`}>▶</span>
                </button>
              </dd>
            </div>
            {[
              { label: t("stProductCount"), value: num(groups.length) },
              { label: t("stProductDiffCount"), value: num(groups.filter((group) => group.diffLots > 0).length), tone: "text-warning-700 dark:text-warning-400" },
              { label: t("stStatShort"), value: num(short), tone: short ? "text-error-600 dark:text-error-400" : undefined },
              { label: t("stStatExtra"), value: num(extra), tone: extra ? "text-warning-700 dark:text-warning-400" : undefined },
            ].map((item) => (
              <div key={item.label} className="min-w-0">
                <dt className="truncate text-[12px] text-gray-500">{item.label}</dt>
                <dd className={`text-lg font-semibold tabular-nums ${item.tone || "text-gray-900 dark:text-white"}`}>{item.value}</dd>
              </div>
            ))}
          </dl>
          {spread && (
            <p className="text-[13px] text-warning-700 dark:text-warning-400">{t("stMarkSpread", { from: clock(spread.from), to: clock(spread.to) })}</p>
          )}
          {headsOpen && (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white text-[13px] dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-900">
              {data.phieu.map((head) => (
                <li key={head.so_kiem_ke} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
                  <span className="min-w-0 font-medium text-gray-800 dark:text-gray-100">{head.ten_kho || head.id_kho}</span>
                  {codeButton(head.so_kiem_ke)}
                  <span className="tabular-nums text-gray-500">{t("stMarkAt", { time: clock(head.moc_kiem_ke) })}</span>
                  <StocktakeKindBadge first={head.dau_ky} />
                  <StocktakeStatusBadge status={head.trang_thai} />
                  {!head.ngay_lay_so && <span className="font-medium text-warning-700 dark:text-warning-400">{t("stNotFetched")}</span>}
                </li>
              ))}
            </ul>
          )}

          {!shown.length ? (
            <p className="rounded-2xl border border-dashed border-gray-200 py-8 text-center text-[15px] text-gray-400 dark:border-gray-700">{t(onlyDiff && !key ? "stProductNoDiff" : "stProductNoMatch")}</p>
          ) : (
            <>
              {/* Điện thoại: thẻ mặt hàng, bấm đổ ra kho → lô */}
              <div className="space-y-2 md:hidden">
                {shown.map((group) => {
                  const isOpen = open.has(group.key);
                  return (
                    <div key={group.key} className={`overflow-hidden rounded-xl border bg-white dark:bg-gray-900 ${isOpen ? "border-brand-300 dark:border-brand-500/40" : "border-gray-200 dark:border-gray-800"}`}>
                      <button type="button" onClick={() => toggle(group.key)} aria-expanded={isOpen} className="block w-full p-3 text-left">
                        <span className="flex items-start gap-2">
                          <span aria-hidden="true" className={`mt-1 text-[11px] text-gray-400 transition-transform ${isOpen ? "rotate-90" : ""}`}>▶</span>
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-semibold text-gray-900 dark:text-white">{group.name || t("stNoCode")}</span>
                            <span className="block break-all text-[13px] text-gray-500">{[group.code, t("stGroupMeta", { warehouses: group.warehouses.length, lots: group.lines.length })].filter(Boolean).join(" · ")}</span>
                          </span>
                        </span>
                        <span className="mt-2 grid grid-cols-3 items-start gap-2 text-[13px]">
                          <span><span className="block text-gray-500">{t("stColBook")}</span><span className="font-semibold tabular-nums">{num(group.book)}</span></span>
                          <span><span className="block text-gray-500">{t("stColActual")}</span><span className="font-semibold tabular-nums">{num(group.actual)}{group.pending ? "*" : ""}</span></span>
                          <span><span className="block text-gray-500">{t("stColDiff")}</span>{groupDiff(group)}</span>
                        </span>
                      </button>
                      {isOpen && (
                        <ul className="space-y-2 border-t border-gray-100 bg-gray-50/60 p-2 dark:border-gray-800 dark:bg-white/[0.02]">
                          {group.lines.map((line) => (
                            <li key={line.id_dong} className="rounded-lg border border-gray-200 bg-white p-2.5 text-[13px] dark:border-gray-700 dark:bg-gray-900">
                              <p className="text-gray-700 dark:text-gray-300">{lotLabel(line)}</p>
                              <p className="mt-0.5 tabular-nums text-gray-500">{t("stColBook")} {num(line.so_thung_ke_toan)} · {t("stColActual")} {line.fetched ? num(line.so_thung_thuc_te) : "—"} · {diffText(line.diff, line.fetched)}</p>
                              {line.ghi_chu && <p className="break-words text-gray-500">{line.ghi_chu}</p>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Từ tablet: bảng — dòng mặt hàng; mở ra: dòng kho (tổng của kho) + các lô (HĐ · cont) */}
              <div className="hidden overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 md:block">
                <table className="w-full min-w-[760px] text-[15px]">
                  <thead className="bg-gray-50 text-[13px] text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">{t("stColProduct")}</th>
                      <th className="w-28 px-3 py-2.5 text-right font-medium">{t("stColBook")}</th>
                      <th className="w-28 px-3 py-2.5 text-right font-medium">{t("stColActual")}</th>
                      <th className="w-32 px-3 py-2.5 text-right font-medium">{t("stColDiff")}</th>
                      <th className="w-56 px-3 py-2.5 text-left font-medium">{t("stColNote")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {shown.map((group) => {
                      const isOpen = open.has(group.key);
                      return (
                        <Fragment key={group.key}>
                          <tr onClick={() => toggle(group.key)} aria-expanded={isOpen} className={`cursor-pointer ${isOpen ? "bg-brand-50/60 dark:bg-brand-500/10" : "hover:bg-brand-50/40 dark:hover:bg-white/[0.03]"}`}>
                            <td className="px-4 py-2.5 align-top">
                              <span className="flex items-start gap-2">
                                <span aria-hidden="true" className={`mt-1.5 text-[11px] text-gray-400 transition-transform ${isOpen ? "rotate-90" : ""}`}>▶</span>
                                <span className="min-w-0">
                                  <span className="block break-words font-semibold text-gray-900 dark:text-white">{group.name || t("stNoCode")}</span>
                                  <span className="block break-all text-[13px] text-gray-500">{[group.code, t("stGroupMeta", { warehouses: group.warehouses.length, lots: group.lines.length })].filter(Boolean).join(" · ")}</span>
                                </span>
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right align-top font-semibold tabular-nums">{num(group.book)}</td>
                            <td className="px-3 py-2.5 text-right align-top font-semibold tabular-nums" title={group.pending ? t("stProductPartial") : undefined}>{num(group.actual)}{group.pending ? "*" : ""}</td>
                            <td className="px-3 py-2.5 text-right align-top">{groupDiff(group)}</td>
                            <td className="px-3 py-2.5 align-top text-[13px] text-gray-400">{isOpen ? "" : t("stGroupOpenHint")}</td>
                          </tr>
                          {isOpen && group.lines.map((line) => (
                            <tr key={line.id_dong} className="bg-gray-50/60 dark:bg-white/[0.02]">
                              <td className="py-1.5 pl-9 pr-3 text-[13px] text-gray-700 dark:text-gray-300">{lotLabel(line)}</td>
                              <td className="px-3 py-1.5 text-right text-[13px] tabular-nums">{num(line.so_thung_ke_toan)}</td>
                              <td className="px-3 py-1.5 text-right text-[13px] tabular-nums">{line.fetched ? num(line.so_thung_thuc_te) : "—"}</td>
                              <td className="px-3 py-1.5 text-right text-[13px]">{diffText(line.diff, line.fetched)}</td>
                              <td className="break-words px-3 py-1.5 text-[13px] text-gray-600 dark:text-gray-400">{line.ghi_chu || ""}</td>
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
