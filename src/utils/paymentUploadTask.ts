import type { UploadTaskInput } from "@/context/DocumentUploadQueueContext";
import {
  sendPaymentDocument,
  startPaymentDocumentUploads,
  type ContainerRepairInput,
  type PaymentDocumentKind,
  type PaymentUploadSession,
} from "@/services/paymentRequestApi";
import { getDocumentMimeType } from "@/utils/documentFile";

// Upload chứng từ đề nghị thanh toán chạy nền (hàng đợi upload chung — DocumentUploadQueueContext): người dùng bấm upload xong
// là làm việc khác / sang trang khác được, tiến độ ở thẻ góc màn hình. Người dùng chốt 30/11/2026: mọi upload đều chạy nền.
// - Lượt đầu dùng phiên BE đã mở lúc bấm (đã kiểm tra trùng tên, phí sửa cont, khoản thuế); Thử lại mở phiên mới cho file lỗi.
// - Ủy nhiệm chi (announceLast): mọi file cùng gửi dữ liệu; chỉ file cuối của lượt báo "Đã chi tiền" lên Chat và ghi nhận sau
//   khi các file kia xong.
// - Danh sách file trên trang tự tải lại nhờ sự kiện PAYMENT_DOCUMENTS_EVENT (sendPaymentDocument phát sau mỗi file).

export interface PaymentUploadTaskOptions {
  requestId: string;
  files: File[];
  kind: PaymentDocumentKind;
  /** Phiên đã mở lúc bấm upload (cùng thứ tự files). */
  sessions: PaymentUploadSession[];
  /** Phí sửa cont (hóa đơn cược cont) — gửi lại khi Thử lại file đầu (vé file đầu mang phí sửa). */
  containerRepairs?: ContainerRepairInput[];
  /** Khoản thuế / lệ phí UNC này trả — mọi file của lượt (cả Thử lại). */
  customsCosts?: string[];
  announceLast?: boolean;
  title: string;
  successMessage?: string;
  /** Câu báo khi Thử lại gặp file trùng tên (đã có trên Drive). */
  duplicateMessage: (names: string[]) => string;
  /** Mỗi file xong: lỗi ghi phí sửa cont (nếu có). */
  onRepairError?: (message: string) => void;
  onSettled?: UploadTaskInput["onSettled"];
}

export function paymentUploadTask(options: PaymentUploadTaskOptions): UploadTaskInput {
  const { requestId, files, kind } = options;
  let firstSessions: PaymentUploadSession[] | null = options.sessions;
  return {
    title: options.title,
    items: files.map((file) => ({ name: file.name, size: file.size })),
    successMessage: options.successMessage,
    onSettled: options.onSettled,
    run: async (indexes, report) => {
      const sessionOf = new Map<number, PaymentUploadSession>();
      if (firstSessions) {
        indexes.forEach((index) => sessionOf.set(index, firstSessions![index]));
        firstSessions = null;
      } else {
        const reopened = await startPaymentDocumentUploads(
          requestId,
          indexes.map((index) => ({ file: files[index], mimeType: getDocumentMimeType(files[index]) })),
          kind,
          indexes.includes(0) ? options.containerRepairs || [] : [],
          options.customsCosts || [],
        );
        if (reopened.duplicates.length) throw new Error(options.duplicateMessage(reopened.duplicates));
        indexes.forEach((index, position) => sessionOf.set(index, reopened.sessions[position]));
      }
      const sendOne = (index: number, announce: boolean, beforeComplete?: Promise<unknown>) => report.limit(async (releaseSlot) => {
        try {
          const uploaded = await sendPaymentDocument(requestId, sessionOf.get(index)!, files[index], {
            announce,
            onProgress: ({ loaded }) => report.progress(index, loaded),
            onBytesUploaded: releaseSlot,
            beforeComplete,
          });
          if (uploaded.containerRepairError) options.onRepairError?.(uploaded.containerRepairError);
          report.done(index);
        } catch (error) {
          report.fail(index, error);
        }
      });
      if (options.announceLast && indexes.length > 1) {
        const last = indexes[indexes.length - 1];
        const others = Promise.all(indexes.slice(0, -1).map((index) => sendOne(index, false)));
        await sendOne(last, true, others);
        await others;
      } else {
        await Promise.all(indexes.map((index) => sendOne(index, true)));
      }
    },
  };
}
