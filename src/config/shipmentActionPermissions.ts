import type { AuthUser } from "@/types/auth";

// Phân quyền theo chức năng, mỗi chức năng một mức: none (không) / view (xem) / edit (sửa, gồm cả tạo mới).
// Quyền thực tế của tài khoản do BE tính (chuẩn của role + tùy chỉnh riêng) và trả về ở đăng nhập và
// GET /api/auth/me; FE chỉ đọc user.permissions, không tự suy quyền từ tên role.
// Danh mục chức năng đồng bộ với PERMISSION_FUNCTIONS trong be/src/config/rbac.js.

export const RBAC_ROLES = ["admin", "it", "logistic", "van_chuyen", "ke_toan"] as const;
export type RbacRole = (typeof RBAC_ROLES)[number];

export const PERMISSION_LEVELS = ["none", "view", "edit"] as const;
export type PermissionLevel = (typeof PERMISSION_LEVELS)[number];

export const PERMISSION_FUNCTIONS = {
  shipments: ["none", "view", "edit"], // Đơn hàng: xem; edit = tạo đơn, sửa chi tiết, upload PI
  shipmentCancel: ["none", "edit"], // Hủy đơn
  documents: ["none", "view", "edit"], // Chứng từ: xem; edit = upload (trừ PI), PASS
  documentArchive: ["none", "edit"], // Lưu trữ hồ sơ đơn đã đủ chứng từ
  documentDelete: ["none", "edit"], // Xoá file chứng từ (thùng rác Drive): không role nào có sẵn, cấp riêng từng tài khoản
  containerTransport: ["none", "view", "edit"], // Vận chuyển / trả container
  tracking: ["none", "view"], // Theo dõi hành trình tàu
  exportShipments: ["none", "view"], // Xuất Excel
  purchaseAmounts: ["none", "view"], // Đơn giá, tổng tiền hàng
  supplierContact: ["none", "view"], // Email, SĐT, địa chỉ nhà cung cấp
  aiChat: ["none", "view"], // Chatbox AI
  // Giữ tên cũ để đọc quyền tùy chỉnh đã lưu; không xuất hiện trong trình quản lý quyền.
  masterData: ["none", "view", "edit"],
  catalogSuppliers: ["none", "view", "edit"],
  catalogCarriers: ["none", "view", "edit"],
  catalogWarehouses: ["none", "view", "edit"],
  catalogCustomers: ["none", "view", "edit"],
  // Danh mục sản phẩm công ty (mã VTF) + lưu ánh xạ mã hàng dùng chung: mọi role chỉ xem, admin bật sửa cho từng người.
  catalogProducts: ["none", "view", "edit"],
  // Mua hàng trong nước (quy trình riêng): role nào cũng không có, admin bật cho từng người phụ trách.
  domesticPurchases: ["none", "view", "edit"],
  // Kho (phiếu nhập / xuất / kiểm kê + tồn kho): không role nào có sẵn — admin gán cho từng thành viên; edit = tạo, sửa, xác nhận, huỷ yêu cầu + upload chứng từ (không còn NSX / HSD).
  warehouse: ["none", "view", "edit"],
  // Bổ sung mã SP / nhà máy của dòng hàng ngay khi lập phiếu nhập (dữ liệu bắt buộc của tem phụ): logistic có sẵn, admin cấp riêng người khác.
  receiptLineFix: ["none", "edit"],
  // In tem phụ: tải file in / In / Tải PDF / Tải SVG + đánh dấu / gỡ "đã in" của hợp đồng. Vận chuyển có sẵn; người khác chỉ xem trước tem.
  auxLabelPrint: ["none", "edit"],
  // Kiểm kê kho (so tồn thực tế BigQuery với thẻ kho app, chốt sinh yêu cầu nhập / xuất điều chỉnh): không role nào có sẵn, admin cấp riêng.
  warehouseStocktake: ["none", "view", "edit"],
  // Bán hàng (demo): xem tồn khả dụng + đơn bán (kể cả giá); edit = tạo / sửa / huỷ đơn, tải hợp đồng, upload hợp đồng ký (tự tạo YCX).
  salesOrders: ["none", "view", "edit"],
  // Tab Biểu mẫu: xem các mẫu chứng từ (dữ liệu mẫu) + tải hợp đồng nguyên tắc theo khách. Chỉ xem — mẫu sửa trong code BE.
  formTemplates: ["none", "view"],
  paymentCategories: ["none", "view", "edit"],
  documentSync: ["none", "view", "edit"], // Đồng bộ chứng từ Drive
  // Xác nhận hợp đồng cũ: view = xem danh sách, mở thư mục backup, xem file; edit = ghi file vào 14 chứng từ bắt buộc + tải file
  // từ máy lên. Không role nào có sẵn — admin cấp riêng.
  legacyContracts: ["none", "view", "edit"],
  email: ["none", "view", "edit"], // Email nhà cung cấp: xem; edit = gửi
  activityLogs: ["none", "view"], // Nhật ký thao tác
  users: ["none", "view", "edit"], // Tài khoản: xem; edit = tạo, sửa, phân quyền, đổi mật khẩu
  userGuide: ["none", "view"], // Hướng dẫn sử dụng
  // Link ngoài hệ thống trong menu Công cụ hỗ trợ: quyền chỉ ẩn/hiện menu.
  marketResearch: ["none", "view"], // Nghiên cứu thị trường
  warehouseSync: ["none", "view"], // Kiểm kho thuê ngoài
  // Đề nghị thanh toán: view = xem đề nghị của mình; edit = tạo, sửa đề nghị của mình.
  paymentRequests: ["none", "view", "edit"],
  paymentRequestsAll: ["none", "view", "edit"], // Đề nghị của mọi người: view = xem; edit = sửa, gửi, hủy
  // Tạo đề nghị thay (ủy quyền): chọn người đứng tên; quản lý đề nghị của mọi người khi chưa duyệt.
  paymentRequestsOnBehalf: ["none", "edit"],
  paymentApprove: ["none", "edit"], // Duyệt / từ chối trên Google Chat
  paymentDocuments: ["none", "edit"], // Upload chứng từ + lưu trữ hồ sơ đề nghị
  containerCosts: ["none", "view", "edit"], // Tab Chi phí của đơn: chi phí container
  costReports: ["none", "view"], // Báo cáo chi phí (menu Báo cáo): mặc định không role nào có, admin cấp riêng
  bankTransactions: ["none", "view", "edit"], // Đối soát tiền chi (Báo cáo > Giao dịch ngân hàng): view xem, edit gắn / gỡ / bỏ qua; admin cấp riêng
  // Tài khoản API (hệ thống khác): view = dùng token Google thay JWT để đọc API GET theo các quyền khác; BE chỉ tính khi cấp riêng (admin cũng không tự có).
  apiTokenAccess: ["none", "view"],
} as const satisfies Record<string, readonly PermissionLevel[]>;

