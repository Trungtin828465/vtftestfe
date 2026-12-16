"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { useLanguage } from "@/context/LanguageContext";
import PlateSuggestInput from "@/components/warehouse/PlateSuggestInput";
import { getTripSuggestions, type TripSuggestions } from "@/services/warehouseApi";
import { distinctValues, tripFromVehicle, withFirstVehicle, type SuggestedVehicle, type TripValue } from "@/utils/vehicleTrip";

const EMPTY: TripSuggestions = { nha_xe: [], xe: [] };

/** Gợi ý nhập chuyến xe (BE /api/kho/goi-y-xe — lịch sử YCN / YCX + vận chuyển container, giữ 5 phút). Lỗi / không có quyền → rỗng. */
export function useTripSuggestions(): TripSuggestions {
  const [data, setData] = useState<TripSuggestions>(EMPTY);
  useEffect(() => {
    let active = true;
    void getTripSuggestions().then((next) => { if (active) setData(next); });
    return () => { active = false; };
  }, []);
  return data;
}

/**
 * Các ô chuyến xe của YCN / YCX / bước YCX đơn bán (BE phieu_kho.thong_tin_xe — người dùng chốt 08/12/2026: không có danh mục nhà xe, một phiếu một xe, đổi xe =
 * ghi đè). Bố cục (người dùng chốt 09/12/2026 — ô bắt buộc lên trước, phần tuỳ chọn thu gọn):
 * - Hàng chính: [`lead` — vd ô Kho của YCN] · Biển số (bắt buộc) · Nhà xe.
 * - "＋ Thông tin tài xế (nếu có)" thu gọn: Tên tài xế · SĐT · Ghi chú; đã có dữ liệu thì dòng thu gọn hiện luôn tóm tắt, bấm để mở sửa.
 * Tự bố cục theo bề rộng của chính nó (`@container`). Chỉ xem: [lead] · Biển số · Nhà xe + một dòng tài xế.
 * **Chỉ gợi ý từ dữ liệu cũ, không tự điền**: ô biển số có danh sách xe đã từng chạy (bấm chọn → điền biển + nhà xe + tài xế + SĐT); ô nhà xe / tài xế / SĐT gợi ý
 * giá trị đã dùng. `firstVehicle` = xe gợi ý riêng của nguồn (YCN container: chuyến vận chuyển container) đứng đầu danh sách.
 */
