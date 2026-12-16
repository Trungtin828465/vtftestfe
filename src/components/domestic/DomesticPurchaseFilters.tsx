"use client";

import { useState } from "react";
import MobileFilterToggle from "@/components/common/MobileFilterToggle";
import SearchSuggestions from "@/components/common/SearchSuggestions";
import { useLanguage } from "@/context/LanguageContext";
import type { DomesticStatus } from "@/utils/domesticPurchase";

export interface DomesticPurchaseFilter {
  search: string;
  /** "" = mọi đơn chưa huỷ. */
  status: "" | DomesticStatus;
  supplier: string;
  /** Khoảng ngày hợp đồng, YYYY-MM-DD. */
  dateFrom: string;
  dateTo: string;
}

export const EMPTY_DOMESTIC_FILTER: DomesticPurchaseFilter = { search: "", status: "", supplier: "", dateFrom: "", dateTo: "" };
const STATUS_OPTIONS: DomesticStatus[] = ["dang_xu_ly", "da_huy"];

// Cùng kiểu với bộ lọc đơn quốc tế (ShipmentFilters): nhãn trên ô, điện thoại chỉ hiện ô tìm kiếm + nút "Bộ lọc".
const inputCls =
  "w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-1.5 md:py-2 text-sm text-gray-800 focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 dark:border-gray-700 dark:bg-gray-800/50 dark:text-white dark:focus:border-brand-500 dark:focus:ring-brand-500/20";
const labelCls = "mb-1 block text-[11px] font-medium text-gray-500 md:mb-1.5 md:text-xs dark:text-gray-400";

function CalendarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function openDatePicker(id: string) {
  const input = document.getElementById(id) as HTMLInputElement | null;
  if (!input) return;
  if (typeof input.showPicker === "function") input.showPicker();
  else input.focus();
}

export default function DomesticPurchaseFilters({ filter, onChange, supplierOptions, searchSuggestions }: {
  filter: DomesticPurchaseFilter;
  onChange: (filter: DomesticPurchaseFilter) => void;
  /** [id_ncc, tên] */
  supplierOptions: Array<[string, string]>;
  searchSuggestions: string[];
}) {
  const { t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileShow = mobileOpen ? "" : "max-md:hidden";
  const set = (patch: Partial<DomesticPurchaseFilter>) => onChange({ ...filter, ...patch });
  const activeFilterCount = [filter.status, filter.supplier, filter.dateFrom || filter.dateTo].filter(Boolean).length;
  const hasActiveFilter = Boolean(filter.search) || activeFilterCount > 0;

  const dateInput = (id: string, key: "dateFrom" | "dateTo", label: string, pickLabel: string) => (
    <div className="min-w-0 w-full md:w-44">
      <label htmlFor={id} className={labelCls}>{label}</label>
      <div className="relative">
        <input id={id} type="date" value={filter[key]} onChange={(event) => set({ [key]: event.target.value })} className={`${inputCls} input-date-icon pr-10`} />
        <button
          type="button"
          aria-label={pickLabel}
          onClick={() => openDatePicker(id)}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-brand-500 dark:hover:bg-gray-700"
        >
          <CalendarIcon />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900 md:gap-3 md:px-4 md:py-4">
      <div className="grid grid-cols-2 gap-2 md:flex md:flex-row md:flex-wrap md:items-end md:gap-3">
        <div className="col-span-2 min-w-0 md:min-w-[200px] md:flex-1">
          <label className={`${labelCls} max-md:sr-only`}>{t("search")}</label>
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <SearchSuggestions
                value={filter.search}
                onChange={(value) => set({ search: value })}
                suggestions={searchSuggestions}
                placeholder={t("dpSearchPlaceholder")}
                ariaLabel={t("search")}
                className="w-full rounded-xl border border-gray-200 bg-gray-50 py-1.5 pl-9 pr-3 text-sm md:py-2 text-gray-800 placeholder-gray-400 focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 dark:border-gray-700 dark:bg-gray-800/50 dark:text-white dark:placeholder-gray-500 dark:focus:border-brand-500 dark:focus:ring-brand-500/20"
              />
            </div>
            <MobileFilterToggle open={mobileOpen} onToggle={() => setMobileOpen((open) => !open)} activeCount={activeFilterCount} controls="domestic-filter-panel" />
          </div>
        </div>

        <div id="domestic-filter-panel" className={`${mobileShow} col-span-2 w-full md:w-48`}>
          <label htmlFor="domestic-filter-status" className={labelCls}>{t("status")}</label>
          <select id="domestic-filter-status" value={filter.status} onChange={(event) => set({ status: event.target.value as DomesticPurchaseFilter["status"] })} className={inputCls}>
            <option value="">{t("dpAllActive")}</option>
            {STATUS_OPTIONS.map((key) => <option key={key} value={key}>{t(`dpStatus_${key}`)}</option>)}
          </select>
        </div>

        <div className={`${mobileShow} col-span-2 w-full md:w-56`}>
          <label htmlFor="domestic-filter-supplier" className={labelCls}>{t("supplier")}</label>
          <select id="domestic-filter-supplier" value={filter.supplier} onChange={(event) => set({ supplier: event.target.value })} className={inputCls}>
            <option value="">{t("all")}</option>
            {supplierOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </div>

      <div className={`${mobileShow} grid grid-cols-2 gap-2 md:flex md:flex-row md:flex-wrap md:items-end md:gap-3`}>
        <div className="hidden w-full md:block md:w-32">
          <span className={labelCls}>{t("filterBy")}</span>
          <div className={inputCls}>{t("dpContractDate")}</div>
        </div>
        {dateInput("domestic-filter-date-from", "dateFrom", t("fromDate"), t("chooseStartDate"))}
        {dateInput("domestic-filter-date-to", "dateTo", t("toDate"), t("chooseEndDate"))}
        {hasActiveFilter && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_DOMESTIC_FILTER)}
            className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-500 transition-colors hover:bg-red-100 hover:text-red-600 dark:border-red-800/40 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
            {t("clearFilters")}
          </button>
        )}
      </div>
    </div>
  );
}
