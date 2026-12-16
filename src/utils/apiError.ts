type ApiPayload = Record<string, unknown>;

/**
 * BE từ chối vì thiếu quyền: quyền đang hiển thị ở FE có thể đã cũ (admin vừa đổi role / quyền).
 * AuthContext nghe sự kiện này để tải lại quyền mới, ẩn các nút không còn dùng được.
 */
export const PERMISSIONS_STALE_EVENT = "xnk:permissions-stale";

export type ApiError = Error & {
  /** HTTP status khi lỗi đến từ response của backend. */
  status?: number;
  code?: string;
  detail?: unknown;
  technicalMessage?: string;
};

export interface ParsedApiResponse {
  data: unknown;
  nonJsonPreview: string;
}

function isRecord(value: unknown): value is ApiPayload {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function parseApiResponse(response: Response): Promise<ParsedApiResponse> {
  const text = await response.text();
  if (!text.trim()) return { data: null, nonJsonPreview: "" };
  try {
    return { data: JSON.parse(text) as unknown, nonJsonPreview: "" };
  } catch {
    return { data: null, nonJsonPreview: text.replace(/\s+/g, " ").trim().slice(0, 180) };
  }
}

export function getApiPayloadMessage(payload: unknown): string {
  if (!isRecord(payload)) return "";
  return String(payload.message ?? payload.error ?? payload.detail ?? "").trim();
}

function getFriendlyMessage(scope: string, status: number, code: string, backendMessage = ""): string {
  if (scope === "Xác thực Google" && (status === 400 || status === 401) && backendMessage) {
    return backendMessage;
  }
  if (scope === "Đăng nhập" && status === 401) {
    return "Tên đăng nhập hoặc mật khẩu không đúng.";
  }
  if (scope === "Xác thực Google" && status === 401) {
    return "Xác thực Google không thành công hoặc phiên xác thực đã hết hạn. Vui lòng đăng nhập lại.";
  }

  switch (code) {
    case "GOOGLE_DRIVE_FOLDER_NOT_FOUND":
      return "Tài khoản Google chưa được cấp quyền truy cập thư mục chứng từ. Vui lòng liên hệ quản trị viên.";
    case "GOOGLE_FILE_UNAVAILABLE":
      return "File không còn tồn tại hoặc không thể truy cập trên Google Drive.";
    case "GOOGLE_FILE_LOCATION_CHANGED":
      return "File đã bị chuyển khỏi thư mục chứng từ. Vui lòng kiểm tra lại trên Google Drive.";
    case "INVALID_FILE_TYPE":
      return "Định dạng file chưa được hỗ trợ. Vui lòng chọn file PDF hoặc định dạng được cho phép.";
    case "INVALID_DOCUMENT_CODE":
      return "Loại chứng từ không hợp lệ. Vui lòng chọn lại chứng từ.";
    case "MISSING_UPLOAD_FIELDS":
      return "Thông tin upload chưa đầy đủ. Vui lòng chọn lại file và thử lại.";
    case "AUTO_SYNC_NOT_CONFIGURED":
      return "Chưa cấu hình tài khoản chạy đồng bộ tự động (khoá AUTO_DOCUMENT_SYNC_USER_ID trong bảng public.env). Vui lòng liên hệ quản trị viên.";
    case "DAILY_JOBS_RUNNING":
      return "Đang có việc tự động chạy (lượt 8h hoặc lượt chạy thử khác), đợi xong rồi bấm lại.";
    case "DAILY_JOBS_INVALID":
      return "Việc tự động không hợp lệ.";
    case "AUTO_SYNC_RUNNING":
      return "Đang có một lượt đồng bộ tự động chạy, vui lòng đợi rồi thử lại.";
    case "SYNC_CANDIDATE_NOT_FOUND":
      return "File không còn trong phiên quét hiện tại. Vui lòng quét lại danh sách.";
    case "INVALID_DOCUMENT_FILE_NAME":
      return "Tên file chưa đúng định dạng. Vui lòng đổi tên file rồi thử lại.";
    case "GOOGLE_DRIVE_AUTH_FAILED":
      return "Tài khoản Google chưa được xác thực hoặc không có quyền truy cập. Vui lòng liên hệ quản trị viên.";
    case "GOOGLE_DRIVE_AUTH_REQUIRED":
      return "Quyền truy cập Google Drive đã hết hạn. Vui lòng đăng nhập lại bằng Google.";
    case "GOOGLE_DRIVE_PERMISSION_DENIED":
      return "Tài khoản Google không có quyền thao tác với thư mục chứng từ. Vui lòng liên hệ quản trị viên.";
    case "GOOGLE_DRIVE_TIMEOUT":
      return "Google Drive phản hồi quá lâu. Vui lòng thử lại sau.";
    case "ORDER_CODE_REQUIRED":
    case "MISSING_ORDER_CODE":
      return "Chưa có mã đơn hàng. Vui lòng kiểm tra lại thông tin đơn hàng.";
    case "RESTORE_FIELDS_REQUIRED":
      return "Chưa đủ thông tin để khôi phục file. Vui lòng thử lại từ danh sách file.";
    case "RENAME_FIELDS_REQUIRED":
      return "Chưa nhập đủ thông tin đổi tên file.";
    case "ORDER_ARCHIVED":
      return "Đơn hàng đã hoàn thành và được lưu trữ, không thể bổ sung thêm file.";
    case "INVALID_DOCUMENT_DELETE":
      return "Thiếu thông tin file cần xoá. Vui lòng mở lại file rồi thử lại.";
    case "DOCUMENT_FILE_NOT_FOUND":
      return "File không còn trong chứng từ của đơn (có thể vừa bị xoá). Vui lòng tải lại trang.";
    case "DOCUMENT_ORDER_ARCHIVED":
      return "Hồ sơ đơn đã lưu trữ, không xoá được file chứng từ.";
    case "DOCUMENT_FILE_NOT_ON_DRIVE":
      return "File không còn trên Google Drive (đã bị xoá hoặc đang nằm trong thùng rác). Hệ thống chưa xoá gì.";
    // Thông báo backend đã kèm tên file/thư mục cụ thể nên giữ nguyên để người dùng biết cần đổi tên gì.
    case "DUPLICATE_FILE_NAME":
      return backendMessage || "Tên file đã tồn tại trong thư mục chứng từ. Vui lòng đổi tên file rồi thử lại.";
    case "MISSING_TRANSPORT_CODE":
      return backendMessage || "Vui lòng chọn số container trước khi upload.";
    case "INVALID_ORDER_CODE":
      return "Mã đơn hàng không hợp lệ.";
    case "INVALID_CONTAINER_FOLDER":
    case "CONTAINER_FOLDER_RENAME_REQUIRED":
      return backendMessage || "Thư mục container không đúng định dạng. Vui lòng kiểm tra lại.";
    case "AI_CHAT_NOT_CONFIGURED":
      return "Chatbox AI chưa được cấu hình. Vui lòng liên hệ quản trị viên.";
    case "AI_CHAT_TIMEOUT":
      return "Chatbox AI phản hồi quá lâu. Vui lòng thử lại.";
    case "AI_CHAT_RATE_LIMITED":
      return "Bạn hỏi quá nhanh hoặc dịch vụ AI đang quá tải. Vui lòng chờ một chút rồi thử lại.";
    case "AI_CHAT_UPSTREAM_ERROR":
    case "AI_CHAT_INVALID_RESPONSE":
    case "AI_CHAT_FAILED":
      return "Chatbox AI tạm thời gặp lỗi. Vui lòng thử lại sau.";
    case "AI_CHAT_QUESTION_REQUIRED":
    case "AI_CHAT_QUESTION_TOO_LONG":
      return backendMessage || "Câu hỏi chưa hợp lệ.";
    case "INVALID_PRESENCE":
      return backendMessage || "Không cập nhật được trạng thái online.";
    case "EMAIL_CONFIG_MISSING":
      return "Chức năng gửi email chưa được cấu hình. Vui lòng liên hệ quản trị viên.";
    case "EMAIL_JOB_RUNNING":
      return "Lượt gửi email trước của bạn chưa xong. Vui lòng chờ gửi xong rồi gửi tiếp.";
    case "EMAIL_JOB_NOT_FOUND":
      return "Không còn thông tin lượt gửi email này (quá 1 giờ hoặc máy chủ vừa khởi động lại). Xem kết quả trong Nhật ký email.";
    case "EMAIL_RECIPIENT_LIMIT":
    case "EMAIL_INVALID_REQUEST":
      return backendMessage || "Danh sách người nhận hoặc nội dung email chưa hợp lệ.";
    case "FILE_TOO_LARGE":
      return backendMessage || "File vượt quá dung lượng cho phép.";
    case "INVALID_FILE_SIZE":
      return "Dung lượng file không hợp lệ. Vui lòng chọn lại file.";
    case "UPLOAD_SESSION_FAILED":
    case "MISSING_UPLOAD_ORIGIN":
      return "Không mở được phiên upload Google Drive. Vui lòng thử lại.";
    case "UPLOAD_TOKEN_INVALID":
      return "Phiên upload đã hết hạn hoặc không hợp lệ. Vui lòng upload lại.";
    case "UPLOAD_FILE_MISMATCH":
      return "File trên Google Drive không khớp với phiên upload. Vui lòng upload lại.";
    case "PERMISSION_DENIED":
      return "Tài khoản không có quyền thực hiện thao tác này. Quyền có thể vừa được thay đổi, giao diện đã cập nhật lại.";
    case "ADMIN_ONLY":
      return backendMessage || "Chỉ tài khoản admin được thực hiện thao tác này.";
    case "SELF_PERMISSION_CHANGE":
      return "Không thể tự đổi role hoặc quyền của chính mình.";
    case "PERMISSION_ESCALATION":
      return backendMessage || "Không thể cấp quyền cao hơn quyền của chính bạn.";
    case "INVALID_PERMISSION":
      return backendMessage || "Quyền chọn chưa hợp lệ. Vui lòng kiểm tra lại.";
    case "INVALID_ROLE":
      return "Role không hợp lệ.";
    case "ACCOUNT_NOT_FOUND":
      return "Tài khoản không còn tồn tại. Vui lòng đăng nhập lại.";
    case "AUTH_LOOKUP_FAILED":
      return "Không kiểm tra được tài khoản đăng nhập. Vui lòng thử lại sau.";
    case "SESSION_REFRESH_DENIED":
      return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
    case "SUPPLIER_CONTACT_INVALID":
      return backendMessage || "Danh sách người liên hệ chưa hợp lệ: mỗi người cần có email đúng định dạng hoặc số điện thoại.";
    // Xác nhận hợp đồng cũ (BE legacyContractService): câu BE đã nêu rõ hợp đồng / thư mục / file.
    case "LEGACY_CONTRACT_REQUIRED":
    case "LEGACY_CONTRACT_NOT_FOUND":
    case "LEGACY_CONTRACT_CANCELLED":
    case "LEGACY_BACKUP_NOT_CONFIGURED":
    case "LEGACY_FOLDER_NOT_FOUND":
    case "LEGACY_FOLDER_TOO_LARGE":
    case "LEGACY_FILES_REQUIRED":
    case "LEGACY_TOO_MANY_FILES":
    case "LEGACY_FILE_INVALID":
    case "LEGACY_FILE_DUPLICATE":
    case "LEGACY_FILE_NOT_IN_FOLDER":
    case "LEGACY_DOCUMENT_DUPLICATE":
    case "LEGACY_DOCUMENT_ALREADY_RECORDED":
    case "LEGACY_DOCUMENT_NOT_REQUIRED":
    case "LEGACY_DOCUMENT_NOT_EDITABLE":
      return backendMessage || "Không xử lý được hợp đồng cũ. Vui lòng mở lại thư mục và thử lại.";
    case "DOMESTIC_PURCHASE_INVALID":
      return backendMessage || "Thông tin đơn mua trong nước chưa hợp lệ. Vui lòng kiểm tra lại.";
    case "DOMESTIC_PURCHASE_DUPLICATE":
      return backendMessage || "Số hợp đồng / PO này đã có trong đơn mua trong nước khác.";
    case "PURCHASE_CONTRACT_CODE_TAKEN":
      return backendMessage || "Số hợp đồng này đã dùng cho loại đơn mua khác (quốc tế / trong nước). Số hợp đồng mua không được trùng giữa hai loại đơn.";
    case "DOMESTIC_PURCHASE_NOT_FOUND":
      return backendMessage || "Không tìm thấy đơn mua trong nước.";
    case "DOMESTIC_PURCHASE_CANCELLED":
      return backendMessage || "Đơn đã huỷ, không thay đổi được.";
    case "DOMESTIC_SUPPLIER_REQUIRED":
      return backendMessage || "Đơn trong nước chỉ chọn nhà cung cấp loại Trong nước (đổi loại ở Danh mục › Nhà cung cấp).";
    case "DOMESTIC_DOCUMENT_NOT_FOUND":
      return backendMessage || "Không tìm thấy chứng từ.";
    case "DOMESTIC_DRIVE_NOT_CONFIGURED":
      return backendMessage || "Chưa cấu hình thư mục Google Drive cho chứng từ mua hàng trong nước. Liên hệ quản trị.";
    case "DOMESTIC_DRIVE_ROOT_DENIED":
      return backendMessage || "Tài khoản Google của bạn chưa có quyền thư mục chứng từ mua hàng trong nước. Liên hệ quản trị.";
    case "WAREHOUSE_DRIVE_ROOT_DENIED":
      return backendMessage || "Tài khoản Google của bạn chưa có quyền thư mục chứng từ kho. Liên hệ quản trị.";
    case "PRODUCT_INVALID":
      return backendMessage || "Thông tin sản phẩm chưa hợp lệ. Vui lòng kiểm tra lại.";
    case "PRODUCT_DUPLICATE":
      return backendMessage || "Mã sản phẩm này đã có trong danh mục.";
    case "PRODUCT_REQUIRED":
      return backendMessage || "Chưa chọn mã sản phẩm công ty.";
    case "PRODUCT_NOT_FOUND":
      return backendMessage || "Không tìm thấy mã sản phẩm. Vui lòng tải lại trang.";
    case "PRODUCT_INACTIVE":
      return backendMessage || "Mã sản phẩm đã ngừng dùng, chọn mã khác.";
    case "PRODUCT_NAME_MISSING":
      return backendMessage || "Mã này chưa có tên kiểm dịch — nhập tên kiểm dịch (ô chọn mã hoặc Danh mục › Sản phẩm) rồi chọn lại.";
    case "PRODUCT_LINE_REQUIRED":
    case "PRODUCT_LINE_NOT_FOUND":
      return backendMessage || "Không tìm thấy dòng hàng (có thể vừa bị xoá). Vui lòng tải lại trang.";
    case "PRODUCT_MEMORY_NOT_FOUND":
      return backendMessage || "Không tìm thấy ghi nhớ cần xoá (có thể đã được xoá). Vui lòng tải lại trang.";
    case "PRODUCT_CODE_INVALID":
      return backendMessage || "Dữ liệu mã sản phẩm không hợp lệ.";
    case "RECEIVING_INVALID":
      return backendMessage || "Thiếu số hợp đồng để in tem phụ.";
    case "RECEIVING_ORDER_CANCELLED":
      return backendMessage || "Đơn đã huỷ, không in tem phụ.";
    case "RECEIVING_LOT_NOT_FOUND":
      return backendMessage || "Đơn chưa có hàng trong container để in tem phụ.";
    case "WAREHOUSE_FORM_INVALID":
      return backendMessage || "Thiếu dữ liệu để in mẫu. Vui lòng kiểm tra lại.";
    case "WAREHOUSE_FILE_REQUIRED":
      return backendMessage || "Thiếu mã file Google Drive cần xoá. Vui lòng tải lại trang.";
    case "ETA_EXPORT_INVALID":
      return backendMessage || "Danh sách đơn xuất ETA không hợp lệ (tối đa 5000 đơn). Hãy lọc bớt rồi xuất lại.";
    case "ETA_EXPORT_FAILED":
      return backendMessage || "Không cập nhật được Google Sheet ETA. Vui lòng thử lại sau.";
    case "TOO_MANY_FILES":
      return backendMessage || "Chọn quá nhiều file trong một lần upload. Hãy chia thành nhiều lần.";
    case "WAREHOUSE_INVALID":
      return backendMessage || "Dữ liệu yêu cầu nhập xuất không hợp lệ. Vui lòng kiểm tra lại.";
    case "WAREHOUSE_SOURCE_NOT_FOUND":
      return backendMessage || "Container / đơn chưa có dòng hàng để nhập kho.";
    case "WAREHOUSE_ORDER_CANCELLED":
      return backendMessage || "Đơn đã huỷ, không nhập kho.";
    case "WAREHOUSE_SLIP_EXISTS":
      return backendMessage || "Container / đơn này đã có yêu cầu nhập. Tải lại để xem.";
    case "WAREHOUSE_SLIP_NOT_FOUND":
      return backendMessage || "Không tìm thấy yêu cầu nhập xuất.";
    case "WAREHOUSE_SLIP_LOCKED":
      return backendMessage || "Yêu cầu đã xác nhận hoặc đã huỷ, không thay đổi được.";
    case "WAREHOUSE_CONFIRM_INVALID":
      return backendMessage || "Yêu cầu còn thiếu thông tin, chưa xác nhận được.";
    case "WAREHOUSE_OVER_RECEIPT":
      return backendMessage || "Số thùng nhập vượt số thùng trên chứng từ.";
    case "WAREHOUSE_LOT_NOT_FOUND":
      return backendMessage || "Không tìm thấy lô hàng.";
    case "WAREHOUSE_LOT_DUPLICATE":
      return backendMessage || "Đã có lô khác cùng SKU, NSX và HSD.";
    case "WAREHOUSE_RECEIVED":
      return backendMessage || "Hàng đã nhập kho (yêu cầu đã xác nhận), không sửa được. Cần sửa thì liên hệ IT.";
    case "WAREHOUSE_LINE_INCOMPLETE":
      return backendMessage || "Có dòng hàng thiếu mã sản phẩm hoặc nhà máy (xuất xứ), chưa lưu được yêu cầu.";
    case "WAREHOUSE_ABBREVIATION_MISSING":
      return backendMessage || "Kho chưa có tên viết tắt (dùng trong mã yêu cầu) — bổ sung ở Danh mục › Kho.";
    case "WAREHOUSE_INSPECTION_CONFLICT":
      return backendMessage || "Số thùng lấy mẫu làm phần phải nhập kho nhỏ hơn số đã nhập / đang chờ nhập.";
    case "WAREHOUSE_SUPPLIER_NOT_FOUND":
      return backendMessage || "Nhà cung cấp không tồn tại.";
    case "WAREHOUSE_PRODUCT_NOT_FOUND":
      return backendMessage || "Mã sản phẩm không có trong danh mục.";
    case "WAREHOUSE_NOT_ALLOCATED":
      return backendMessage || "Mặt hàng nằm ở nhiều container chưa có số kiện. Nhập số kiện của từng container ở tab Chi tiết › Chi tiết hàng theo container trước khi nhập kho.";
    case "WAREHOUSE_SEQUENCE_MISSING":
      return backendMessage || "Hệ thống chưa cấu hình bộ đếm số yêu cầu nhập / xuất. Liên hệ IT.";
    case "WAREHOUSE_CHANGE_UNSUPPORTED":
      return backendMessage || "Không đổi được kho của yêu cầu đã tạo. Huỷ yêu cầu này rồi tạo yêu cầu mới ở kho đúng.";
    case "WAREHOUSE_EMAIL_INVALID":
      return backendMessage || "Địa chỉ email người nhận / CC không hợp lệ.";
    case "GMAIL_AUTH_REQUIRED":
      return backendMessage || "Tài khoản Google chưa cấp quyền gửi Gmail. Đăng xuất rồi đăng nhập lại bằng Google, bấm Cho phép gửi email.";
    case "GMAIL_API_DISABLED":
      return backendMessage || "Gmail API chưa bật cho project Google Cloud. Liên hệ IT.";
    case "GMAIL_SEND_FAILED":
      return backendMessage || "Không gửi được email qua Gmail. Thử lại sau.";
    case "WAREHOUSE_CUSTOMER_NOT_FOUND":
      return backendMessage || "Khách hàng không tồn tại hoặc đã ngừng giao dịch.";
    case "WAREHOUSE_CUSTOMER_DUPLICATE":
      return backendMessage || "Khách hàng đã có trong danh mục.";
    case "WAREHOUSE_DRIVE_CONFIG_MISSING":
      return backendMessage || "Chưa cấu hình thư mục Google Drive lưu chứng từ kho. Liên hệ IT.";
    case "WAREHOUSE_ATTACHMENT_REQUIRED":
      return backendMessage || "Yêu cầu phải có ít nhất một file chứng từ trước khi xác nhận.";
    case "WAREHOUSE_STOCK_NOT_AVAILABLE":
      return backendMessage || "Tồn kho khả dụng đã thay đổi, vui lòng tải lại và chọn lại hàng.";
    case "WAREHOUSE_BUSY":
      return backendMessage || "Có người đang thao tác cùng hàng này — thử lại sau vài giây.";
    case "WAREHOUSE_WAREHOUSE_REQUIRED":
      return backendMessage || "Yêu cầu chưa có tên kho trong danh mục để lưu chứng từ.";
    case "WAREHOUSE_FILE_NOT_FOUND":
      return backendMessage || "Không tìm thấy file chứng từ trong yêu cầu.";
    case "WAREHOUSE_SIGNED_FORM_REQUIRED":
      return backendMessage || "Yêu cầu chưa có phiếu có chữ ký — bấm xác nhận lại để hệ thống tạo phiếu ký.";
    case "WAREHOUSE_SAMPLE_RECORDED":
      return backendMessage || "Đã có phiếu nhập mẫu về công ty — không đổi số thùng lấy mẫu được nữa.";
    case "FORM_TEMPLATE_NOT_FOUND":
      return backendMessage || "Không có biểu mẫu này.";
    case "FORM_TEMPLATE_CUSTOMER_NOT_FOUND":
      return backendMessage || "Không tìm thấy khách hàng.";
    case "SALES_STOCK_SHORT":
      return backendMessage || "Không đủ hàng khả dụng trong kho cho đơn bán — giảm số thùng hoặc chọn lô khác.";
    case "SALES_CONTRACT_SIGNED":
      return backendMessage || "Đơn bán đã có hợp đồng ký — muốn sửa phải xoá file hợp đồng đã ký rồi tạo lại.";
    case "PLATE_LOOKUP_INVALID":
      return backendMessage || "Nhập ít nhất 4 chữ / số của biển số.";
    case "SALES_ORDER_INVALID":
      return backendMessage || "Dữ liệu đơn bán không hợp lệ.";
    case "SALES_ORDER_CANCELLED":
      return backendMessage || "Đơn bán đã huỷ — tải lại trang.";
    case "SALES_ORDER_NOT_FOUND":
      return backendMessage || "Không tìm thấy đơn bán.";
    case "SALES_DOCUMENT_NOT_FOUND":
      return backendMessage || "Không tìm thấy chứng từ của đơn bán — tải lại trang.";
    case "WAREHOUSE_SALES_ISSUE_MANAGED":
      return backendMessage || "Số PO trùng số hợp đồng đơn bán — YCX mới của đơn bán tạo bằng nút Tạo YCX ở màn Bán hàng.";
    case "SALES_SEA_NET_MISSING":
      return backendMessage || "Hàng trong container chưa có NET (khối lượng) — bộ phận XNK bổ sung ở chi tiết đơn nhập rồi mới bán trên biển.";
    case "STOCKTAKE_TRACE_INVALID":
      return backendMessage || "Chọn hai mốc kiểm kê cùng kho: mốc đầu đã chốt, mốc cuối sau mốc đầu.";
    case "SALES_ISSUE_NOT_FOUND":
      return backendMessage || "YCX không thuộc đơn bán này hoặc đã huỷ — tải lại trang.";
    case "FRAMEWORK_CONTRACT_SIGNED":
      return backendMessage || "Số HĐNT này đã có bản ký — điều khoản chỉ xem. Muốn sửa: xoá HĐNT đã ký đó rồi soạn lại.";
    case "SALES_CONTRACT_CLAUSES_INVALID":
      return backendMessage || "Điều khoản đã sửa không hợp lệ hoặc quá dài — bấm Về mẫu gốc rồi sửa lại.";
    case "SALES_HAS_ISSUES":
      return backendMessage || "Đơn bán đã có YCX — bấm \"Huỷ YCX chờ\" rồi mới sửa ngày, khách hàng và dòng hàng.";
    case "SALES_SEA_NO_ISSUE":
      return backendMessage || "Hàng bán trên biển không xuất kho (không có YCX).";
    case "SALES_ALREADY_ISSUED":
      return backendMessage || "Đơn bán đã xuất kho — không thực hiện được.";
    case "SALES_CONTRACT_INCOMPLETE":
      return backendMessage || "Chưa đủ thông tin để tải hợp đồng bán — bổ sung thông tin khách hàng và đơn giá.";
    case "SALES_SEA_UNAVAILABLE":
      return backendMessage || "Hàng trên biển này đã nhập kho hoặc đã nằm trong đơn bán khác.";
    case "SALES_INVOICE_RECIPIENTS_MISSING":
      return backendMessage || "Chưa cấu hình người nhận tin tạo hoá đơn nháp (GOOGLE_CHAT_SALES_INVOICE_USER_IDS).";
    case "SALES_ALREADY_DELIVERED":
      return backendMessage || "Đơn đã xác nhận giao hàng.";
    case "SALES_DELIVERY_NOTE_REQUIRED":
      return backendMessage || "Upload biên bản giao nhận khách đã ký trước khi xác nhận giao hàng thành công.";
    case "SALES_WEIGHT_INVALID":
      return backendMessage || "Số kg cân không hợp lệ — nhập số lớn hơn 0 cho đúng dòng hàng của đơn.";
    case "SALES_WEIGHT_SEA":
      return backendMessage || "Hàng bán trên biển tính theo NET, không nhập số cân.";
    case "SALES_NO_FRAMEWORK":
      return backendMessage || "Khách chưa có hợp đồng nguyên tắc còn hiệu lực tại ngày đơn — chỉ làm được hợp đồng mua bán.";
    case "SALES_FRAMEWORK_REQUIRED":
      return backendMessage || "Chưa chọn HĐNT cho đơn đặt hàng — chọn HĐNT ở bước 1 trước khi soạn.";
    case "SALES_FRAMEWORK_NOT_FOUND":
      return backendMessage || "Không tìm thấy HĐNT này trong danh sách HĐNT của khách.";
    case "SALES_FRAMEWORK_INVALID":
      return backendMessage || "HĐNT đã chọn không còn hiệu lực tại ngày đơn — chọn HĐNT khác hoặc sửa ngày đơn.";
    case "FRAMEWORK_CONTRACT_IN_USE":
      return backendMessage || "HĐNT đang dùng cho đơn đặt hàng — không sửa / xoá được.";
    case "FRAMEWORK_CONTRACT_DUPLICATE":
      return backendMessage || "Khách đã có HĐNT cùng số — nhập số khác.";
    case "SALES_PAPER_KIND_INVALID":
      return backendMessage || "Loại giấy tờ không hợp lệ (hợp đồng mua bán / đơn đặt hàng).";
    case "SALES_NOT_EXPORTED":
      return backendMessage || "Kho chưa xác nhận xuất kho xong — chưa xác nhận giao được.";
    case "SALES_NOT_DELIVERED":
      return backendMessage || "Đơn chưa xác nhận giao hàng thành công.";
    case "SALES_CUSTOMER_NO_EMAIL":
      return backendMessage || "Khách hàng chưa có email.";
    case "WAREHOUSE_SOLD_AT_SEA":
      return backendMessage || "Hàng đã bán trên biển — không nhập kho.";
    case "SALES_CUSTOMER_NOT_FOUND":
      return backendMessage || "Không tìm thấy khách hàng.";
    case "FRAMEWORK_CONTRACT_INVALID":
      return backendMessage || "Thông tin hợp đồng nguyên tắc chưa hợp lệ — kiểm tra số, ngày ký và ngày hết hiệu lực.";
    case "WAREHOUSE_PLATE_REQUIRED":
      return backendMessage || "Nhập biển số xe của chuyến.";
    case "WAREHOUSE_TRIP_INVALID":
      return backendMessage || "Thông tin chuyến xe chưa hợp lệ — kiểm tra lại biển số / nhà xe / tài xế.";
    case "FRAMEWORK_CONTRACT_NOT_FOUND":
      return backendMessage || "Khách hàng chưa có hợp đồng nguyên tắc.";
    case "SALES_ORDER_DUPLICATE":
      return backendMessage || "Số hợp đồng bán đã có ở đơn khác.";
    case "SALES_DRIVE_NOT_CONFIGURED":
      return backendMessage || "Chưa cấu hình thư mục Drive chứng từ bán hàng (GOOGLE_DRIVE_BAN_HANG_ID).";
    case "SALES_DRIVE_ROOT_DENIED":
      return backendMessage || "Tài khoản Google của bạn chưa có quyền thư mục chứng từ bán hàng.";
    case "DOMESTIC_CONTRACT_SIGNED":
      return backendMessage || "Đơn đã có hợp đồng ký — muốn sửa phải xoá file hợp đồng đã ký rồi tạo lại.";
    case "DOMESTIC_CONTRACT_INCOMPLETE":
      return backendMessage || "Chưa đủ thông tin để tải hợp đồng — bổ sung thông tin nhà cung cấp và kg / đơn giá từng dòng hàng.";
    case "STOCKTAKE_INVALID":
      return backendMessage || "Dữ liệu kiểm kê không hợp lệ.";
    case "STOCKTAKE_NOT_FOUND":
      return backendMessage || "Không tìm thấy phiếu kiểm kê.";
    case "STOCKTAKE_LINE_NOT_FOUND":
      return backendMessage || "Dòng kiểm kê không còn trong phiếu — tải lại phiếu.";
    case "STOCKTAKE_KIND_MISMATCH":
      return backendMessage || "Kho này không làm được loại kiểm kê đã chọn (đầu kỳ chỉ cho kho chưa kiểm kê, trong kỳ cho kho đã kiểm kê đầu kỳ).";
    case "STOCKTAKE_OPEN_EXISTS":
      return backendMessage || "Kho đang có phiếu kiểm kê chưa chốt — chốt hoặc huỷ phiếu đó trước.";
    case "STOCKTAKE_LOCKED":
      return backendMessage || "Phiếu kiểm kê đã chốt hoặc đã huỷ, không thay đổi được.";
    case "STOCKTAKE_NOT_COUNTED":
      return backendMessage || "Chưa lấy số từ BigQuery — bấm Lấy số trước.";
    case "STOCKTAKE_FILE_TIME_MISSING":
      return backendMessage || "Dữ liệu BigQuery không có thời điểm file thẻ kho — kiểm tra tên file theo quy ước của tool.";
    case "STOCKTAKE_BIGQUERY_EMPTY":
      return backendMessage || "BigQuery chưa có dữ liệu tồn của kho này — kiểm tra tool nạp thẻ kho.";
    case "STOCKTAKE_BIGQUERY_NOT_CONFIGURED":
      return backendMessage || "Chưa cấu hình key đọc BigQuery (BIGQUERY_SERVICE_ACCOUNT_KEY). Liên hệ IT.";
    case "STOCKTAKE_BIGQUERY_DENIED":
      return backendMessage || "Tài khoản dịch vụ không có quyền đọc BigQuery. Liên hệ IT.";
    case "STOCKTAKE_BIGQUERY_FAILED":
      return backendMessage || "Không đọc được BigQuery — thử lại sau.";
    case "STOCKTAKE_LINES_INCOMPLETE":
      return backendMessage || "Còn dòng kiểm kê chưa đủ thông tin (lý do / ghi chú / mã VTF).";
    case "STOCKTAKE_READ_ONLY":
      return backendMessage || "Phiếu kiểm kê chỉ cho nhập ghi chú — số thực tế lấy từ thẻ kho, sai thì sửa bên tool rồi Lấy lại số.";
    case "STOCKTAKE_ATTACHMENT_REQUIRED":
      return backendMessage || "Phiếu có điều chỉnh tồn — tải biên bản kiểm kê lên trước.";
    case "STOCKTAKE_NEGATIVE_STOCK":
      return backendMessage || "Điều chỉnh làm tồn (đã trừ YCX chờ) âm — xác nhận / huỷ các yêu cầu chờ của lô rồi chốt.";
    case "STOCKTAKE_BOOK_CHANGED":
      return backendMessage || "Số kế toán của phiếu đã thay đổi (yêu cầu chờ vừa được sửa / huỷ) — bấm \"Lấy lại số\" rồi chốt.";
    case "STOCKTAKE_MERGE_INVALID":
      return backendMessage || "Không ghép được dòng này vào lô đã chọn.";
    case "STOCKTAKE_SCHEMA_MISSING":
      return backendMessage || "Hệ thống chưa có bảng kiểm kê. Liên hệ IT.";
    case "STOCKTAKE_FILE_NOT_FOUND":
      return backendMessage || "Không tìm thấy file biên bản trong phiếu kiểm kê.";
    case "WAREHOUSE_SLIP_NOT_CANCELLED":
      return backendMessage || "Chỉ được xoá yêu cầu đã huỷ.";
    case "PRODUCT_ORDER_CANCELLED":
      return backendMessage || "Đơn đã huỷ, không gán mã sản phẩm được.";
    case "PRODUCT_SPEC_IN_USE":
      return backendMessage || "Quy cách đang được dòng hàng dùng, không xoá được.";
    case "FACTORY_INVALID":
      return backendMessage || "Thông tin nhà máy chưa hợp lệ. Vui lòng kiểm tra lại.";
    case "FACTORY_DUPLICATE":
      return backendMessage || "Nhà máy (cùng tên và mã nhà máy) đã có. Chọn nhà máy đó thay vì tạo mới.";
    case "FACTORY_SUPPLIER_NOT_FOUND":
      return backendMessage || "Nhà cung cấp không còn trong danh mục. Vui lòng tải lại trang.";
    case "FACTORY_NOT_FOUND":
      return backendMessage || "Không tìm thấy nhà máy (có thể vừa bị xoá). Tải lại trang rồi chọn lại.";
    case "INVALID_PAYMENT_REQUEST":
    case "INVALID_PAYMENT_CATEGORY":
      return backendMessage || "Dữ liệu đề nghị thanh toán chưa hợp lệ.";
    case "PAYMENT_REQUEST_NOT_FOUND":
      return "Không tìm thấy đề nghị thanh toán (có thể bạn không có quyền xem).";
    case "PAYMENT_REQUEST_FORBIDDEN":
      return backendMessage || "Chỉ người tạo đề nghị hoặc kế toán được thao tác.";
    case "PAYMENT_REQUEST_CANCELLED":
    case "PAYMENT_REQUEST_LOCKED":
    case "PAYMENT_REQUEST_ALREADY_DECIDED":
    case "PAYMENT_REQUEST_NOT_APPROVED":
    case "PAYMENT_REQUEST_NOT_PAID":
    case "PAYMENT_REQUEST_LINK_REQUIRED":
    case "PAYMENT_REQUEST_NOTICE_NOT_ALLOWED":
    // Đề nghị bị sửa trong lúc đang gửi lên Google Chat (thẻ vừa gửi là bản cũ): BE báo gửi lại bản mới nhất.
    case "PAYMENT_REQUEST_CHANGED":
      return backendMessage || "Trạng thái đề nghị đã thay đổi. Vui lòng tải lại.";
    case "PAYMENT_REQUEST_FLOW_CONFIRM_REQUIRED":
      return backendMessage || "Đề nghị luồng cảnh báo: vui lòng xem lại quy chuẩn công ty và xác nhận trước khi gửi.";
    case "PAYMENT_REQUEST_ACCOUNTANT_CONFIRM_ONLY":
      return backendMessage || "Đề nghị luồng đỏ / vàng: chỉ kế toán hoặc admin được xác nhận đầy đủ chứng từ.";
    case "PAYMENT_REQUESTER_NO_CHAT":
      return backendMessage || "Người đề nghị chưa mở chat với app Đề nghị thanh toán trên Google Chat, nên app chưa nhắn riêng được.";
    case "GOOGLE_CHAT_SEND_FAILED":
      return backendMessage || "Không gửi được thông báo vào Google Chat. Vui lòng thử lại.";
    // Hồ sơ đề nghị trên Drive (tài khoản quản lý tạo thư mục + cấp quyền): BE ghi rõ email / biến cấu hình cần sửa.
    case "PAYMENT_DRIVE_SHARE_FAILED":
      return backendMessage || "Chưa cấp được quyền thư mục hồ sơ trên Google Drive. Vui lòng liên hệ quản trị viên.";
    case "PAYMENT_DRIVE_NOT_CONFIGURED":
    case "PAYMENT_DRIVE_ROOT_DENIED":
    case "PAYMENT_DRIVE_MANAGER_DENIED":
    case "PAYMENT_DRIVE_MANAGER_INVALID":
    case "PAYMENT_DRIVE_MANAGER_AUTH_REQUIRED":
    case "PAYMENT_DRIVE_FOLDER_INVALID":
      return backendMessage || "Thư mục hồ sơ đề nghị trên Google Drive chưa được cấu hình đúng. Vui lòng liên hệ quản trị viên.";
    case "PAYMENT_DOCUMENT_NOT_FOUND":
      return "Chứng từ không còn trong hồ sơ đề nghị. Vui lòng tải lại.";
    case "INVALID_FILE_ID":
      return "Mã file chứng từ không hợp lệ.";
    case "PAYMENT_COST_NOT_FOUND":
      return "Không tìm thấy chi phí của bạn (có thể đã bị xóa). Vui lòng tải lại.";
    case "PAYMENT_COST_LOCKED":
      return backendMessage || "Chi phí đã nằm trong đề nghị, không sửa / xóa được.";
    // Đối soát tiền chi (BE bankTransactionService): gắn / gỡ / bỏ qua giao dịch ngân hàng.
    case "BANK_MATCH_AMOUNT":
    case "BANK_MATCH_TAKEN":
    case "BANK_MATCH_REQUEST_STATUS":
    case "BANK_MATCH_CURRENCY":
    case "BANK_TRANSACTION_IGNORED":
    case "BANK_TRANSACTION_LINKED":
    case "INVALID_BANK_MATCH":
    case "INVALID_BANK_IGNORE":
      return backendMessage || "Không cập nhật được đối soát giao dịch. Vui lòng kiểm tra lại.";
    case "BANK_MATCH_NOT_FOUND":
    case "BANK_TRANSACTION_NOT_FOUND":
      return backendMessage || "Không tìm thấy giao dịch, vui lòng tải lại trang.";
    case "PAYMENT_COST_UNAVAILABLE":
      return backendMessage || "Chi phí đã được đưa vào đề nghị khác. Vui lòng tải lại danh sách chi phí.";
    // UNC của đề nghị có khoản thuế nhập khẩu / lệ phí tờ khai: chọn UNC trả cho khoản nào (BE paymentCustomsDocumentService).
    case "PAYMENT_PROOF_COSTS_REQUIRED":
      return backendMessage || "Chọn ủy nhiệm chi này trả cho khoản thuế / lệ phí của hợp đồng nào trước khi upload.";
    case "INVALID_PAYMENT_PROOF_COSTS":
      return backendMessage || "Khoản đã chọn không phải khoản thuế nhập khẩu / lệ phí tờ khai của đề nghị. Vui lòng tải lại trang.";
    // Phí sửa cont nhập khi upload hóa đơn của đề nghị cược cont (BE paymentCostService.planContainerRepairs).
    case "CONTAINER_REPAIR_REQUIRED":
      return backendMessage || "Nhập số tiền hãng tàu hoàn cược của các cont trước khi upload hóa đơn.";
    case "INVALID_CONTAINER_REPAIR":
      return backendMessage || "Số tiền hoàn cược / % VAT của cont chưa hợp lệ.";
    case "CONTAINER_REPAIR_CATEGORY_NOT_FOUND":
      return backendMessage || "Danh mục chi phí chưa có khoản \"Phí sửa cont\" (mã CONT).";
    case "CONTAINER_REPAIR_LOCKED":
      return backendMessage || "Phí sửa cont của cont này đã nằm trong một đề nghị khác.";
    case "PAYMENT_CATEGORY_DUPLICATE":
    case "PAYMENT_CATEGORY_PROTECTED":
    case "PAYMENT_CATEGORY_IN_USE":
      return backendMessage || "Không lưu được khoản phí này. Vui lòng kiểm tra lại.";
    case "PAYMENT_CATEGORY_NOT_FOUND":
      return "Không tìm thấy khoản phí (có thể đã bị đổi). Vui lòng tải lại danh mục.";
    case "ORDER_CANCELLED":
      return backendMessage || "Đơn hàng đã hủy, không thao tác được.";
    case "GOODS_PAYMENT_MISMATCH":
      return backendMessage || "Thanh toán tiền còn lại không được lớn hơn tiền hàng của hợp đồng.";
    case "GOOGLE_CHAT_NOT_CONFIGURED":
      return "Google Chat chưa được cấu hình. Vui lòng liên hệ quản trị viên.";
    case "GOOGLE_CHAT_REQUEST_FAILED":
      return "Không gửi được lên Google Chat. Vui lòng thử lại sau.";
    case "GOOGLE_SHEETS_CONFIG_MISSING":
      return "Google Sheets chưa được cấu hình. Vui lòng liên hệ quản trị viên.";
    // BE ghi kèm email tài khoản ghi sheet (GOOGLE_SHEETS_USER_ID) cần quyền / cần đăng nhập lại.
    case "GOOGLE_SHEETS_PERMISSION_DENIED":
      return backendMessage || "Tài khoản ghi Google Sheets chưa có quyền chỉnh sửa file. Vui lòng liên hệ quản trị viên.";
    case "GOOGLE_SHEETS_ACCOUNT_AUTH_REQUIRED":
      return backendMessage || "Tài khoản ghi Google Sheets cần đăng nhập lại bằng Google. Vui lòng liên hệ quản trị viên.";
    case "GOOGLE_SHEETS_NOT_FOUND":
      return backendMessage || "Không tìm thấy file hoặc trang tính Google Sheet đã cấu hình. Vui lòng liên hệ quản trị viên.";
    case "GOOGLE_SHEETS_API_DISABLED":
      return "Google Sheets API chưa được bật cho ứng dụng. Vui lòng liên hệ quản trị viên.";
    case "GOOGLE_SHEETS_TIMEOUT":
      return "Google Sheets phản hồi quá lâu. Vui lòng thử lại sau.";
    case "GOOGLE_SHEETS_REQUEST_FAILED":
      return "Không ghi được lên Google Sheets. Vui lòng thử lại sau.";
    // Lỗi ràng buộc PostgreSQL từ API bảng nghiệp vụ: BE đã ghi rõ trường + giá trị sai (databaseErrorMessage.js).
    case "23505":
      return backendMessage || "Dữ liệu bị trùng với bản ghi đã có. Vui lòng nhập giá trị khác.";
    case "23503":
      return backendMessage || "Dữ liệu liên kết không hợp lệ (danh mục không có hoặc đang được dùng).";
    case "23502":
      return backendMessage || "Còn trường bắt buộc chưa nhập.";
    case "23514":
    case "22001":
    case "22003":
    case "22P02":
    case "22007":
    case "22008":
      return backendMessage || "Có giá trị chưa đúng định dạng hoặc quá giới hạn. Vui lòng kiểm tra lại.";
    default:
      break;
  }

  if (status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (status === 403) return "Bạn không có quyền thực hiện thao tác này.";
  if (status === 404) return "Không tìm thấy dữ liệu cần xử lý.";
  if (status === 413) return "File quá lớn để gửi lên máy chủ. Vui lòng nén file rồi thử lại.";
  if (status === 409) return "Dữ liệu đã tồn tại hoặc đang được sử dụng. Vui lòng kiểm tra lại.";
  if (status === 422) return "Thông tin chưa đúng định dạng. Vui lòng kiểm tra lại.";
  if (status === 429) return "Bạn thao tác quá nhanh. Vui lòng chờ một chút rồi thử lại.";
  if (status >= 500) {
    if (scope === "Drive") return "Không thể xử lý file trên Google Drive. Vui lòng thử lại hoặc liên hệ quản trị viên.";
    if (scope === "PostgreSQL") return "Không thể tải hoặc cập nhật dữ liệu. Vui lòng thử lại.";
    return "Máy chủ đang gặp sự cố. Vui lòng thử lại sau.";
  }
  return "Không thể hoàn tất yêu cầu. Vui lòng kiểm tra thông tin và thử lại.";
}

export function createHttpApiError(
  scope: string,
  method: string,
  path: string,
  response: Response,
  payload: unknown,
  nonJsonPreview = "",
): ApiError {
  const message = getApiPayloadMessage(payload);
  const detail = message
    || (nonJsonPreview ? `Backend trả dữ liệu không phải JSON: ${nonJsonPreview}` : response.statusText)
    || "Không có nội dung lỗi từ backend";
  const code = isRecord(payload)
    ? String(payload.code ?? payload.errorCode ?? "")
    : "";
  const technicalMessage = `[${scope}] ${method} ${path} thất bại (HTTP ${response.status}): ${detail}`;
  console.error("[Backend API]", {
    scope,
    method,
    path,
    status: response.status,
    code: code || undefined,
    message: detail,
    // Chi tiết lỗi Google Sheets từ BE (action, HTTP, lý do, câu lỗi gốc của Google).
    googleSheets: isRecord(payload) && payload.google_sheets ? payload.google_sheets : undefined,
  });
  if (response.status === 403 && code === "PERMISSION_DENIED" && typeof window !== "undefined") {
    window.dispatchEvent(new Event(PERMISSIONS_STALE_EVENT));
  }
  const error = new Error(getFriendlyMessage(scope, response.status, code, message)) as ApiError;
  error.technicalMessage = technicalMessage;
  error.status = response.status;
  if (isRecord(payload)) {
    if (typeof payload.code === "string") error.code = payload.code;
    else if (typeof payload.errorCode === "string") error.code = payload.errorCode;
    if (payload.google_drive !== undefined) error.detail = payload.google_drive;
  }
  return error;
}

export function createInvalidResponseError(scope: string, method: string, path: string, preview: string): Error {
  const detail = preview ? `Nội dung nhận được: ${preview}` : "Response rỗng";
  const technicalMessage = `[${scope}] ${method} ${path} trả về response không phải JSON. ${detail}`;
  console.error("[Backend API invalid response]", technicalMessage);
  const error = new Error("Máy chủ trả về dữ liệu không hợp lệ. Vui lòng thử lại sau.") as ApiError;
  error.technicalMessage = technicalMessage;
  return error;
}

export function createNetworkApiError(scope: string, method: string, path: string, error: TypeError): Error {
  const technicalMessage = `[${scope}] Không thể kết nối khi gọi ${method} ${path}. Chi tiết: ${error.message}`;
  console.error("[Backend API network]", technicalMessage, error);
  const friendly = new Error("Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.") as ApiError;
  friendly.technicalMessage = technicalMessage;
  return friendly;
}
