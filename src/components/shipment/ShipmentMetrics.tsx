"use client";
import React from "react";
import type { ShipmentFilterStatus, ShipmentMetricsSummary } from "@/types/shipment";
import { useLanguage } from "@/context/LanguageContext";

interface MetricCardProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  colorClass: string;
  bgClass: string;
  borderClass: string;
  isActive: boolean;
  onClick: () => void;
}

// Điện thoại (dưới md): thẻ nằm ngang, gọn (biểu tượng nhỏ bên trái, tên + số bên phải, không viết hoa) — thẻ thấp ~56px
// thay vì ~190px. Từ md: thẻ dọc như cũ.
function MetricCard({ label, value, icon, colorClass, bgClass, borderClass, isActive, onClick }: MetricCardProps) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      className={`group relative flex w-full cursor-pointer flex-row items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all duration-200 md:flex-col md:items-start md:gap-3 md:rounded-2xl md:p-5 md:hover:-translate-y-0.5 hover:shadow-lg ${
        isActive
          ? `${borderClass} ${bgClass} shadow-md md:-translate-y-0.5`
          : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 hover:border-gray-300 dark:hover:border-gray-700"
      }`}
    >
      {/* Active indicator */}
      {isActive && (
        <span className={`absolute right-2 top-2 h-1.5 w-1.5 rounded-full md:right-3 md:top-3 md:h-2 md:w-2 ${colorClass.replace("text-", "bg-")} animate-pulse`} />
      )}

      {/* Icon */}
      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg md:h-10 md:w-10 md:rounded-xl [&_svg]:h-4 [&_svg]:w-4 md:[&_svg]:h-5 md:[&_svg]:w-5 ${isActive ? bgClass : "bg-gray-100 dark:bg-gray-800"} transition-colors duration-200`}>
        <span className={isActive ? colorClass : "text-gray-500 dark:text-gray-400"}>
          {icon}
        </span>
      </div>

      {/* Content */}
      <div className="min-w-0">
        <p className={`line-clamp-1 text-[11px] font-medium leading-tight md:mb-1 md:line-clamp-none md:text-xs md:uppercase md:tracking-wider ${isActive ? colorClass : "text-gray-500 dark:text-gray-400"}`} title={label}>
          {label}
        </p>
        <p className={`text-lg font-bold leading-tight tabular-nums md:text-2xl ${isActive ? colorClass : "text-gray-800 dark:text-white/90"}`}>
          {value}
        </p>
      </div>
    </button>
  );
}

interface ShipmentMetricsProps {
  metrics: ShipmentMetricsSummary;
  activeFilter: ShipmentFilterStatus | "all";
  onFilterChange: (status: ShipmentFilterStatus | "all") => void;
}

export default function ShipmentMetrics({ metrics, activeFilter, onFilterChange }: ShipmentMetricsProps) {
  const { t } = useLanguage();
  const cards = [
    {
      key: "all" as const,
      label: t("totalShipments"),
      value: metrics.total,
      colorClass: "text-brand-500",
      bgClass: "bg-brand-50 dark:bg-brand-500/10",
      borderClass: "border-brand-300 dark:border-brand-500/40",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="1" y="3" width="15" height="13" rx="1"/>
          <path d="M16 8h4l3 3v5h-7V8z"/>
          <circle cx="5.5" cy="18.5" r="2.5"/>
          <circle cx="18.5" cy="18.5" r="2.5"/>
        </svg>
      ),
    },
    {
      key: "not_arrived" as const,
      label: t("onTheWayToVn"),
      value: metrics.notArrived,
      colorClass: "text-blue-light-600",
      bgClass: "bg-blue-light-50 dark:bg-blue-light-500/10",
      borderClass: "border-blue-light-300 dark:border-blue-light-500/40",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 10.189V14"/>
          <path d="M12 2v3"/>
          <path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6"/>
          <path d="M19.38 20A11.6 11.6 0 0 0 21 14l-8.188-3.639a2 2 0 0 0-1.624 0L3 14a11.6 11.6 0 0 0 2.81 7.76"/>
          <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>
        </svg>
      ),
    },
    {
      key: "arrived" as const,
      label: t("arrivedAtPort"),
      value: metrics.arrived,
      colorClass: "text-warning-600",
      bgClass: "bg-warning-50 dark:bg-warning-500/10",
      borderClass: "border-warning-300 dark:border-warning-500/40",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22V8"/>
          <path d="M5 12H2a10 10 0 0 0 20 0h-3"/>
          <circle cx="12" cy="5" r="3"/>
        </svg>
      ),
    },
    {
      key: "completed" as const,
      label: t("completed"),
      value: metrics.completed,
      colorClass: "text-success-600",
      bgClass: "bg-success-50 dark:bg-success-500/10",
      borderClass: "border-success-300 dark:border-success-500/40",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
          <polyline points="22 4 12 14.01 9 11.01"/>
        </svg>
      ),
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:gap-4">
      {cards.map((card) => (
        <MetricCard
          key={card.key}
          label={card.label}
          value={card.value}
          icon={card.icon}
          colorClass={card.colorClass}
          bgClass={card.bgClass}
          borderClass={card.borderClass}
          isActive={activeFilter === card.key}
          onClick={() => onFilterChange(card.key)}
        />
      ))}
    </div>
  );
}
