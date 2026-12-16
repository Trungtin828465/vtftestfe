import {
  fetchSlipPrintHtml, fetchStocktakePrintHtml, saveStocktakeDriveFiles, uploadSlipAttachments, uploadStocktakeAttachments, type WarehouseAttachment,
} from "@/services/warehouseApi";

// Phiếu yêu cầu kho có chữ ký (người dùng chốt 03/12/2026, cơ chế như giấy đề nghị thanh toán đã ký — paymentRequestSignedPdf.ts): trình duyệt
// dựng PDF từ chính bản in có chữ ký (BE GET /phieu/:so/in?ky=1 — 01-VT nhập / 02-VT xuất; ô ký: người lập + thủ kho + kế toán, ảnh chữ ký hoặc
// họ tên) rồi upload vào thư mục Drive của yêu cầu, loại file "phieu_ky". Từ 08/12/2026 KHÔNG còn chặn xác nhận (BE chỉ cần ≥ 1 file
// bằng chứng): tạo nền ngay SAU khi xác nhận. Dùng cho: yêu cầu nhập / xuất (sau khi xác nhận), phiếu nhập mẫu về công ty (BE tự tạo khi container nhập kho đủ), yêu cầu điều chỉnh
// của kiểm kê (sau khi chốt). Tạo PDF trên trình duyệt (html2pdf trong trang bản in, window.buildPdfBlob) — server không cài thêm công cụ.
// Biên bản kiểm kê 05-VT có chữ ký (người dùng chốt 10/12/2026): chốt xong tự tạo PDF biên bản lưu vào phiếu kiểm kê, chép sang YCN / YCX điều chỉnh làm file
// xác nhận (saveSignedStocktakeReport), rồi mới tạo phiếu ký của YCN / YCX.

const RENDER_TIMEOUT_MS = 60_000;
/** Hàm dịch của nơi gọi (useLanguage().t) — file util không dùng hook. */
type Translate = (key: string, variables?: Record<string, string | number>) => string;
type PrintWindow = Window & { buildPdfBlob?: () => Promise<Blob> };

/** Dựng PDF từ trang bản in (HTML có window.buildPdfBlob) trong iframe ẩn (cùng origin, srcdoc) rồi gỡ iframe. */
async function renderPrintPdf(html: string, t: Translate): Promise<Blob> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Ngoài màn hình (không display:none / visibility:hidden — html2canvas cần trang dựng thật).
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1100px;height:1600px;border:0;opacity:0;pointer-events:none;";
  try {
    const loaded = new Promise<void>((resolve) => frame.addEventListener("load", () => resolve(), { once: true }));
    frame.srcdoc = html;
    document.body.appendChild(frame);
    await loaded;
    const build = (frame.contentWindow as PrintWindow | null)?.buildPdfBlob;
    if (typeof build !== "function") throw new Error(t("whSignedNoBuilder"));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(t("whSignedTimeout"))), RENDER_TIMEOUT_MS); });
    try {
      return await Promise.race([build(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  } finally {
    frame.remove();
  }
}

/** PDF bản in có chữ ký của yêu cầu nhập / xuất. */
const renderSignedSlipPdf = async (code: string, t: Translate) => renderPrintPdf(await fetchSlipPrintHtml(code, { signed: true }), t);

/** Tên file phiếu ký: <mã yêu cầu>_phieu-ky.pdf (trùng tên trên Drive thì BE tự thêm _1, _2). */
export const signedSlipFileName = (code: string) => `${code}_phieu-ky.pdf`;

/** Tạo + lưu PDF phiếu có chữ ký vào yêu cầu (loại phieu_ky). Lỗi ném ra để nơi gọi báo người dùng. */
export async function saveSignedSlipPdf(code: string, t: Translate): Promise<WarehouseAttachment> {
  const blob = await renderSignedSlipPdf(code, t);
  const file = new File([blob], signedSlipFileName(code), { type: "application/pdf" });
  const { uploaded, failed } = await uploadSlipAttachments(code, [file], undefined, { kind: "phieu_ky" });
  if (!uploaded.length) throw new Error(failed[0]?.message || t("whSignedUploadFailed"));
  return uploaded[0];
}

/** Tên file biên bản kiểm kê có chữ ký: <mã kiểm kê>_bien-ban-ky.pdf. */
export const signedReportFileName = (code: string) => `${code}_bien-ban-ky.pdf`;
/** Phiếu kiểm kê đã có biên bản ký (file do hệ thống tạo — theo tên). */
export const hasSignedReport = (files: Array<{ fileName?: string | null }>, code: string) =>
  files.some((file) => String(file.fileName || "").startsWith(`${code}_bien-ban-ky`));

/**
 * Biên bản kiểm kê 05-VT có chữ ký (BE GET /kiem-ke/:so/in — ô ký người phụ trách + người chốt, thời gian ký, thẻ kho đối chiếu) → PDF → lưu vào phiếu
 * kiểm kê (Drive KIEM KE) → chép sang thư mục YCN / YCX điều chỉnh (BE luu-drive, file "Biên bản kiểm kê"). Lỗi ném ra để nơi gọi báo người dùng.
 */
export async function saveSignedStocktakeReport(code: string, t: Translate): Promise<void> {
  const blob = await renderPrintPdf(await fetchStocktakePrintHtml(code), t);
  const file = new File([blob], signedReportFileName(code), { type: "application/pdf" });
  const { uploaded, failed } = await uploadStocktakeAttachments(code, [file]);
  if (!uploaded.length) throw new Error(failed[0]?.message || t("whSignedUploadFailed"));
  await saveStocktakeDriveFiles(code);
}
