"use client";

/**
 * Node trạng thái dùng chung (người dùng chốt 09/12/2026 — YCN / YCX / tạo YCX / quy trình bán hàng cùng một kiểu):
 * - `ProcessRail`: thanh tiến trình dọc (đặt bên trái nội dung, thường từ lg) — vòng số nối đường dọc, trạng thái + tóm tắt từng node, thanh x/y.
 * - `ProcessBar`: thanh ngang dạng viên (màn hẹp) — cùng màu trạng thái.
 * Màu theo trạng thái thật: xong xanh lá · đang cần làm xanh dương · trễ (trì hoãn chưa xong) đỏ · không áp dụng mờ nét đứt · chưa tới xám;
 * node đang xem nổi lên (rail) / viền đậm (bar). Bấm node để xem nội dung node đó.
 */
export type ProcessStepStatus = "done" | "current" | "late" | "todo" | "na";

export interface ProcessStep<K extends string | number> {
  key: K;
  label: string;
  status: ProcessStepStatus;
  /** Chữ trong vòng tròn khi chưa xong (số thứ tự). */
  marker: string | number;
  /** Một dòng trạng thái dưới tên node. */
  sub?: string;
  /** Tóm tắt ngắn (chỉ ở thanh dọc). */
  details?: string[];
  /** Nhãn nhỏ cạnh tên (vd "Cần làm", "tuỳ chọn"). */
  badge?: string;
  disabled?: boolean;
}

const CIRCLE: Record<ProcessStepStatus, string> = {
  done: "bg-success-500 text-white",
  current: "bg-brand-500 text-white ring-4 ring-brand-100 dark:ring-brand-500/20",
  late: "bg-error-500 text-white ring-4 ring-error-100 dark:ring-error-500/20",
  todo: "border-2 border-gray-300 bg-white text-gray-400 dark:border-gray-600 dark:bg-gray-900",
  na: "border-2 border-dashed border-gray-300 bg-white text-gray-300 dark:border-gray-700 dark:bg-gray-900",
};
/** Vòng số nhỏ (compact — thanh node đơn bán, người dùng chốt 15/12/2026): vòng 24px, viền sáng mảnh. */
const CIRCLE_SM: Record<ProcessStepStatus, string> = {
  done: "bg-success-500 text-white",
  current: "bg-brand-500 text-white ring-2 ring-brand-100 dark:ring-brand-500/20",
  late: "bg-error-500 text-white ring-2 ring-error-100 dark:ring-error-500/20",
  todo: "border border-gray-300 bg-white text-gray-400 dark:border-gray-600 dark:bg-gray-900",
  na: "border border-dashed border-gray-300 bg-white text-gray-300 dark:border-gray-700 dark:bg-gray-900",
};
const SUB: Record<ProcessStepStatus, string> = {
  done: "text-success-700 dark:text-success-400",
  current: "text-brand-600 dark:text-brand-300",
  late: "text-error-600 dark:text-error-400",
  todo: "text-gray-400",
  na: "text-gray-400",
};
const BADGE: Record<ProcessStepStatus, string> = {
  done: "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400",
  current: "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300",
  late: "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400",
  todo: "bg-gray-100 text-gray-500 dark:bg-white/[0.06] dark:text-gray-400",
  na: "bg-gray-100 text-gray-400 dark:bg-white/[0.06] dark:text-gray-500",
};
const PILL: Record<ProcessStepStatus, string> = {
  done: "border-success-200 bg-success-50 text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-400",
  current: "border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300",
  late: "border-error-200 bg-error-50 text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400",
  todo: "border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400",
  na: "border-dashed border-gray-200 text-gray-400 dark:border-gray-700",
};

// Node không áp dụng vẫn là một node của quy trình (người dùng chốt 09/12/2026 — "giao hàng cũng là 1 node"): giữ số thứ tự, viền nét đứt.
const markerOf = (step: ProcessStep<string | number>) => (step.status === "done" ? "✓" : step.marker);

