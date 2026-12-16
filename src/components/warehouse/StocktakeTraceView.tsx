"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import ReceiptSlipDrawer from "@/components/warehouse/ReceiptSlipDrawer";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  listStocktakes, traceStocktakes, type StocktakeSummary, type StocktakeTrace, type StocktakeTraceRow, type StocktakeTraceSlip, type TraceFile,
} from "@/services/warehouseApi";

const SELECT = "h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200";
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const signed = (value: number) => (value > 0 ? `+${value.toLocaleString("vi-VN")}` : value.toLocaleString("vi-VN"));
const num = (value: number) => value.toLocaleString("vi-VN");
/** Mốc cuối được chọn: đã chốt, hoặc đang kiểm đã lấy số (tra trước khi chốt). */
const usableEnd = (item: StocktakeSummary) => item.trang_thai === "da_chot" || (item.trang_thai === "dang_kiem" && Boolean(item.ngay_lay_so));

/** Link file chứng từ (phiếu ký / bằng chứng / biên bản) — mở Drive tab mới. */
function FileLinks({ files }: { files: TraceFile[] }) {
  const { t } = useLanguage();
  if (!files.length) return <span className="text-xs text-gray-400">—</span>;
  return (
    <span className="flex min-w-0 flex-wrap gap-x-2 gap-y-0.5">
      {files.map((file, index) => (
        <a key={file.fileId || `${file.fileName}-${index}`} href={file.fileUrl || undefined} target="_blank" rel="noreferrer" title={file.fileName}
          className="max-w-[12rem] truncate text-xs font-medium text-brand-600 hover:underline dark:text-brand-300">
          {file.loai === "phieu_ky" ? t("stTraceFileSigned") : file.loai === "bang_chung" ? t("stTraceFileEvidence") : file.fileName}
        </a>
      ))}
    </span>
  );
}