export type PermissionFunction = keyof typeof PERMISSION_FUNCTIONS;
export type PermissionMap = Record<PermissionFunction, PermissionLevel>;

export const PERMISSION_FUNCTION_KEYS = Object.keys(PERMISSION_FUNCTIONS).filter((fn) => fn !== "masterData") as PermissionFunction[];

// Nhóm hiển thị trên màn quản lý tài khoản.
export const PERMISSION_GROUPS: ReadonlyArray<{ key: string; functions: readonly PermissionFunction[] }> = [
  { key: "permissionGroupShipments", functions: ["shipments", "shipmentCancel", "tracking", "exportShipments", "aiChat", "containerCosts", "auxLabelPrint"] },
  { key: "permissionGroupDomestic", functions: ["domesticPurchases"] },
  { key: "permissionGroupSales", functions: ["salesOrders"] },
  { key: "permissionGroupForms", functions: ["formTemplates"] },
  { key: "whMenu", functions: ["warehouse", "receiptLineFix", "warehouseStocktake"] },
  { key: "permissionGroupDocuments", functions: ["documents", "documentArchive", "documentDelete", "containerTransport"] },
  // Khớp các mục có phân quyền của menu "Công cụ hỗ trợ" trên sidebar.
  { key: "supportTools", functions: ["email", "documentSync", "legacyContracts", "marketResearch", "warehouseSync"] },
  { key: "permissionGroupPayments", functions: ["paymentRequests", "paymentRequestsAll", "paymentRequestsOnBehalf", "paymentApprove", "paymentDocuments"] },
  { key: "permissionGroupSensitive", functions: ["purchaseAmounts", "supplierContact"] },
  { key: "permissionGroupCatalogs", functions: ["catalogSuppliers", "catalogCarriers", "catalogWarehouses", "catalogCustomers", "catalogProducts", "paymentCategories"] },
  { key: "reportsMenu", functions: ["costReports", "bankTransactions"] },
  { key: "permissionGroupSystem", functions: ["users", "activityLogs", "userGuide", "apiTokenAccess"] },
];

