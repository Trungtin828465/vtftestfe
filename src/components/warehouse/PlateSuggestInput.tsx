"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/context/LanguageContext";
import { matchVehicles, plateKey, type SuggestedVehicle } from "@/utils/vehicleTrip";

type Position = { top?: number; bottom?: number; left: number; width: number; maxHeight: number };

/**
 * Ô biển số kèm danh sách xe gợi ý từ dữ liệu cũ (người dùng chốt 08/12/2026: chỉ gợi ý, không tự điền). Gõ để lọc; bấm một xe (hoặc ↑ ↓ + Enter) thì gọi
 * `onPick(xe)` để màn gọi điền biển + nhà xe + tài xế + SĐT. Gõ tay chỉ đổi ô biển số. Danh sách gắn vào body (vị trí fixed) để không bị khung cuộn / bo góc cắt.
 */
export default function PlateSuggestInput({ value, vehicles, unit, onChange, onPick, disabled, className, placeholder, maxLength = 30 }: {
  value: string;
  vehicles: SuggestedVehicle[];
  /** Nhà xe đang ghi — xe của nhà xe này lên trước. */
  unit?: string;
  onChange: (plate: string) => void;
  onPick: (vehicle: SuggestedVehicle) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  maxLength?: number;
}) {
  const { t } = useLanguage();
  const id = useId().replace(/:/g, "");
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [position, setPosition] = useState<Position | null>(null);
  const options = open ? matchVehicles(vehicles, value, unit) : [];
  const show = open && options.length > 0;

  useLayoutEffect(() => {
    if (!show) return;
    const place = () => {
      const rect = inputRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(rect.width, 280), window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const openUp = below < 200 && above > below;
      const maxHeight = Math.max(140, Math.min(300, openUp ? above : below));
      setPosition(openUp ? { bottom: window.innerHeight - rect.top + 4, left, width, maxHeight } : { top: rect.bottom + 4, left, width, maxHeight });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [show]);

  const pick = (vehicle: SuggestedVehicle) => {
    onPick(vehicle);
    setOpen(false);
  };

  return (
    <>
      <input
        ref={inputRef}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        onFocus={() => { setOpen(true); setHighlight(0); }}
        onBlur={() => setOpen(false)}
        onChange={(event) => { onChange(event.target.value); setOpen(true); setHighlight(0); }}
        onKeyDown={(event) => {
          if (!show) return;
          if (event.key === "ArrowDown") { event.preventDefault(); setHighlight((index) => Math.min(index + 1, options.length - 1)); }
          else if (event.key === "ArrowUp") { event.preventDefault(); setHighlight((index) => Math.max(index - 1, 0)); }
          else if (event.key === "Enter") { event.preventDefault(); pick(options[Math.min(highlight, options.length - 1)]); }
          else if (event.key === "Escape") setOpen(false);
        }}
        className={className}
      />
      {show && position && typeof document !== "undefined" && createPortal(
        <ul id={`${id}-list`} role="listbox" aria-label={t("tripSuggestTitle")}
          style={{ top: position.top, bottom: position.bottom, left: position.left, width: position.width, maxHeight: position.maxHeight }}
          className="fixed z-[100002] overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg custom-scrollbar dark:border-gray-700 dark:bg-gray-900">
          <li role="presentation" className="px-3 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-400">{t("tripSuggestTitle")}</li>
          {options.map((vehicle, index) => (
            <li key={plateKey(vehicle.bien_so)} role="option" aria-selected={index === highlight}
              onMouseDown={(event) => { event.preventDefault(); pick(vehicle); }}
              onMouseEnter={() => setHighlight(index)}
              className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-sm ${index === highlight ? "bg-gray-100 dark:bg-gray-800" : ""}`}>
              <span className="shrink-0 font-semibold text-gray-800 dark:text-white/90">{vehicle.bien_so}</span>
              <span className="min-w-0 flex-1 truncate text-right text-xs text-gray-500" title={[vehicle.nha_xe, vehicle.ten_tai_xe, vehicle.so_dien_thoai].filter(Boolean).join(" · ")}>
                {[vehicle.nha_xe, vehicle.ten_tai_xe, vehicle.so_dien_thoai].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </>
  );
}
