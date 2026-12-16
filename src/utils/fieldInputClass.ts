/**
 * Class ô nhập dùng chung khi nhập thẳng (trang chi tiết đơn: Mua hàng, Logistic, Nhập kho, Chi phí): nền trắng viền rõ; đã sửa chưa lưu
 * (`changed`) viền + nền vàng nhạt; lỗi (`invalid`) viền đỏ; chỉ đọc (disabled) nền xám không viền, chữ vẫn rõ. `size` thay chiều cao / lề /
 * cỡ chữ (không trộn với mặc định để tránh xung đột class).
 */
export function fieldInputClass(changed: boolean, size = "h-10 px-3 text-sm", extra = "", invalid = false): string {
  const tone = invalid
    ? "border-error-400 bg-white focus:border-error-500 dark:border-error-500/60 dark:bg-gray-900"
    : changed
      ? "border-warning-400 bg-warning-25 focus:border-warning-500 dark:border-warning-500/60 dark:bg-warning-500/10"
      : "border-gray-300 bg-white hover:border-gray-400 focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-gray-600 dark:focus:border-brand-500";
  return `w-full min-w-0 rounded-lg border ${size} ${tone} text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:ring-3 focus:ring-brand-500/15 disabled:cursor-default disabled:border-transparent disabled:bg-gray-100 disabled:text-gray-600 dark:text-white dark:disabled:bg-white/[0.04] dark:disabled:text-gray-400 ${extra}`;
}

/** Chấm vàng cạnh nhãn của ô đã sửa chưa lưu. */
export const CHANGED_DOT = "h-1.5 w-1.5 shrink-0 rounded-full bg-warning-500";
/** Nhãn ô nhập dùng chung. */
export const FIELD_LABEL = "flex min-w-0 items-center gap-1.5 text-xs font-semibold leading-snug text-gray-600 dark:text-gray-300";
