/**
 * Khung bảng dòng hàng của node 2 (SalesIssueTable) — tách riêng để bảng khác dùng lại nếu cần (giỏ hàng node 0 từ 15/12/2026 chỉ còn danh sách hàng). STT · Loại sản phẩm · Kho - Hợp đồng - Cont · Tồn khả dụng · Tổng thùng · Đơn giá · Tổng số kg · Thành tiền; khung < @4xl → thẻ.
 */
export const LINE_GRID = "@4xl:grid-cols-[2.75rem_8.5rem_minmax(0,1fr)_6rem_6.5rem_7.5rem_7.5rem_8rem]";
export const LINE_CELL = "@4xl:border-r @4xl:border-gray-200 @4xl:dark:border-gray-800";
export const LINE_FIELD = "h-[38px] w-full min-w-0 rounded-lg border bg-white px-2.5 text-right text-sm text-gray-800 outline-none focus:border-brand-400 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-gray-900 dark:text-white";