/** Một phiếu nhập / xuất trong kỳ: ngày xác nhận, số phiếu (mở được nếu có quyền Kho), số thùng, người yêu cầu / xác nhận, đối tác, chứng từ. */
function SlipLine({ slip, cartons, onOpen }: { slip: StocktakeTraceSlip; cartons?: number; onOpen?: (code: string) => void }) {
  const { t } = useLanguage();
  return (
    <li className="grid grid-cols-1 gap-1 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-900/60 md:grid-cols-[9rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-start md:gap-3">
      <span className="text-xs text-gray-500">{when(slip.ngay_xac_nhan)}</span>
      <span className="min-w-0">
        {onOpen
          ? <button type="button" onClick={() => onOpen(slip.so_phieu)} className="break-all text-left font-semibold text-brand-600 hover:underline dark:text-brand-300">{slip.so_phieu}</button>
          : <span className="break-all font-semibold text-gray-800 dark:text-gray-200">{slip.so_phieu}</span>}
        <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${slip.loai === "xuat" ? "bg-error-50 text-error-700 dark:bg-error-500/10 dark:text-error-400" : "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400"}`}>
          {slip.loai === "xuat" ? t("stTraceOut") : t("stTraceIn")}{cartons !== undefined ? ` ${slip.loai === "xuat" ? "−" : "+"}${num(cartons)}` : ""}
        </span>
        {slip.dieu_chinh_kiem_ke && <span className="ml-2 text-xs text-warning-700 dark:text-warning-400">{t("stTraceAdjustment", { code: slip.dieu_chinh_kiem_ke })}</span>}
        {(slip.doi_tac || slip.so_don_hang || slip.ghi_chu) && <span className="block break-words text-xs text-gray-500">{[slip.doi_tac, slip.so_don_hang, slip.ghi_chu].filter(Boolean).join(" · ")}</span>}
      </span>
      <span className="min-w-0 break-words text-xs text-gray-600 dark:text-gray-300">
        {t("stTraceRequester")}: <b>{slip.nguoi_tao || "—"}</b><br />{t("stTraceConfirmer")}: <b>{slip.nguoi_xac_nhan || "—"}</b>
      </span>
      <FileLinks files={slip.tep_dinh_kem} />
    </li>
  );
}

/**
 * Tab Kho › Truy xuất kiểm kê (người dùng chốt 05/12/2026): chọn kho + hai mốc kiểm kê (mốc đầu đã chốt = gốc; mốc cuối đã chốt hoặc đang kiểm đã lấy số) →
 * từng hàng: đầu kỳ + nhập − xuất = kế toán cuối, so với thực tế mốc cuối (lệch) — BE GET /api/kho/kiem-ke/truy-xuat. Mặc định chỉ hàng có vấn đề (lệch hoặc
 * sổ không khớp), hàng có vấn đề lên đầu. Bấm hàng → các phiếu nhập / xuất của hàng trong kỳ (người yêu cầu, người xác nhận, phiếu ký / bằng chứng; bấm số
 * phiếu mở bảng trượt yêu cầu nếu có quyền Kho). Cuối trang: mọi phiếu trong kỳ. Điện thoại: thẻ; từ md: bảng.
 */
export default function StocktakeTraceView({ warehouses }: { warehouses: Array<{ id_kho: string; ten_kho: string }> }) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const canOpenSlip = can("warehouse");
  const [warehouseId, setWarehouseId] = useState("");
  // Kết quả tải lưu kèm khoá (kho / cặp mốc) — trạng thái đang tải suy ra từ khoá, không đặt state đồng bộ trong effect.
  const [listState, setListState] = useState<{ kho: string; rows: StocktakeSummary[]; error: string } | null>(null);
  const [choice, setChoice] = useState<{ kho: string; from: string; to: string } | null>(null);
  const [traceState, setTraceState] = useState<{ key: string; data: StocktakeTrace | null; error: string } | null>(null);
  const [onlyIssues, setOnlyIssues] = useState(true);
  const [expandedState, setExpandedState] = useState<{ pair: string; row: string } | null>(null);
  const [openSlip, setOpenSlip] = useState<string | null>(null);

  const kho = warehouseId || warehouses[0]?.id_kho || "";
  const messageOf = (loadError: unknown) => (loadError instanceof Error ? loadError.message : String(loadError));

  // Phiếu kiểm kê của kho (cũ → mới theo mốc, bỏ phiếu huỷ).
  useEffect(() => {
    if (!kho) return;
    let alive = true;
    listStocktakes({ id_kho: kho })
      .then((rows) => {
        if (alive) setListState({ kho, rows: rows.filter((row) => row.trang_thai !== "huy").sort((a, b) => a.moc_kiem_ke.localeCompare(b.moc_kiem_ke)), error: "" });
      })
      .catch((loadError) => { if (alive) setListState({ kho, rows: [], error: messageOf(loadError) }); });
    return () => { alive = false; };
  }, [kho]);
  const stocktakes = listState?.kho === kho ? listState.rows : null;

  // Mặc định: mốc cuối = phiếu mới nhất dùng được, mốc đầu = phiếu đã chốt ngay trước đó; người dùng chọn thì theo lựa chọn (cùng kho).
  const defaults = useMemo(() => {
    const end = [...(stocktakes || [])].reverse().find(usableEnd);
    const start = end && [...(stocktakes || [])].reverse().find((row) => row.trang_thai === "da_chot" && row.moc_kiem_ke < end.moc_kiem_ke);
    return { from: start?.so_kiem_ke || "", to: start ? end?.so_kiem_ke || "" : "" };
  }, [stocktakes]);
  const pair = choice && choice.kho === kho ? choice : defaults;
  const pairKey = pair.from && pair.to ? `${pair.from}|${pair.to}` : "";

  useEffect(() => {
    if (!pairKey) return;
    let alive = true;
    const [from, to] = pairKey.split("|");
    traceStocktakes(from, to)
      .then((data) => { if (alive) setTraceState({ key: pairKey, data, error: "" }); })
      .catch((loadError) => { if (alive) setTraceState({ key: pairKey, data: null, error: messageOf(loadError) }); });
    return () => { alive = false; };
  }, [pairKey]);
  const loading = Boolean(pairKey) && traceState?.key !== pairKey;
  // Đang tải cặp mốc khác cùng kho thì giữ kết quả cũ (mờ đi); khác kho / không còn cặp mốc thì không hiện.
  const result = pairKey && traceState?.data && traceState.data.tu.id_kho === kho ? traceState.data : null;
  const error = (listState?.kho === kho ? listState.error : "") || (traceState?.key === pairKey ? traceState.error : "");
  const expanded = expandedState?.pair === pairKey ? expandedState.row : null;
  const setExpanded = (row: string | null) => setExpandedState(row ? { pair: pairKey, row } : null);
  const setPair = (next: { from: string; to: string }) => setChoice({ kho, ...next });

  const starts = (stocktakes || []).filter((row) => row.trang_thai === "da_chot");
  const fromMark = starts.find((row) => row.so_kiem_ke === pair.from)?.moc_kiem_ke || "";
  const ends = (stocktakes || []).filter((row) => usableEnd(row) && (!fromMark || row.moc_kiem_ke > fromMark));
  const slipByCode = useMemo(() => new Map((result?.phieu || []).map((slip) => [slip.so_phieu, slip])), [result]);
  const rows = (result?.hang || []).filter((row) => !onlyIssues || row.co_van_de);
  const label = (row: StocktakeSummary) => `${row.so_kiem_ke} · ${when(row.moc_kiem_ke)}${row.trang_thai === "dang_kiem" ? ` (${t("stStatus_dang_kiem")})` : row.dau_ky ? ` (${t("stTraceOpening")})` : ""}`;
  const pickFrom = (code: string) => {
    const mark = starts.find((row) => row.so_kiem_ke === code)?.moc_kiem_ke || "";
    const stillValid = ends.some((row) => row.so_kiem_ke === pair.to && row.moc_kiem_ke > mark);
    const nextEnd = (stocktakes || []).find((row) => usableEnd(row) && row.moc_kiem_ke > mark);
    setPair({ from: code, to: stillValid ? pair.to : nextEnd?.so_kiem_ke || "" });
  };

  const lotSlips = (row: StocktakeTraceRow) => {
    const merged = new Map<string, number>();
    for (const move of row.giao_dich) merged.set(move.so_phieu, (merged.get(move.so_phieu) || 0) + move.so_thung);
    return [...merged.entries()].map(([code, cartons]) => ({ slip: slipByCode.get(code), cartons })).filter((item): item is { slip: StocktakeTraceSlip; cartons: number } => Boolean(item.slip));
  };
  const detail = (row: StocktakeTraceRow) => {
    const slips = lotSlips(row);
    return (
      <div className="space-y-2">
        {!row.khop_so && <p className="rounded-lg bg-warning-50 px-3 py-2 text-xs font-medium text-warning-800 dark:bg-warning-500/10 dark:text-warning-300">{t("stTraceBookNote", { calc: num(row.ke_toan_tinh), book: num(row.ke_toan_cuoi) })}</p>}
        {slips.length
          ? <ul className="space-y-1.5">{slips.map(({ slip, cartons }) => <SlipLine key={slip.so_phieu} slip={slip} cartons={cartons} onOpen={canOpenSlip ? setOpenSlip : undefined} />)}</ul>
          : <p className="text-xs text-gray-400">{t("stTraceNoMoves")}</p>}
      </div>
    );
  };
  const reason = (row: StocktakeTraceRow) => [row.ly_do_chenh_lech ? t(`stReason_${row.ly_do_chenh_lech}`) : "", row.ghi_chu || ""].filter(Boolean).join(" · ") || "—";
  const diffTone = (row: StocktakeTraceRow) => (row.lech < 0 ? "text-error-600 dark:text-error-400" : row.lech > 0 ? "text-warning-700 dark:text-warning-400" : "text-gray-500");

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
        <p className="text-xs text-gray-500 dark:text-gray-400">{t("stTraceHint")}</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">{t("stTraceWarehouse")}
            <select value={kho} onChange={(event) => setWarehouseId(event.target.value)} className={`mt-1 ${SELECT}`}>
              {warehouses.map((item) => <option key={item.id_kho} value={item.id_kho}>{item.ten_kho}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">{t("stTraceFrom")}
            <select value={pair.from} onChange={(event) => pickFrom(event.target.value)} disabled={!starts.length} className={`mt-1 ${SELECT}`}>
              {!pair.from && <option value="">—</option>}
              {starts.map((row) => <option key={row.so_kiem_ke} value={row.so_kiem_ke}>{label(row)}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-300">{t("stTraceTo")}
            <select value={pair.to} onChange={(event) => setPair({ from: pair.from, to: event.target.value })} disabled={!ends.length} className={`mt-1 ${SELECT}`}>
              {!pair.to && <option value="">—</option>}
              {ends.map((row) => <option key={row.so_kiem_ke} value={row.so_kiem_ke}>{label(row)}</option>)}
            </select>
          </label>
        </div>
        {stocktakes && (!starts.length || !ends.length) && <p className="mt-3 text-sm text-gray-500">{t("stTraceNoPair")}</p>}
      </div>

      {error && <p className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">{error}</p>}
      {loading && !result && <p className="text-sm text-gray-500">{t("dpLoading")}</p>}

      {result && (
        <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
          <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm dark:border-gray-800 dark:bg-gray-900">
            <p className="font-semibold text-gray-800 dark:text-white">{t("stTracePeriod", { from: `${result.tu.so_kiem_ke} (${when(result.tu.moc_kiem_ke)})`, to: `${result.den.so_kiem_ke} (${when(result.den.moc_kiem_ke)})` })}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${result.tong_hop.so_hang_lech ? "bg-error-50 text-error-700 dark:bg-error-500/10 dark:text-error-400" : "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400"}`}>{t("stTraceIssues", { count: result.tong_hop.so_hang_lech })}</span>
              {result.tong_hop.so_hang_lech > 0 && <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-300">{t("stTraceTotalDiff", { count: signed(result.tong_hop.tong_lech) })}</span>}
              {result.tong_hop.so_hang_lech_so > 0 && <span className="rounded-full bg-warning-50 px-2.5 py-1 text-xs font-semibold text-warning-700 dark:bg-warning-500/10 dark:text-warning-300">{t("stTraceBookMismatch", { count: result.tong_hop.so_hang_lech_so })}</span>}
              <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-300">{t("stTraceSlips", { count: result.tong_hop.so_phieu, in: num(result.tong_hop.tong_nhap), out: num(result.tong_hop.tong_xuat) })}</span>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-1 text-xs text-gray-500 sm:grid-cols-2">
              <span className="flex min-w-0 flex-wrap items-center gap-1">{t("stTraceReport", { code: result.tu.so_kiem_ke })}: <FileLinks files={result.tu.tep_dinh_kem} /></span>
              <span className="flex min-w-0 flex-wrap items-center gap-1">{t("stTraceReport", { code: result.den.so_kiem_ke })}: <FileLinks files={result.den.tep_dinh_kem} /></span>
            </div>
            {result.tong_hop.du_lieu_bi_cat && <p className="mt-2 text-xs font-medium text-warning-700 dark:text-warning-400">{t("stTraceTruncated")}</p>}
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 dark:border-gray-800">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white">{t("stTraceItems", { count: rows.length })}</h3>
              <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                <input type="checkbox" checked={onlyIssues} onChange={(event) => setOnlyIssues(event.target.checked)} className="h-4 w-4" />{t("stTraceOnlyIssues")}
              </label>
            </div>
            {!rows.length ? <p className="p-4 text-sm text-gray-500">{onlyIssues ? t("stTraceNoIssue") : t("stTraceEmpty")}</p> : (
              <>
                <ul className="divide-y divide-gray-100 dark:divide-gray-800 md:hidden">
                  {rows.map((row) => (
                    <li key={row.key} className="space-y-2 p-4">
                      <button type="button" onClick={() => setExpanded(expanded === row.key ? null : row.key)} aria-expanded={expanded === row.key} className="block w-full min-w-0 text-left">
                        <span className="flex min-w-0 items-start justify-between gap-2">
                          <span className="min-w-0 break-words text-sm font-semibold text-gray-900 dark:text-white">{row.ten_hang || row.sku || row.key}</span>
                          <span className={`shrink-0 text-sm font-bold ${diffTone(row)}`}>{signed(row.lech)}</span>
                        </span>
                        {row.sku && <span className="block break-all text-xs text-gray-400">{row.sku}</span>}
                        <span className="mt-1 block text-xs text-gray-600 dark:text-gray-300">{num(row.dau_ky)} + {num(row.nhap)} − {num(row.xuat)} = {num(row.ke_toan_tinh)} · {t("stTraceColActual")} {num(row.thuc_te_cuoi)}</span>
                        {(row.ly_do_chenh_lech || row.ghi_chu) && <span className="block break-words text-xs text-gray-500">{reason(row)}</span>}
                      </button>
                      {expanded === row.key && detail(row)}
                    </li>
                  ))}
                </ul>
                <div className="custom-scrollbar hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[960px] table-fixed text-left text-sm">
                    <thead className="bg-gray-50 text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:bg-gray-900/50 dark:text-gray-400">
                      <tr>
                        <th className="px-4 py-3">{t("stTraceColItem")}</th>
                        <th className="w-[8%] px-3 py-3 text-right">{t("stTraceColStart")}</th>
                        <th className="w-[8%] px-3 py-3 text-right">{t("stTraceColIn")}</th>
                        <th className="w-[8%] px-3 py-3 text-right">{t("stTraceColOut")}</th>
                        <th className="w-[10%] px-3 py-3 text-right">{t("stTraceColBook")}</th>
                        <th className="w-[9%] px-3 py-3 text-right">{t("stTraceColActual")}</th>
                        <th className="w-[8%] px-3 py-3 text-right">{t("stTraceColDiff")}</th>
                        <th className="w-[20%] px-3 py-3">{t("stTraceColReason")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {rows.map((row) => (
                        <Fragment key={row.key}>
                          <tr onClick={() => setExpanded(expanded === row.key ? null : row.key)} className={`cursor-pointer align-top hover:bg-gray-50 dark:hover:bg-white/[0.02] ${row.co_van_de ? "bg-error-50/40 dark:bg-error-500/5" : ""}`}>
                            <td className="px-4 py-3">
                              <p className="break-words font-medium text-gray-800 dark:text-gray-200"><span aria-hidden="true" className="mr-1 text-gray-400">{expanded === row.key ? "▾" : "▸"}</span>{row.ten_hang || row.sku || row.key}</p>
                              {row.sku && <p className="break-all text-xs text-gray-400">{row.sku}</p>}
                            </td>
                            <td className="px-3 py-3 text-right">{num(row.dau_ky)}</td>
                            <td className="px-3 py-3 text-right text-success-700 dark:text-success-400">{row.nhap ? `+${num(row.nhap)}` : "0"}</td>
                            <td className="px-3 py-3 text-right text-error-600 dark:text-error-400">{row.xuat ? `−${num(row.xuat)}` : "0"}</td>
                            <td className="px-3 py-3 text-right">{num(row.ke_toan_cuoi)}{!row.khop_so && <span title={t("stTraceBookNote", { calc: num(row.ke_toan_tinh), book: num(row.ke_toan_cuoi) })} className="ml-1 text-warning-600">⚠</span>}</td>
                            <td className="px-3 py-3 text-right">{num(row.thuc_te_cuoi)}</td>
                            <td className={`px-3 py-3 text-right font-bold ${diffTone(row)}`}>{signed(row.lech)}</td>
                            <td className="break-words px-3 py-3 text-xs text-gray-600 dark:text-gray-300">{reason(row)}</td>
                          </tr>
                          {expanded === row.key && <tr><td colSpan={8} className="bg-white px-4 pb-4 pt-1 dark:bg-gray-900">{detail(row)}</td></tr>}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <details className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <summary className="cursor-pointer text-sm font-semibold text-gray-800 dark:text-white">{t("stTraceAllSlips", { count: result.phieu.length })}</summary>
            {result.phieu.length
              ? <ul className="mt-3 space-y-1.5">{result.phieu.map((slip) => <SlipLine key={slip.so_phieu} slip={slip} onOpen={canOpenSlip ? setOpenSlip : undefined} />)}</ul>
              : <p className="mt-3 text-xs text-gray-400">{t("stTraceNoMoves")}</p>}
          </details>
        </div>
      )}
      {openSlip && <ReceiptSlipDrawer slipCode={openSlip} onClose={() => setOpenSlip(null)} />}
    </section>
  );
}
