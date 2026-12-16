"use client";

import { useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { lookupPlate, PLATE_MIN_LENGTH, plateKey, type PlateHistory, type PlateTrip } from "@/services/plateLookupApi";
import { formatDate } from "@/utils/domesticPurchase";

/**
 * Tra biển số xe (trang Kho › Yêu cầu nhập xuất, nút "Tra biển số" — người dùng chốt 05/12/2026, chuyển từ danh mục nhà xe đã bỏ 08/12/2026): gõ đủ hoặc
 * một phần biển số → xe đã chạy cho công ty bao nhiêu chuyến, lần đầu / gần nhất, tài xế, nhà xe và danh sách chuyến (vận chuyển container + YCN / YCX
 * chưa huỷ). Điện thoại: thẻ; từ md: bảng.
 */
export default function PlateLookup() {
  const { t } = useLanguage();
  const [plate, setPlate] = useState("");
  const [result, setResult] = useState<PlateHistory | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const search = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    if (plateKey(plate).length < PLATE_MIN_LENGTH) {
      setError(t("plateLookupTooShort", { min: PLATE_MIN_LENGTH }));
      return;
    }
    setLoading(true);
    setError("");
    try {
      setResult(await lookupPlate(plate));
    } catch (lookupError) {
      setResult(null);
      setError(lookupError instanceof Error ? lookupError.message : t("plateLookupError"));
    } finally {
      setLoading(false);
    }
  };

  const summary = result?.tom_tat;
  const dayOf = (value: string | null) => formatDate(value) || "—";
  const documentOf = (trip: PlateTrip) => [trip.chung_tu, trip.ma_hop_dong].filter(Boolean).join(" · ") || "—";
  const plateOf = (trip: PlateTrip) => (trip.bien_so_khop.length ? trip.bien_so_khop.join(", ") : trip.bien_so_xe) || "—";
  const carrierOf = (trip: PlateTrip) => [trip.nha_xe, trip.so_dien_thoai].filter(Boolean).join(" · ") || "—";

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900 sm:p-5">
      <h2 className="font-semibold text-gray-800 dark:text-white">{t("plateLookupTitle")}</h2>
      <p className="mt-1 text-xs text-gray-400">{t("plateLookupHint")}</p>
      <form onSubmit={(event) => void search(event)} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          value={plate}
          onChange={(event) => setPlate(event.target.value.toUpperCase())}
          placeholder={t("plateLookupPlaceholder")}
          aria-label={t("plateLookupTitle")}
          className="h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm uppercase outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white sm:max-w-xs"
        />
        <button type="submit" disabled={loading} className="h-10 shrink-0 rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60">
          {loading ? t("plateLookupSearching") : t("plateLookupButton")}
        </button>
      </form>
      {error && <p className="mt-3 rounded-xl border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">{error}</p>}

      {result && summary && (
        <div className="mt-4 space-y-3">
          {summary.tong_chuyen > 0 ? (
            <div className="space-y-1 rounded-xl border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-800 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300">
              <p className="font-semibold">{t("plateLookupFound", { count: summary.tong_chuyen })}</p>
              {summary.lan_dau && <p>{t("plateLookupFirstLast", { first: formatDate(summary.lan_dau), last: formatDate(summary.lan_cuoi) })}</p>}
              {summary.tai_xe.length > 0 && <p className="break-words">{t("plateLookupDrivers")}: {summary.tai_xe.join(", ")}</p>}
              {summary.nha_xe.length > 0 && <p className="break-words">{t("plateLookupCarriers")}: {summary.nha_xe.join(", ")}</p>}
              {summary.bien_so.length > 1 && <p className="break-words">{t("plateLookupPlates")}: {summary.bien_so.join(", ")}</p>}
            </div>
          ) : (
            <p className="rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-sm font-semibold text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300">{t("plateLookupNotFound")}</p>
          )}

          {result.chuyen.length > 0 && (
            <>
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100 dark:divide-gray-800 dark:border-gray-800 md:hidden">
                {result.chuyen.map((trip, index) => (
                  <li key={`${trip.nguon}-${trip.chung_tu}-${index}`} className="space-y-0.5 p-3 text-sm">
                    <p className="font-semibold text-gray-800 dark:text-gray-200">{dayOf(trip.ngay)} · {t(`plateSource_${trip.nguon}`)}</p>
                    <p className="break-all text-gray-700 dark:text-gray-300">{plateOf(trip)}</p>
                    <p className="break-words text-xs text-gray-500">{[carrierOf(trip), trip.ten_tai_xe].filter((value) => value && value !== "—").join(" · ")}</p>
                    <p className="break-all text-xs text-gray-400">{[documentOf(trip), trip.kho, trip.doi_tac].filter((value) => value && value !== "—").join(" · ")}</p>
                  </li>
                ))}
              </ul>
              <div className="custom-scrollbar hidden overflow-x-auto md:block">
                <table className="w-full min-w-[880px] table-fixed text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-gray-900/50">
                    <tr>
                      <th className="w-28 px-3 py-2">{t("plateLookupDate")}</th>
                      <th className="w-40 px-3 py-2">{t("plateLookupSource")}</th>
                      <th className="px-3 py-2">{t("plateLookupPlate")}</th>
                      <th className="px-3 py-2">{t("plateLookupCarriers")}</th>
                      <th className="px-3 py-2">{t("plateLookupDrivers")}</th>
                      <th className="px-3 py-2">{t("plateLookupDocument")}</th>
                      <th className="px-3 py-2">{t("plateLookupWarehouse")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {result.chuyen.map((trip, index) => (
                      <tr key={`${trip.nguon}-${trip.chung_tu}-${index}`} className="align-top text-gray-700 dark:text-gray-300">
                        <td className="px-3 py-2">{dayOf(trip.ngay)}</td>
                        <td className="px-3 py-2">{t(`plateSource_${trip.nguon}`)}</td>
                        <td className="break-all px-3 py-2">{plateOf(trip)}</td>
                        <td className="break-words px-3 py-2">{carrierOf(trip)}</td>
                        <td className="break-words px-3 py-2">{trip.ten_tai_xe || "—"}</td>
                        <td className="break-all px-3 py-2">{documentOf(trip)}{trip.doi_tac ? <span className="block break-words text-xs text-gray-400">{trip.doi_tac}</span> : null}</td>
                        <td className="break-words px-3 py-2">{trip.kho || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
