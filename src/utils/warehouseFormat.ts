// Định dạng số / ngày giờ cho các màn Kho (danh sách yêu cầu, tồn kho, bảng trượt nhập / xuất). Tạo Intl formatter MỘT lần rồi dùng lại:
// `toLocaleString(locale, options)` dựng formatter mới ở mỗi lần gọi — bảng vài trăm dòng × vài ô số mỗi lần render tốn hàng chục–trăm ms.
// Kết quả giống hệt toLocaleString("vi-VN", ...) cũ.

const numberFormats = new Map<number, Intl.NumberFormat>();

/** = Number(value).toLocaleString("vi-VN", { maximumFractionDigits }). */
export function formatViNumber(value: number, maximumFractionDigits = 3): string {
  let format = numberFormats.get(maximumFractionDigits);
  if (!format) {
    format = new Intl.NumberFormat("vi-VN", { maximumFractionDigits });
    numberFormats.set(maximumFractionDigits, format);
  }
  return format.format(value);
}

let dateTimeFormat: Intl.DateTimeFormat | null = null;
let shortDateTimeFormat: Intl.DateTimeFormat | null = null;

const toDate = (value: string | number | Date) => (value instanceof Date ? value : new Date(value));

/** = new Date(value).toLocaleString("vi-VN") (ngày + giờ:phút:giây). */
export function formatViDateTime(value: string | number | Date): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "Invalid Date";
  dateTimeFormat ??= new Intl.DateTimeFormat("vi-VN", { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  return dateTimeFormat.format(date);
}

/** Ngày giờ gọn "21/11/2026 09:30" = toLocaleString("vi-VN", { day, month: "2-digit", year: "numeric", hour, minute: "2-digit" }). */
export function formatViShortDateTime(value: string | number | Date): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "Invalid Date";
  shortDateTimeFormat ??= new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return shortDateTimeFormat.format(date);
}