const LEVEL_RANK: Record<PermissionLevel, number> = { none: 0, view: 1, edit: 2 };

export function normalizeRole(value?: string): string {
  return String(value || "").trim().toLocaleLowerCase("vi");
}

export function isAdminRole(role?: string): boolean {
  return normalizeRole(role) === "admin";
}

export function levelRank(level?: string): number {
  return LEVEL_RANK[level as PermissionLevel] ?? 0;
}

export function isPermissionFunction(value: string): value is PermissionFunction {
  return Object.prototype.hasOwnProperty.call(PERMISSION_FUNCTIONS, value);
}

export function isLevelAllowed(fn: PermissionFunction, level: string): level is PermissionLevel {
  return (PERMISSION_FUNCTIONS[fn] as readonly string[]).includes(level);
}

/** Đọc map { chức năng: mức } từ API: bỏ chức năng lạ và mức không hợp lệ. */
export function normalizePermissionMap(value: unknown): Partial<PermissionMap> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Partial<PermissionMap> = {};
  for (const [fn, raw] of Object.entries(value as Record<string, unknown>)) {
    const level = String(raw ?? "").trim().toLowerCase();
    const permissionKey = fn === "legacyEtaOrders" ? "warehouseSync" : fn;
    if (isPermissionFunction(permissionKey) && isLevelAllowed(permissionKey, level)) {
      if (permissionKey !== "warehouseSync" || fn !== "legacyEtaOrders" || result.warehouseSync === undefined) {
        result[permissionKey] = level;
      }
    }
  }
  return result;
}

/** Chuyển override masterData cũ thành các quyền danh mục riêng khi nạp tài khoản quản lý. */
export function normalizeCustomPermissionMap(value: unknown): Partial<PermissionMap> {
  const result = normalizePermissionMap(value);
  if (result.masterData) {
    for (const fn of ["catalogSuppliers", "catalogCarriers", "catalogWarehouses", "paymentCategories"] as const) {
      if (result[fn] === undefined) result[fn] = result.masterData;
    }
    delete result.masterData;
  }
  return result;
}

export function fullPermissions(): PermissionMap {
  return Object.fromEntries(PERMISSION_FUNCTION_KEYS.map((fn) => {
    const levels = PERMISSION_FUNCTIONS[fn];
    return [fn, levels[levels.length - 1]];
  })) as PermissionMap;
}

/** Quyền đầy đủ cho mọi chức năng (thiếu = none). */
export function completePermissions(value: Partial<PermissionMap> | undefined): PermissionMap {
  return Object.fromEntries(PERMISSION_FUNCTION_KEYS.map((fn) => [fn, value?.[fn] || "none"])) as PermissionMap;
}

/** Quyền thực tế = chuẩn của role, ghi đè bằng tùy chỉnh (giống BE, dùng để xem trước khi sửa quyền). */
export function effectivePermissions(role: string, standard: Partial<PermissionMap> | undefined, custom: Partial<PermissionMap> | undefined): PermissionMap {
  if (isAdminRole(role)) return fullPermissions();
  const base = completePermissions(standard);
  return Object.fromEntries(PERMISSION_FUNCTION_KEYS.map((fn) => [fn, custom?.[fn] || base[fn]])) as PermissionMap;
}

/** Chỉ giữ chức năng khác chuẩn của role (chỉnh về đúng chuẩn thì không còn là tùy chỉnh). */
export function diffFromStandard(standard: Partial<PermissionMap> | undefined, custom: Partial<PermissionMap>): Partial<PermissionMap> {
  const base = completePermissions(standard);
  return Object.fromEntries(
    Object.entries(custom).filter(([fn, level]) => isPermissionFunction(fn) && base[fn] !== level),
  ) as Partial<PermissionMap>;
}

/** Tài khoản có chức năng fn ở mức level trở lên không (edit bao gồm view). Admin luôn có. */
export function hasPermission(user: AuthUser | null, fn: PermissionFunction, level: PermissionLevel = "view"): boolean {
  if (!user) return false;
  if (isAdminRole(user.role)) return true;
  return levelRank(user.permissions?.[fn]) >= levelRank(level);
}

/** PI là chứng từ gốc của đơn nên thuộc quyền sửa Đơn hàng; chứng từ khác thuộc quyền sửa Chứng từ. */
export function canUploadDocumentType(user: AuthUser | null, documentCode: string): boolean {
  return documentCode.trim().toUpperCase() === "PI"
    ? hasPermission(user, "shipments", "edit")
    : hasPermission(user, "documents", "edit");
}