export default function VehicleFields({ suggestions, firstVehicle, value, onChange, readOnly, disabled, labelClass, inputClass, lead }: {
  suggestions: TripSuggestions;
  firstVehicle?: { [K in keyof SuggestedVehicle]?: string | null } | null;
  value: TripValue;
  onChange: (patch: Partial<TripValue>) => void;
  readOnly?: boolean;
  disabled?: boolean;
  labelClass: string;
  inputClass: string;
  /** Ô đứng đầu hàng chính (cùng hàng với Biển số · Nhà xe), vd ô Kho. */
  lead?: ReactNode;
}) {
  const { t } = useLanguage();
  const id = useId().replace(/:/g, "");
  const driver = [value.ten_tai_xe, value.so_dien_thoai, value.ghi_chu].map((item) => item.trim()).filter(Boolean).join(" · ");
  const [driverOpen, setDriverOpen] = useState(false);
  const text = (content: string) => <span className="mt-0.5 block break-words text-[15px] font-normal text-gray-900 dark:text-white">{content || "—"}</span>;
  // Hàng chính: có ô dẫn đầu thì 3 cột (khung đủ rộng), không thì 2.
  const mainGrid = lead ? "grid grid-cols-1 gap-3 @xs:grid-cols-2 @xl:grid-cols-3" : "grid grid-cols-1 gap-3 @xs:grid-cols-2";

  if (readOnly) {
    return (
      <div className="@container space-y-3">
        <div className={mainGrid}>
          {lead}
          <div className={`min-w-0 ${labelClass}`}>{t("whSlipPlate")}<span className="mt-0.5 block break-words text-[15px] font-semibold text-gray-900 dark:text-white">{value.bien_so || "—"}</span></div>
          <div className={`min-w-0 ${labelClass}`}>{t("tripUnit")}{text(value.nha_xe)}</div>
        </div>
        <div className={`min-w-0 ${labelClass}`}>{t("tripDriverGroup")}{text(driver)}</div>
      </div>
    );
  }

  const vehicles = withFirstVehicle(suggestions.xe, firstVehicle);
  const field = (key: keyof TripValue) => (event: React.ChangeEvent<HTMLInputElement>) => onChange({ [key]: event.target.value });

  return (
    <div className="@container space-y-2">
      <div className={mainGrid}>
        {lead}
        <div className={`min-w-0 ${labelClass}`}>
          {t("whSlipPlate")}<span className="text-error-500"> *</span>
          <PlateSuggestInput value={value.bien_so} vehicles={vehicles} unit={value.nha_xe} disabled={disabled} placeholder={t("whSlipPlatePlaceholder")}
            onChange={(plate) => onChange({ bien_so: plate })}
            onPick={(vehicle) => onChange(tripFromVehicle(value, vehicle))}
            className={`mt-1 ${inputClass}`} />
        </div>
        <label className={`min-w-0 ${labelClass}`}>
          {t("tripUnit")}
          <input value={value.nha_xe} maxLength={150} disabled={disabled} list={`${id}-units`} placeholder={t("tripUnitPlaceholder")} onChange={field("nha_xe")} className={`mt-1 ${inputClass}`} />
          <datalist id={`${id}-units`}>{suggestions.nha_xe.map((name) => <option key={name} value={name} />)}</datalist>
        </label>
      </div>
      {/* Thông tin tài xế (nếu có): không bắt buộc → thu gọn; đã có dữ liệu (gõ / chọn xe gợi ý) thì hiện tóm tắt ngay trên dòng thu gọn. */}
      <div className="rounded-lg border border-dashed border-gray-200 dark:border-gray-700">
        <button type="button" onClick={() => setDriverOpen((open) => !open)} aria-expanded={driverOpen} aria-controls={`${id}-driver`}
          className="flex min-h-10 w-full min-w-0 items-center gap-2 px-3 py-2 text-left text-[13px]">
          <span aria-hidden="true" className="shrink-0 text-gray-400">{driverOpen ? "−" : "＋"}</span>
          <span className="shrink-0 font-semibold text-gray-600 dark:text-gray-300">{t("tripDriverGroup")}</span>
          {!driverOpen && driver && <span className="min-w-0 truncate text-gray-800 dark:text-gray-100" title={driver}>· {driver}</span>}
        </button>
        {driverOpen && (
          <div id={`${id}-driver`} className="grid grid-cols-1 gap-3 px-3 pb-3 @md:grid-cols-2 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)]">
            <label className={`min-w-0 ${labelClass}`}>
              {t("tripDriver")}
              <input value={value.ten_tai_xe} maxLength={100} disabled={disabled} list={`${id}-drivers`} onChange={field("ten_tai_xe")} className={`mt-1 ${inputClass}`} />
              <datalist id={`${id}-drivers`}>{distinctValues(vehicles, "ten_tai_xe").map((name) => <option key={name} value={name} />)}</datalist>
            </label>
            <label className={`min-w-0 ${labelClass}`}>
              {t("tripPhone")}
              <input type="tel" inputMode="tel" value={value.so_dien_thoai} maxLength={30} disabled={disabled} list={`${id}-phones`} onChange={field("so_dien_thoai")} className={`mt-1 ${inputClass}`} />
              <datalist id={`${id}-phones`}>{distinctValues(vehicles, "so_dien_thoai").map((phone) => <option key={phone} value={phone} />)}</datalist>
            </label>
            <label className={`min-w-0 ${labelClass} @md:col-span-2 @2xl:col-span-1`}>
              {t("tripNote")}
              <input value={value.ghi_chu} maxLength={300} disabled={disabled} onChange={field("ghi_chu")} className={`mt-1 ${inputClass}`} />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