export function ProcessRail<K extends string | number>({ title, steps, selected, onSelect, disabled = false, unit, className = "", compact = false }: {
  title: string;
  steps: ProcessStep<K>[];
  selected: K;
  onSelect: (key: K) => void;
  disabled?: boolean;
  /** Chữ sau bộ đếm x/y (vd "node"). */
  unit?: string;
  className?: string;
  /** Vòng số + nhãn nhỏ gọn (thanh node đơn bán chỉ còn nhãn — người dùng chốt 15/12/2026). */
  compact?: boolean;
}) {
  // Đếm đủ mọi node (kể cả không áp dụng); node không áp dụng = không còn việc → tính là xong, để quy trình vẫn tới được y/y.
  const counted = steps;
  const done = counted.filter((step) => step.status === "done" || step.status === "na").length;
  return (
    <div className={className}>
      <div className="mb-3 px-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[13px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{title}</p>
          <p className="text-[13px] font-semibold tabular-nums text-gray-600 dark:text-gray-300">{done}/{counted.length}{unit ? ` ${unit}` : ""}</p>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
          <div className="h-full rounded-full bg-success-500 transition-[width] duration-500" style={{ width: `${counted.length ? (done / counted.length) * 100 : 0}%` }} />
        </div>
      </div>
      <ol aria-label={title}>
        {steps.map((step, index) => {
          const active = step.key === selected;
          return (
            <li key={step.key} className={`relative last:pb-0 ${compact ? "pb-1" : "pb-2"}`}>
              {/* Đường nối xuống node sau: xanh lá khi node này đã xong. */}
              {index < steps.length - 1 && (
                <span aria-hidden="true" className={`absolute w-0.5 ${compact ? "-bottom-2 left-[23px] top-8" : "-bottom-3 left-[27px] top-11"} ${step.status === "done" ? "bg-success-300 dark:bg-success-500/50" : "bg-gray-200 dark:bg-gray-700"}`} />
              )}
              <button type="button" onClick={() => onSelect(step.key)} disabled={disabled || step.disabled} aria-current={active ? "step" : undefined}
                className={`relative flex w-full rounded-xl px-3 text-left transition ${compact ? "items-center gap-2.5 py-2" : "gap-3 py-3"} disabled:cursor-not-allowed disabled:opacity-50 ${active
                  ? "bg-white shadow-theme-xs ring-1 ring-brand-300 dark:bg-gray-800 dark:ring-brand-500/50"
                  : "hover:bg-white/80 dark:hover:bg-white/[0.04]"}`}>
                <span className={`relative flex shrink-0 items-center justify-center rounded-full font-bold ${compact ? `h-6 w-6 text-[11px] ${CIRCLE_SM[step.status]}` : `h-8 w-8 text-sm ${CIRCLE[step.status]}`}`}>{markerOf(step)}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className={`${compact ? "text-sm" : "text-[15px]"} font-semibold ${active ? "text-brand-700 dark:text-brand-300" : step.status === "todo" || step.status === "na" ? "text-gray-500 dark:text-gray-400" : "text-gray-900 dark:text-white"}`}>{step.label}</span>
                    {step.badge && <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${BADGE[step.status]}`}>{step.badge}</span>}
                  </span>
                  {step.sub && <span className={`mt-0.5 block text-[13px] font-medium ${SUB[step.status]}`}>{step.sub}</span>}
                  {(step.details || []).map((line) => (
                    <span key={line} title={line} className="mt-0.5 block truncate text-[12px] text-gray-500 dark:text-gray-400">{line}</span>
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Thanh ngang dạng viên (màn hẹp): điện thoại lưới `mobileCols` cột, từ sm một hàng có mũi tên. */
export function ProcessBar<K extends string | number>({ label, steps, selected, onSelect, disabled = false, mobileCols = 2, className = "" }: {
  label: string;
  steps: ProcessStep<K>[];
  selected: K;
  onSelect: (key: K) => void;
  disabled?: boolean;
  mobileCols?: 2 | 3;
  className?: string;
}) {
  return (
    <ol className={`grid ${mobileCols === 3 ? "grid-cols-3" : "grid-cols-2"} gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 ${className}`} aria-label={label}>
      {steps.map((step, index) => {
        const active = step.key === selected;
        return (
          <li key={step.key} className="flex min-w-0 items-center gap-2">
            {index > 0 && <span aria-hidden="true" className="hidden text-gray-300 sm:inline">→</span>}
            <button type="button" onClick={() => onSelect(step.key)} disabled={disabled || step.disabled} aria-pressed={active} title={step.sub}
              className={`inline-flex min-h-9 w-full min-w-0 items-center gap-1.5 rounded-full border px-3 py-1 text-left text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto ${PILL[step.status]} ${active ? "ring-2 ring-brand-500 ring-offset-1 dark:ring-offset-gray-900" : "hover:opacity-80"}`}>
              <span aria-hidden="true">{markerOf(step)}</span>
              <span className="min-w-0 break-words">{step.label}{step.badge ? ` (${step.badge})` : ""}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
