# FE XNK — hướng dẫn cho Claude Code

Frontend Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS 4 cho hệ thống quản lý xuất
nhập khẩu. Backend ở repo riêng `../be` (Express + PostgreSQL).

Quy tắc bắt buộc (RBAC UI, dịch, API, trạng thái, phân trang, responsive, kiểm tra): @.claude/docs/frontend-rules.md

Tài liệu tham khảo: `FUNCTIONS_AND_OPERATIONS.md` (kiến trúc), `README.md`. Một số đường dẫn trong
tài liệu có thể chưa kịp cập nhật — luôn đối chiếu code. Hệ thống chỉ có một quy trình đơn hàng (không còn màn
`purchase-process` / `transport-process` / `logistics-process`, không còn role `mua_hang`).

## Lệnh

| Việc | Lệnh |
|---|---|
| Chạy dev | `npm run dev` (gọi BE qua `BE_XNK_API_URL`, mặc định `http://127.0.0.1:5000`) |
| Kiểm tra type | `npx tsc --noEmit --incremental false` |
| Lint | `npm run lint` — hook tự lint file `.ts/.tsx` vừa sửa (chạy nền, chỉ báo khi có lỗi) |
| Test | từng file: `node --test tests/<file>.test.mjs` (truyền cả thư mục `tests/` sẽ lỗi) |
| Build | `npm run build` |
| Rà toàn bộ trước khi xong | `/verify` (mở từ thư mục gốc XNK thì là `fe:verify`) |

## Cấu trúc

- `src/app/(admin)/` — các trang có sidebar; `src/app/(full-width-pages)/(auth)/` — đăng nhập. Nav (`layout/AppSidebar.tsx`):
  dưới 1024px là ngăn kéo; 1024–1679px là thanh rail 90px (nhóm mở menu bật ra); từ 1680px nav đầy đủ như cũ (☰ thu về rail);
  menu khai báo một lần ở mảng `entries`.
- `src/app/api/xnk/[...path]/route.ts` — gateway: mọi request tới BE đi qua đây (`backendApiUrl()`),
  trình duyệt không bao giờ gọi thẳng BE. `src/proxy.ts` là middleware chặn trang khi chưa đăng nhập.
- `src/services/` — toàn bộ lời gọi API (`shipmentApi.ts`, `postgresShipmentApi.ts`, `authApi.ts`...).
  Không gọi `fetch` trong component.
- `src/config/shipmentActionPermissions.ts` — danh mục chức năng (`PERMISSION_FUNCTIONS`, mức `none`/`view`/`edit`,
  đồng bộ với `be/src/config/rbac.js`). Quyền thực tế do BE tính (chuẩn role + tùy chỉnh `users.permissions`) và trả
  về ở đăng nhập và `GET /api/auth/me`; component hỏi quyền bằng `useAuth().can(fn, level)` hoặc
  `hasPermission(user, fn, level)`, **không** kiểm tra tên role. `AuthContext` đọc lại quyền khi tải lại trang,
  khi chuyển trang và khi BE trả 403 `PERMISSION_DENIED`; logo XNK (`ReloadHomeLink`) tải lại trang.
- `src/i18n/translations.js` — chuỗi giao diện, hai ngôn ngữ `vi` và `en`, dùng `t("key", { biến })`.
- `src/utils/apiError.ts` — `getFriendlyMessage` đổi mã lỗi BE thành câu cho người dùng. Mã lỗi BE mới
  phải thêm ở đây, nếu không người dùng chỉ thấy câu chung chung theo HTTP status.
- Đơn hàng là các trang riêng, không dùng modal (bấm ra ngoài / nút Back trình duyệt làm mất form):
  danh sách `/` (`ShipmentDashboard`), chi tiết `/shipments/<mã đơn>?tab=...` (`app/(admin)/shipments/[orderCode]`),
  tạo đơn `/shipments/new`. Đường dẫn lấy từ `utils/shipmentRoutes.ts`. `getCachedShipments()` giữ lần tải danh sách
  gần nhất để chuyển qua lại hiện ngay; bộ lọc / trang / sắp xếp của danh sách lưu sessionStorage.
  Đang sửa / chờ xác nhận OCR / đang upload OCR "Lưu và cập nhật": `hooks/useLeaveGuard` hỏi trước khi rời trang (nút Back
  trình duyệt, link trong app, đóng tab); tự chuyển trang sau khi đã hỏi / đã lưu thì gọi `allowLeave()` trước. Upload
  chạy nền (xem mục chứng từ) không chặn chuyển trang. Mở khung xem file (từ md) thì như modal cũ:
  nền mờ phủ trang, nội dung đơn nổi ở nửa trái, file (trình xem Google Drive) ở nửa phải.
- `src/components/shipment/ShipmentDetailView.tsx` (~3.800 dòng) — chi tiết đơn: chứng từ, OCR (“Lưu và cập nhật”
  hoặc “Chỉ lưu file”), tab Chi tiết nhập tay số kiện / NET / tiền / B/L / container, trả cont. Sửa cục bộ, không tái
  cấu trúc khi không được yêu cầu. Mã vị trí nhật ký vẫn là `ShipmentDetailModal/...` (log cũ dùng mã này).
- Khung xem file (chi tiết đơn, đề nghị thanh toán) dùng `components/common/CachedFilePreview.tsx` (người dùng chốt 30/11/2026): file ảnh có link
  Drive hiện bằng ảnh BE `/api/drive-image` (`services/driveImageApi.ts`, trình duyệt giữ 1 ngày, BE không cache; bấm ảnh để phóng to), lỗi thì quay về
  iframe trình xem Drive; PDF / Office / video là trình xem Drive, hiện "Đang tải" tới khi tải xong (+700 ms) mới hiện — **không còn ảnh trang đầu hiện tạm**
  (người dùng chốt 12/12/2026: ảnh tạm không bôi đen / copy chữ được); file trên máy vẫn iframe. Trang có chứng từ gọi `utils/drivePreconnect.ts` (mở sẵn kết nối tới drive.google.com / gstatic). Giữ sẵn 4 file đã mở (ẩn bằng `invisible`, không `hidden` — trình xem Drive cần đúng khổ) và
  tải trước file trước / sau khi file đang xem xong (`previewKeysToMount`). Gateway giữ Cache-Control của route này (`PRIVATE_IMAGE_ROUTES`).
- Tracking hãng tàu: bấm số B/L / container (`TrackingCodeButton`, link hãng ở `utils/carrierTracking.ts`), không còn tab
  Hành trình. Quyền `tracking`.

## Nghiệp vụ chứng từ (dễ làm sai)

- Danh sách mã chứng từ lặp ở nhiều nơi, phải sửa đồng bộ với BE (`be/src/config/documentStages.js`,
  `googleDrive.js`): `DOCUMENT_CODES` + `DOCUMENT_FIELD_MAP` (`shipmentApi.ts`), `DRIVE_DOCUMENT_FIELD_MAP`
  (`postgresShipmentApi.ts`), `DOCUMENT_DISPLAY_ORDER` / `FLOW_STAGES` (`ShipmentDetailView.tsx`),
  trang `user-guide`.
- Mã `TRA_CONT` ↔ cột DB `tra_cong`. `TRA_CONT` và `INSPECTION` bắt buộc chọn số container (hoặc thư mục
  ảnh đã có với INSPECTION) trước khi upload; file nằm trong thư mục container trên Drive.
- Upload chứng từ **không chặn trùng tên**: BE tự thêm `_1`, `_2`... vào tên lưu trên Drive khi trùng (tên thật trả về ở
  `fileName` của phiên / kết quả upload). Không kiểm tra trùng ở FE, không tự đổi tên hay đánh số file ở FE — quy tắc đặt
  tên nằm ở BE.
- File còn chờ người dùng xác nhận (OCR trong chi tiết đơn, PI khi bấm tạo đơn) dùng `prepareDocumentUpload`: mở phiên và
  gửi trước gần hết file song song với OCR / ghi DB (`preUploadToDriveSession` chừa phần cuối nên Drive chưa tạo file),
  xác nhận thì `uploadDocument(..., { prepared })` chỉ gửi phần cuối + lưu DB; huỷ thì `cancel()`, không có file thừa.
- Upload chứng từ dùng `uploadDocument(input, { onProgress })` trong `shipmentApi.ts`: BE mở phiên upload, trình duyệt gửi
  file thẳng lên Google Drive (`utils/driveResumableUpload.ts`, từng phần 8 MB), BE xác nhận rồi lưu DB. Không gửi file
  base64 qua gateway: gateway chạy trên Vercel, giới hạn 4,5 MB mỗi request. Tối đa 1 GB/file
  (`MAX_DOCUMENT_UPLOAD_BYTES`); file OCR vẫn qua gateway nên tối đa `MAX_OCR_FILE_BYTES` (4 MB).
- **Mọi upload file đều chạy nền** (người dùng chốt 30/11/2026: gửi xong là làm việc khác / sang trang khác, không chờ): chứng từ đơn hàng
  (`enqueueDocumentUpload`), PI lúc tạo đơn, OCR "Lưu và cập nhật" (**ghi số liệu trước**, file gửi nền sau), chứng từ / UNC / hóa đơn / file đính
  kèm lúc tạo đề nghị (`utils/paymentUploadTask.ts`), giấy đề nghị đã ký, chứng từ mua trong nước, chứng từ phiếu kho ("Tạo & xác nhận" xác nhận khi
  mọi file đã lên) — đều qua `useDocumentUploadQueue().enqueueUploadTask(...)` (việc tổng quát: `items`, `run(indexes, report)`, `onSettled`). Bước
  kiểm tra / mở phiên (báo trùng tên) vẫn chạy trước khi trả về. Trang đề nghị tự tải lại danh sách file theo `PAYMENT_DOCUMENTS_EVENT`. Chỉ đóng tab /
  tải lại trang mới dừng (trình duyệt hỏi trước); file nằm trên máy người dùng nên không giao cho BE gửi được. Không chạy nền: OCR phân tích (cần kết
  quả để duyệt), ảnh chữ ký.
- Upload không OCR và OCR "Chỉ lưu file" chạy nền: `useDocumentUploadQueue().enqueueDocumentUpload(...)`
  (`context/DocumentUploadQueueContext.tsx`, provider ở layout admin). Chuyển trang trong app vẫn upload tiếp; đóng tab / tải
  lại thì trình duyệt hỏi trước. Hàng đợi chuẩn bị file (đóng dấu ảnh) → mở phiên cho cả nhóm bằng
  `openDocumentUploadSessions` (một request `startDocumentUploads`) → gửi file + xác nhận, tối đa 4 file cùng lúc cho mọi
  lượt. Thẻ tiến độ (`UploadBatchProgressToast`, nằm trên nút chatbox AI) có Thử lại / Đóng cho lượt có file lỗi. Trang chi
  tiết đơn nhận kết quả qua sự kiện `DOCUMENT_UPLOAD_EVENT` (kể cả khi mở lại đơn sau khi đã rời trang). Nhật ký upload
  ghi trong `onUploaded` của lượt (chạy cả khi đã rời trang). OCR "Lưu và cập nhật" ghi số liệu trước rồi đưa file vào hàng đợi nền.
- Tốc độ upload (người dùng chốt 30/11/2026: **không nén / đổi cỡ / giảm chất lượng ảnh**): file đã lên Drive thì nhả chỗ gửi ngay
  (`createConcurrencyLimit` → `releaseSlot`, `uploadDocument` / `sendPaymentDocument` gọi `onBytesUploaded`), bước BE ghi nhận chạy song song;
  UNC đề nghị: mọi file gửi dữ liệu cùng lúc, chỉ bước ghi nhận của file cuối (báo "Đã chi tiền") chờ các file kia (`beforeComplete`).
- Mỗi lượt upload truyền `batch: createUploadBatch(số file)` để BE gửi **một** thông báo Google Chat cho cả lượt; có file
  lỗi thì gọi `finishDocumentUploadBatch` để gửi phần đã lưu. Upload chứng từ mới phải truyền batch, nếu không BE gom theo
  thời gian chờ.
- Upload PI cần `shipments:edit`, chứng từ khác cần `documents:edit` (`canUploadDocumentType`); tab Chi tiết sửa theo
  `shipments:edit`, hủy đơn theo `shipmentCancel:edit`.
- Tiền hàng theo chức năng `purchaseAmounts`, liên hệ nhà cung cấp theo `supplierContact` (BE cũng ẩn cột khi thiếu quyền).

## Bố cục trang Danh mục (`app/(admin)/master-data/page.tsx`)

- Nhà cung cấp / Nhà máy / Hãng tàu / Kho dùng bố cục như Danh mục › Sản phẩm (người dùng chốt 17/11/2026, `drawerLayout`): bảng toàn chiều
  ngang + nút "+ Thêm …"; bấm dòng (hoặc Sửa) mở bảng sửa bên phải (portal, `z-99999`; điện thoại toàn màn hình) với đủ trường cũ, chân bảng
  Xoá (nếu có) · Huỷ · Lưu; lưu / xoá xong thì đóng. Hộp xác nhận / thông báo / danh sách chọn NCC nổi có z-index cao hơn nên hiện trên bảng sửa.
- Khoản chi (`paymentCategories`) giữ bố cục cũ: danh sách + form cạnh nhau (từ 2xl), màn nhỏ form dưới danh sách.
- Sản phẩm: màn riêng `ProductCatalogManager` (mục "Danh mục sản phẩm" bên dưới).

## Nhà máy (bảng nha_may, nối với nhà cung cấp và dòng item code)

- Nhà máy mỗi dòng một cơ sở: tên · mã nhà máy · quốc gia (= xuất xứ, có thể khác nước NCC), thuộc tối đa một NCC (`id_ncc` trống = độc
  lập, vd chỉ mua qua trader). Không trùng cặp (tên, mã). Quyền `catalogSuppliers`. Quản lý ở hai nơi:
  - **Danh mục › Nhà máy** (`master-data?catalog=factories`, mục sidebar riêng): danh sách mọi nhà máy (lọc quốc gia), form hai cột
    (`twoColumnForm`): Tên + Mã một hàng, Nhà cung cấp + Quốc gia một hàng (trường `supplierRef`: `SupplierPicker` gõ để lọc, xoá trống ô
    = nhà máy độc lập qua `onClear`, không có nút riêng; chọn NCC trước thì quốc gia gợi ý theo nước NCC — chỉ khi ô trống hoặc còn là nước của NCC cũ, đã sửa tay thì giữ); xoá được (BE chặn nhà máy đang dùng ở item code).
  - **Danh mục › Nhà cung cấp**: `components/shipment/SupplierFactoriesEditor.tsx` trong form NCC, mỗi nhà máy một hàng 3 ô Tên · Mã ·
    Quốc gia (khung `@container` hẹp hơn 28rem thì tên một hàng, mã + quốc gia một hàng); hàng cuối nhập đủ 3 ô rồi Thêm (quốc gia
    trống = nước NCC); gõ tên hoặc mã hiện nhà máy đã có để gắn / chuyển về. Ghi khi bấm Lưu bằng `planSupplierFactoryChanges`; bỏ ra =
    thành độc lập, không xoá. Cột "Loại" = `loai_ncc` (`utils/supplierType.ts`): quốc tế / trung gian (trader,
    `isTraderSupplier` trong `utils/factoryCatalog.ts`) / trong nước; danh sách lọc được theo loại. Gửi email hỏi hàng chỉ lấy quốc tế + trung
    gian (`isEmailInquirySupplier`).
- **Mỗi dòng item code một nhà máy** (`id_nha_may`): `components/shipment/FactoryPicker.tsx` là **một hàng** Nhà máy (ô gõ lọc, danh
  sách gắn vào body vì bảng hàng có vùng cuộn ngang) | Mã | Quốc gia (chỉ đọc với nhà máy có sẵn) | ×; nhà máy mới thêm ô nhà cung cấp
  của nhà máy (`SupplierPicker floating`, để trống = độc lập; chọn NCC thì quốc gia đổi theo nước NCC đó khi ô quốc gia trống / vẫn là nước NCC
  trước — `countryForFactoryOwner`, người dùng chốt 25/11/2026: không cứng theo NCC trên PI; đã sửa tay thì giữ); thiếu chỗ thì tự xuống dòng. Tab Chi tiết: Item code + FactoryPicker cùng
  hàng, khi sửa bảng rộng hơn (`md:min-w-[1024px]` — 1280px cũ làm tràn khung ở laptop; hẹp thì ô nhà máy tự xuống dòng, cột Item code ~50%); màn tạo đơn: ô Nhà máy chiếm cả hàng. NCC thật: chỉ nhà máy của họ, một nhà
  máy thì tự điền (`autoFill`); trader: mọi nhà máy. Gõ tên → "+ Nhà máy mới": mã, quốc gia, **nhà cung cấp của nhà máy** (mặc định NCC
  của đơn; trader thì độc lập) → gửi `nha_may_moi` (`factoryChoicePayload`); lưu xong báo theo `nha_may_moi_ket_qua`
  (`factorySaveNotice`: đã thêm vào NCC nào / chưa gắn / dùng lại). Lựa chọn đang sửa giữ ở state `factoryChoices` theo id dòng.
- Summary "Tên nhà máy" / "Mã nhà máy" / "XUẤT XỨ", Excel lấy từ `nha_may` qua `id_nha_may` của các dòng (snapshot có `factories`).
- Hàm thuần ở `utils/factoryCatalog.ts` (test `tests/factoryCatalog.test.mjs`), khớp quy tắc BE `utils/factoryCatalog.js`.

## Menu theo quy trình (người dùng chốt 16/11/2026)

- Menu hai quy trình mua hàng: **Mua hàng quốc tế & vận chuyển** (`importExport`, trang chủ `/` `ShipmentDashboard` + chi tiết đơn
  `/shipments/<mã>`, giữ nguyên như cũ, kể cả cột "Thanh toán QT") và **Mua hàng trong nước** (`/domestic-purchases`). Không có danh sách
  mua hàng quốc tế riêng: người dùng chốt mua hàng quốc tế và vận chuyển là một màn, chỉ tách ở tab chi tiết; không thay đổi nhiều làm mất quen thuộc.
- Trang chi tiết đơn quốc tế: tab **Chi tiết** (`details`) gồm cả nhóm Mua hàng, Chi tiết đơn hàng, Xuất nhập khẩu và hàng trong container
  (người dùng gộp lại như cũ 26/11/2026 — trước đó 16/11/2026 tách Mua hàng / Logistic; link cũ `?tab=xnk` mở tab Chi tiết); tab `return` (vận
  chuyển container) hiện tên **Nhập kho**: Tổng quan | Chứng từ | Chi tiết | Nhập kho | Chi phí. Mã sản phẩm công ty ở bảng dòng hàng của tab
  Chi tiết — mục "Danh mục sản phẩm" dưới đây.
- Danh sách XNK (`ShipmentTable`, bảng + thẻ điện thoại): hợp đồng có hàng bán trên biển có chữ "i" nhỏ cạnh số HĐ (`components/shipment/SeaSaleInfo.tsx`, người dùng chốt 14/12/2026) — bấm xem các đơn bán, mỗi đơn "Đang bán · chờ UNC" / "Đã bán" + số thùng (link sang đơn bán khi có quyền `salesOrders`); dữ liệu `seaSales` của snapshot → `shipment.database.seaSales` (khớp số HĐ UPPER(TRIM)); khung nổi `fixed` theo nút, bấm ngoài / Esc / cuộn thì đóng.
- Trang chủ (`ShipmentMetrics` + dropdown `ShipmentFilters`, người dùng chốt 30/11/2026): 4 ô **Tổng đơn hàng** (mọi đơn, kể cả đã hủy) ·
  **Đang về VN** (`not_arrived`) · **Đã cập cảng** (`arrived`, mặc định khi mở trang / bấm logo) · **Hoàn thành**; đơn hủy chỉ lọc ở dropdown.
  Mốc là đơn đăng ký kiểm dịch DON_KD (`utils/shipmentJourney.ts`, không dựa cột Trạng thái): đơn chưa hủy, chưa hoàn thành — chưa có DON_KD =
  Đang về VN (lên đơn + trên biển), có = Đã cập cảng. Mỗi đơn đúng một ô: Đang về VN + Đã cập cảng + Hoàn thành + hủy = Tổng.

## Tem phụ · mẫu in kho (BE DEPLOY.md 8.28, 8.29)

- **Mọi tab của trang chi tiết đơn nhập thẳng, không có nút Sửa** (người dùng chốt 20/11/2026): Mua hàng (nhóm Mua hàng + bảng Chi tiết đơn hàng
  `PurchaseDetailsTable`), Logistic (nhóm Xuất nhập khẩu, B/L / container `BillContainerEditor`, hàng trong container), Nhập kho (vận chuyển
  container) và Chi phí (`ShipmentCostsTab`). Dùng chung `components/common/UnsavedChangesBar.tsx` (thanh nổi đáy màn hình: chấm vàng + tiêu đề
  + phần đã sửa · Huỷ thay đổi · Lưu thay đổi; `useSaveShortcut` = Ctrl / Cmd + S; `UNSAVED_BAR_SPACER` chừa chỗ cuối trang; điện thoại chừa góc
  phải cho nút chatbox) và `utils/fieldInputClass.ts` (ô nhập: đã sửa chưa lưu viền + nền vàng nhạt, lỗi viền đỏ, chỉ đọc nền xám không viền;
  `FIELD_LABEL`, `CHANGED_DOT` chấm vàng cạnh nhãn). Mua hàng / Logistic: `inlineDirty` (`isPurchaseTableDirty` + `detailFormDirty` +
  `isBillFormsDirty` + `isContainerDetailsDirty`, chỉ so khi form dựng từ đúng lần tải đơn — `formsShipment`), lưu bằng `handleSaveDetails` như cũ.
  Nhập kho: `returnChangedKeys` (`RETURN_EDIT_KEYS` so với container đang chọn), lưu bằng `handleSaveReturn`; còn thay đổi thì không đổi container
  được. Chi phí: `dirtyKeys` trong tab, báo trang cha qua `onDirtyChange` (chuyển tab khác thì hỏi trước — chuyển là mất phần đang nhập). Mọi thay
  đổi chưa lưu chặn rời trang (`hasUnsavedWork`) / hoãn tải lại sau upload nền. Dòng chưa có item code có ô trống dựng sẵn (`withItemPlaceholders`);
  nhà máy chỉ tự điền cho dòng mới; còn thay đổi chưa lưu thì ô mã SP khoá (chọn mã tải lại đơn). `isDetailsEditing` / `isReturnEditing` /
  `editingActions` còn trong code nhưng không còn nút bật.
- **Nút "Tem phụ"** (`components/warehouse/AuxLabelButton.tsx`, `services/receivingApi.ts`) ở đầu tab "Nhập kho" của đơn quốc tế: tem cả đơn
  **lấy thẳng từ hàng trong container của đơn** (người dùng chốt 25/11/2026: không cần tạo yêu cầu nhập kho; đơn chưa có hàng trong container →
  BE báo hướng dẫn). Tab mới (`utils/openHtmlTab.ts`):
  mỗi dòng một tem 50 × 40 mm (trang tem do BE dựng — bố cục / tự căn: BE `warehouseFormService.js` mục "Tem phụ"); Tải SVG vector (cho tiệm in)
  / In / Tải PDF trên trang tem. **In nhiều hợp đồng một lần**: nút "In tem phụ nhiều HĐ" ở trang chủ (`components/warehouse/BulkLabelButton.tsx`, hàm thuần `utils/bulkLabels.ts` — hộp chọn đơn **chưa hoàn thành, đủ điều kiện in tem** (danh sách đã tải ∩ BE `GET /api/kho/tem-phu/du-dieu-kien` — `getLabelEligibility` / `applyLabelEligibility`; đơn còn thiếu dữ liệu chỉ hiện số lượng + lý do trong mục thu gọn); BE DEPLOY.md 8.68 / 8.69). Hộp hai bên: trái 3 tab **In tem** · **Đã in** (`mua_hang.ngay_in_tem`, gỡ khi bấm nhầm) · **Chưa đủ dữ liệu** (`splitLabelTabs`), phải là iframe trang tem chỉ xem (`fetchLabelsHtml(..., { preview: true })`); "Tải file in" gọi `LABEL_PDF(null)` trong iframe rồi `setLabelsPrinted`. Tải / gỡ cần quyền **`auxLabelPrint`** (In tem phụ — vận chuyển có sẵn), người khác chỉ xem (BE dựng trang tem không nút). Nút Tem phụ của đơn: người có quyền bấm In / PDF / SVG lần đầu → trang tem gọi `window.XNK_ON_PRINT` (gắn qua `openHtmlTab(..., onOpened)`) → đánh dấu đã in. Tem không in ngày (ghi "xem trên bao bì"); yêu cầu nhập không có ô NSX / HSD (kho làm). Đơn trong nước không có tem phụ.
- **Công cụ hỗ trợ › Chạy thử việc tự động** (`app/(admin)/auto-jobs/page.tsx`, `services/dailyJobApi.ts`, người dùng chốt 27/11/2026; mục "Chuyển dữ liệu (chạy một lần)"
  có việc `driveFolders` — chuyển thư mục Drive cũ sang cấu trúc mới, BE DEPLOY.md 8.63): trang test, **chỉ
  tài khoản `user.id === 1`** thấy menu / mở được (BE cũng chặn) — mỗi việc lượt 8h một nút + chạy cả lượt, BE chạy nền, trang hỏi tiến độ 2 giây / lần.
  Sheet ETA / Eir-Logs không thuộc lượt 8h (người dùng chốt 30/11/2026: BE đồng bộ sheet nền mỗi khi DB đổi — BE DEPLOY.md 8.39; lưu vận chuyển không còn `sheet_sync`); mục riêng **Xuất Google Sheet** có 2 nút bấm tay `eta` / `eirLogs` (người dùng chốt 04/12/2026): ghi đè cột của hệ thống bằng dữ liệu mới nhất, thêm dòng mới, cột người dùng tự thêm giữ nguyên (ETA nhận cột theo tên dòng 2, không xoá dòng; Eir-Logs làm mới toàn bộ, dùng khi triển khai lần đầu —
  chỉ cột A–J, chỉ container có ngày vận chuyển, xoá dòng của hệ thống chưa có ngày, xếp cả sheet theo ngày, đánh lại STT; sửa từng đơn thì BE chỉ sửa
  đúng dòng của đơn đó); "Chạy cả lượt 8h" không gồm hai việc này.
- Menu **Kho** là một mục, bấm vào thẳng `/warehouse-slips` (Yêu cầu nhập xuất + tồn kho). Đã bỏ trang Kho › Mẫu biểu kho (người dùng chốt 30/11/2026).

## Kho: phiếu nhập 2 bước + tồn kho (BE DEPLOY.md 8.29)

- `components/warehouse/ReceiptSlipDrawer.tsx` — bảng trượt phiếu nhập: mở theo nguồn (container / đơn trong nước: tiến độ từng dòng đã nhập ·
  đang chờ · còn lại, các phiếu đã có, tạo phiếu cho phần còn lại — nhập từng đợt được) hoặc theo số phiếu. **Không nhập NSX / HSD** (người dùng chốt 25/11/2026: kho làm); Lưu phiếu →
  Xác nhận / Huỷ / In phiếu 01-VT / In tem phụ. Đã xác nhận / huỷ → chỉ đọc. Luồng gọn (người dùng chốt 20/11/2026, một yêu cầu = một container / một đơn): mở theo nguồn thì hiện **danh sách yêu cầu** của container / đơn
  (tiến độ chứng từ · đã nhập · đang chờ · còn lại + từng yêu cầu) và nút "＋ Tạo yêu cầu mới" (khoá khi đã nhập đủ) — không tự mở form / yêu cầu;
  xem / tạo có link "‹ Danh sách yêu cầu của …" để quay về. Tạo mới: số thùng = còn lại, kho gợi ý. **3 node trạng thái bấm được** (người dùng chốt 09/12/2026, YCN + YCX; component chung `components/common/ProcessSteps.tsx` — `ProcessRail` dọc / `ProcessBar` ngang, dùng cả
  ở form tạo YCX `IssueSlipDrawer` (① đang làm, ② ③ khoá tới khi tạo xong) và quy trình bán hàng `SalesPipeline` (`variant="rail"` từ lg bên trái `SalesStagePanel`; truyền cả `detail` — mỗi node có dòng trạng thái +
  tóm tắt `nodeSummary` (số YCX, đã gửi email kho x/y, đã xuất x/y, giờ giao, biên bản / hoá đơn…), node cần làm nhãn "Cần làm", dưới panel nút "Tiếp: …" `nextStage`;
  trang tạo đơn `/sales/new` cũng có thanh node `SalesDraftPipeline` — giỏ hàng đang làm, các bước sau khoá "Làm sau khi tạo đơn", danh sách node `draftPipelineNodes` phải khớp BE); đổi kiểu node thì sửa ở đó; xong xanh lá · đang cần làm xanh dương · chưa tới xám, node đang xem viền đậm; **từ lg là thanh tiến trình dọc bên trái** — vòng số nối đường dọc, trạng thái + tóm tắt từng node (kho · biển số · số dòng / giờ gửi email · người gửi / số file · lúc xác nhận), thanh x/3; bấm node nào nội dung bên phải đổi theo; dưới lg là thanh ngang ở đầu bảng): ① Tạo yêu cầu (kho · xe · dòng hàng) → ② Gửi email kho
  (`SlipEmailDialog inline` soạn ngay trong node, gửi xong tự sang ③) → ③ File xác nhận (ô lớn chọn / kéo thả, có file là hoàn thành); mở yêu cầu tự tới node cần làm
  (chưa gửi email → ②, đã gửi / đã xong → ③), chân bảng có "Tiếp: …" (**email kho là một bước** — người dùng chốt 09/12/2026: đã hoàn thành mà chưa gửi → ② đỏ "Còn thiếu", vẫn tính x/y,
  chân bảng "✉ Gửi email kho (còn thiếu)"; yêu cầu hệ thống mã `-KHAC-` (điều chỉnh kiểm kê / mẫu) không gửi email kho — **bỏ hẳn node ②**, chỉ 2 node Tạo yêu cầu → File xác nhận (người dùng chốt 10/12/2026; `needsWarehouseEmail`); danh sách Kho + đầu bảng có nhãn
  vàng "✉ Chưa gửi email" (`EmailSentBadge code status`); đã đủ thì chân bảng chỉ "Xem file xác nhận ›"). Đầu bảng: nhãn Kho · NCC / Khách · HĐ · Cont (từ dòng hàng); ghi chú **không** tự điền tên container (người dùng chốt 09/12/2026); đầu Dòng hàng có thanh %
  so với chứng từ; cuối bảng khối "Lịch sử yêu cầu" (tạo · sửa · gửi email kho · xác nhận / huỷ); đang tạo chỉ có ① (chọn file sau khi tạo); phiếu mẫu / đã huỷ không có node (hiện mọi mục như cũ). Bảng từ `md`, thẻ ở điện thoại. `ReceiptSlipButton.tsx` — nút
  "Phiếu nhập kho" ở tab Nhập kho (container đang chọn, cạnh Tem phụ) và đầu chi tiết đơn trong nước.
- Trang **Kho › Yêu cầu nhập xuất** (`/warehouse-slips`, người dùng chốt 21/11/2026): 3 tab **Yêu cầu xuất** (mặc định) · **Yêu cầu nhập** · **Tồn kho**
  (`?tab=xuat|nhap|ton`; không còn mục menu Kho › Tồn kho riêng — người dùng chốt 21/11/2026; `/warehouse-stock` chuyển hướng về `?tab=ton`). Cột **Thời gian** của danh sách yêu cầu ghi hai mốc: Tạo + Hoàn thành (= lúc xác nhận, chỉ yêu cầu đã xác nhận; thẻ điện thoại hai dòng). Bộ lọc yêu cầu một dòng từ `md` (ô tìm kiếm co giãn +
  trạng thái / kho / thời gian). Tab Tồn kho = `components/warehouse/WarehouseStockView.tsx` — **chỉ xem** (người dùng chốt 21/11/2026: không sửa gì, không gợi ý hàng cần
  ưu tiên bán / nhãn / màu cảnh báo). Số tổng (tồn kho đã trừ YCX · chờ xuất · số mặt hàng) → nút **Xem theo**, hai cách **cùng một kiểu bảng** (cột **STT** đầu, đường kẻ dòng đậm, tên hàng chữ đậm vừa)
  (`ProductTable` dùng chung): **Sản phẩm** (mặc định; Mặt hàng tồn kho · **Hàng trong kho** = chữ thường, mỗi kho một dòng "Tên kho 920 thùng · 21.883 kg" (không khung) · **Tồn kho (đã trừ YCX)** = khả dụng: tồn − hàng trên YCX chờ xác nhận, **tính cả lô hết hạn** (người dùng chốt: hàng hết date người bán tự lên YCX xuất tiêu huỷ, không loại khỏi tồn); một cột duy nhất, không còn Tổng tồn / Có thể bán (người dùng chốt 21/11/2026) · **Chờ xuất** (kèm mã các yêu cầu xuất đang giữ hàng, xếp dọc dạng link chữ nhỏ, cột rộng cố định — `phieu_cho_xuat`, bấm mở `ReceiptSlipDrawer` ngay trong tab, đóng xong đọc lại tồn; giống "Đã nằm trong đề nghị" ở tab Chi phí)) | **Kho** (mỗi dòng một kho: số mặt hàng · tồn kho (đã trừ YCX) · chờ xuất; bấm dòng mở bảng sản phẩm của kho). Bấm
  sản phẩm mở danh sách lô (kho, HĐ · container, tồn kho đã trừ YCX / chờ xuất). Yêu cầu nhập không nhập NSX / HSD (người dùng chốt 25/11/2026:
  kho làm) — HSD / NSX lấy từ kiểm kê, xem dưới (10/12/2026). **Mọi số thùng kèm số kg cùng một dòng** "920 thùng · 21.883 kg" (`QtyCell`, ô hẹp thì kg tự xuống dòng; người dùng chốt 30/11/2026). Ô lọc chỉ có: tìm kiếm · kho (chỉ kho có hàng trong danh
  sách tồn) · hàng hoá (mã công ty — tên tiếng Việt). Sắp xếp theo mã SP. Làm mới + Tải Excel 2 sheet (`services/stockExcelExport.ts`); điện thoại là thẻ;
  **HSD / NSX kho báo** (người dùng chốt 10/12/2026, BE DEPLOY.md 8.94 — `han_dung` lấy từ kiểm kê, không nhập tay; hàm thuần `utils/lotExpiry.ts`, test `tests/lotExpiry.test.mjs`):
  danh sách lô + Excel sheet lô có cột "HSD / NSX" — mỗi HSD một dòng "600 thùng : NSX 01/06/2025 · HSD 31/05/2027". **Số thùng luôn theo hệ thống** (người dùng chốt: số app là
  chuẩn, BigQuery chỉ cho date): nhiều HSD thì `lotDateLines` chia số hệ thống theo số kho báo (xuất bớt trừ HSD gần trước, nhập thêm → "chưa có date"), tổng = số hệ thống;
  Bán hàng › Hàng trong kho = **`SalesStockBrowser`** — **từ 14/12/2026 theo bản vẽ S1 gọn** (chữ chính 14px / phụ 12px xám; bỏ 3 ô số tổng → một dòng "n loại · n thùng · n kho" dưới ô tìm; nhóm là chữ xám, không chip; bảng lô: tick · Sản phẩm · Kho · HĐ (dưới là cont) · Date · Khả dụng (thùng) = "khả dụng / PKL − mẫu" + chữ "i" nhỏ khi có chờ xuất + thanh tiến trình mảnh khả dụng so với PKL − mẫu (`AvailableCell`; ô tick 16px); SKU chỉ ở title dòng). Mô tả bản trước (BE DEPLOY.md 8.101 → 8.102, người dùng chốt 11/12/2026): 3 ô số tổng · MỘT ô nhập tên sản phẩm · bên trái (1/3, `lg:flex-[1]`) danh sách loại sản phẩm **không ô tick** (tên · nhóm `nhom_san_pham` · số thùng · "✓ n lô đã chọn")
  · bấm loại → chi tiết bên phải (2/3; màn hẹp xuống dưới + cuộn tới): đầu gọn (tên + nhóm · "Date gần nhất" · Hàng khả dụng + từng kho một dòng) + **bảng lô** (từ md; điện thoại thẻ): tick · SKU · Kho · Tên sản phẩm · Date (`LotDateInfo`, "còn x tháng" đậm) · **Hàng khả dụng / cont** (MỘT cột — người dùng chốt 11/12/2026: "khả dụng / PKL thùng" + nút "i" chỉ khi có chờ xuất, dưới là thanh xanh khả dụng so với PKL − mẫu; `ContBar`; không có PKL thì chỉ số)
  — "i" mở số thùng chờ xuất + YCX · khách. Tick lô ở nhiều loại (`selected` = lotKey, giữ khi đổi loại);
  nút "Tạo đơn hàng bán" ở **thanh đáy** của trang (`sales/page.tsx`: "Đã chọn n lô · các loại") → `/sales/new?chon=` (giỏ hàng xếp theo loại như cũ).
  **Giỏ hàng node 0 (hàng trong kho) là BẢNG chèn dòng như Word** (`components/sales/SalesCartTable.tsx`, người dùng duyệt bản vẽ 11/12/2026): STT · Loại sản phẩm · Hợp đồng / lô (kho · HĐ · cont · "còn x tháng" đậm) · Tồn lô · Đơn giá · ×;
  rê chuột vào dòng → ⊕ mép trái chèn dòng trống ngay dưới (màn cảm ứng hiện sẵn), "+ Thêm dòng" cuối bảng; dòng trống (chỉ ở state màn, chưa vào bản nháp) chọn loại → lô gợi ý `suggestLot`, đơn giá theo dòng trên nếu cùng loại; dòng liền sau cùng loại ghi "↳ cùng loại";
  khung thẻ cha < `@3xl` thì mỗi dòng một thẻ. Không còn hộp "Thêm hàng từ kho" / "+ Thêm lô" (đã xoá `SalesStockPicker`); hàng trên biển giữ danh sách + "Thêm hàng trên biển". Trước đó: Bán hàng › Hàng trong kho (`SalesStockPicker`, BE DEPLOY.md 8.100 — người dùng chốt 10/12/2026: sale chỉ nhìn sản phẩm, chốt được khách mới chọn HĐ / lô): mỗi Loại sản phẩm
  (`loai_san_pham` = danh mục name_vn) một dòng ô tick · tên · tồn khả dụng; `?loai=` → giỏ hàng (`SalesCartForm`) xếp theo loại, mỗi dòng chọn HĐ / lô (gợi ý `suggestLot` — HSD gần nhất), "+ Thêm lô".
  Ô chọn lô ở giỏ hàng ghi "còn x tháng" theo HSD gần nhất của lô (giỏ hàng **không** hiện thêm dòng date — người dùng chốt 11/12/2026; date nằm ở chi tiết `SalesStockBrowser`:
  dưới tên sản phẩm "Date gần nhất: SX 06/2025 · **còn 19 tháng**", không còn 3 ô Số kho / Số hợp đồng / HSD gần nhất; date từng lô dùng `components/sales/LotDateInfo.tsx`); tab này không còn bảng lô / cột "Số thùng : Date";
  bộ lọc giữ trong sessionStorage.
  Tồn kho (đã trừ YCX) tính cả lô hết hạn. HSD / NSX chỉ là thông tin kho báo, không lọc / cảnh báo). API `services/warehouseApi.ts` (BE `/api/kho`). Quyền `warehouse`
  (nhóm `whMenu`; không role nào có sẵn, admin gán từng người). Phiếu đã xác nhận không sửa trên app (BE 409 `WAREHOUSE_RECEIVED` khi sửa dòng
  hàng / đổi mã SP / huỷ đơn đã nhập kho).
- BE DEPLOY.md 8.33: node ② "Gửi email kho" của bảng trượt yêu cầu (chưa huỷ, quyền sửa Kho; hộp soạn nhúng `inline`, không còn nút ở chân bảng) → `SlipEmailDialog.tsx` (gửi từ Gmail của người đăng nhập qua BE Gmail API; gửi tới = email kho, không CC; tiêu đề
  tách phần đầu in đậm; nội dung soạn sẵn sửa trực tiếp (contentEditable, BE lọc HTML); báo quyền Gmail khi mở + lỗi gửi kèm mã; `previewSlipEmail` / `sendSlipEmail`). Đã gửi → nhãn `EmailSentBadge` "✉ Đã gửi email" ở danh sách + đầu bảng trượt, nút thành "Gửi lại email kho" (BE DEPLOY.md 8.81).
  Yêu cầu đã tạo không đổi kho được (ô Kho khoá; BE 409 `WAREHOUSE_CHANGE_UNSUPPORTED`).
- BE DEPLOY.md 8.77 (người dùng chốt 08/12/2026 — thay 8.55 / 8.42): **không có danh mục nhà xe** (đã bỏ Danh mục › Đơn vị vận chuyển, `TransportUnitSelect`).
  Chuyến xe của YCN / YCX / bước YCX đơn bán = một cột JSON `thong_tin_xe` `{ bien_so, nha_xe, ten_tai_xe, so_dien_thoai, ghi_chu }`, dùng chung
  `components/warehouse/VehicleFields.tsx` (hàng chính [`lead`] · Biển số **bắt buộc** · Nhà xe + "＋ Thông tin tài xế (nếu có)" **thu gọn** = Tên · SĐT · Ghi chú, đã có dữ liệu thì hiện tóm tắt trên dòng thu gọn —
  người dùng chốt 09/12/2026; tự bố cục bằng `@container`; chỉ xem = [lead] · Biển số · Nhà xe + một dòng tài xế. Node ① của YCN / YCX: MỘT khối "Kho & xe vận chuyển"
  (lead = Kho; YCX thêm Khách · Số PO chỉ xem) + ghi chú, rồi Dòng hàng; chân bảng lúc tạo có tổng + "Còn thiếu: …". Form tạo YCX: lead = Khách hàng, rồi Số PO · Ghi chú; hàm thuần `utils/vehicleTrip.ts`, test `tests/vehicleTrip.test.mjs`).
  Một yêu cầu một xe; đổi xe = ghi đè (BE ghi nhật ký xe cũ → mới). **Chỉ gợi ý từ dữ liệu cũ, không tự điền** (người dùng chốt 08/12/2026; `useTripSuggestions` → `getTripSuggestions`,
  BE `/api/kho/goi-y-xe`, giữ 5 phút, xoá sau khi lưu yêu cầu): ô biển số `PlateSuggestInput` (danh sách nổi gắn body — bấm / Enter chọn một xe mới điền biển + nhà xe +
  tài xế + SĐT, gõ tay chỉ đổi biển), ô nhà xe / tài xế / SĐT gợi ý giá trị đã dùng (datalist). YCN mới để trống chuyến xe; xe của vận chuyển container chỉ đứng đầu gợi ý
  (`firstVehicle` = `source.thong_tin_xe`). Trong form `ReceiptSlipDrawer` chuyến xe nằm ở `header.trip` (không trộn với ghi chú phiếu).
  Tab Nhập kho (vận chuyển container, BE DEPLOY.md 8.78) **chỉ còn chặng container để đối soát chi phí**: Ngày · Nơi lấy cont · Nơi hạ rỗng · Ghi chú (không còn nhà xe /
  tài xế / biển số / kho); nhóm 01 "Xe / kho theo yêu cầu nhập kho" chỉ xem (`ContainerSlipTrips`, từ `phieu[].thong_tin_xe` của nguồn YCN, cần quyền Kho); nơi lấy cont / trả rỗng
  gợi ý từ dữ liệu đã nhập (`utils/transportSuggestions.ts`). **Tra biển số xe** (`PlateLookup.tsx`, `services/plateLookupApi.ts` — BE `/api/kho/tra-bien-so`): nút ở đầu
  trang Kho › Yêu cầu nhập xuất (quyền `warehouse`).
- BE DEPLOY.md 8.45 (người dùng chốt 01–03/12/2026): tab **Kiểm kê** (`?tab=kiem_ke`, quyền riêng `warehouseStocktake` — nhóm `whMenu`; người chỉ có quyền
  này vẫn vào trang, chỉ thấy tab này; menu Kho hiện khi có `warehouse` hoặc `warehouseStocktake`). **Giao diện gọn** (người dùng chốt 03/12/2026: ít nút, không phức
  tạp): `components/warehouse/StocktakeView.tsx` — danh sách 5 cột (Phiếu · Kho · Mốc · Lệch · Trạng thái) (lọc kho / trạng thái / **tháng** — `thang` YYYY-MM theo mốc, BE DEPLOY.md 8.73) + hộp Tạo lệnh (mỗi kho một dòng: ô chọn, tên, giờ thẻ kho
  trên BigQuery — chưa có / cũ hơn 1 ngày tô vàng, kho đang kiểm khoá; `getStocktakeSources`); BE tạo xong **lấy số luôn** (không còn bước bấm Lấy số riêng).
  **Xem theo Kho | Sản phẩm** (người dùng chốt 10/12/2026, BE DEPLOY.md 8.99): Kho = danh sách phiếu như cũ; Sản phẩm = `StocktakeProductView` — chọn NGÀY kiểm kê (các kho
  tạo lệnh cùng đợt), mỗi mặt hàng một dòng cộng mọi kho (kế toán / thực tế / lệch + số lô lệch), bấm đổ ra từng lô trên một dòng "HĐ · cont · kho (mã phiếu)" — không tách dòng kho riêng (ghi chú chỉ xem); bấm mã phiếu về Kho và mở phiếu. Ô số tổng đầu là "Danh sách kho kiểm: n" — bấm mới mở danh sách phiếu từng kho (giờ mốc / đầu kỳ / trạng thái / chưa lấy số), không liệt kê thẳng; ô chọn ngày ghi "x/y kho đã chốt".
  **Hai cách xem đồng bộ dữ liệu**: mô tả dòng dùng chung `utils/stocktakeLine.lineParts` (mã · quy cách · HĐ · cont, title SKU — test `tests/stocktakeLine.test.mjs`); mốc các kho lệch > 1 giờ thì cảnh báo (`markSpread`), mỗi dòng lô ghi giờ mốc của kho.
  **Biên bản ký** (BE DEPLOY.md 8.97): chốt xong chạy nền `saveSignedStocktakeReport` (PDF biên bản có chữ ký → file của phiếu → chép sang YCN / YCX) rồi mới
  `saveSignedSlipPdf` cho YCN / YCX; phiếu đã chốt thiếu biên bản ký có nút "Tạo biên bản có chữ ký" (`hasSignedReport`).
  **Hai nút** (người dùng chốt 10/12/2026, BE DEPLOY.md 8.96): "Kiểm kê đầu kỳ" (chỉ kho chưa có phiếu chốt — `lan_chot_truoc` trống) / "Kiểm kê trong kỳ" (kho đã chốt);
  hộp tạo lệnh khoá kho không hợp loại kèm lý do, gửi `loai`. Đầu kỳ xong ở mọi kho thì người dùng tự xoá nút đầu kỳ (ghi chú tại chỗ trong `StocktakeView`).
  `StocktakeDrawer.tsx` (bấm dòng ở danh sách → **mở ngay dưới dòng** `inline`, bấm lại / "Thu gọn" để đóng, một lúc một phiếu, còn sửa chưa lưu thì hỏi — người dùng chốt 08/12/2026; không còn mở modal từ danh sách) — **gọn, không dòng ghi chú** (người dùng chốt 08/12/2026: 4 số Số dòng · Dòng lệch · Thiếu · Thừa; số kho báo / chưa quy đổi chỉ ở title ô Thực tế) — một dòng thông tin (kho · mốc · thẻ kho · link "Lấy lại số"), cảnh báo gom một khung, bảng 5 cột Hàng · Kế toán · Thực tế (chỉ xem) · Lệch ·
  Ghi chú (**chỉ nhập ghi chú** — người dùng chốt 08/12/2026, BE DEPLOY.md 8.75; không sửa số / lý do / ghép lô; dòng biên bản chỉ còn In biên bản 05-VT) (mặc định chỉ hàng lệch; phiếu đầu kỳ không có lý do; ô lý do / ghi chú chỉ hiện ở hàng lệch hoặc đã sửa), giao dịch của lô lệch trong `<details>`,
  biên bản một dòng (+ Tải lên), chân bảng chỉ "Huỷ phiếu" (chữ nhỏ) · Lưu (khi có sửa) · Chốt kiểm kê. Chốt sinh YCN / YCX điều chỉnh (mở bằng `ReceiptSlipDrawer`
  nếu có quyền Kho); BE chép biên bản vào thư mục Drive `KHAC` của YCN / YCX, thiếu thì cảnh báo + "Chép biên bản lên Drive" (`saveStocktakeDriveFiles`). API ở cuối
  `services/warehouseApi.ts` (upload dùng chung `uploadAttachmentsAt`). Mã lỗi `STOCKTAKE_*` trong `apiError.ts`.
  Số kế toán tính cả YCN / YCX chờ xác nhận tạo trước mốc (BE DEPLOY.md 8.59) — cảnh báo `stPendingWarn` nói rõ; lấy lại số bỏ lý do / ghi chú của lô có số đổi;
  chốt báo `STOCKTAKE_BOOK_CHANGED` thì bấm Lấy lại số.
  **Truy xuất kiểm kê** (cùng quyền `warehouseStocktake`; BE DEPLOY.md 8.58; người dùng chốt 10/12/2026: không còn là tab — nút nhỏ "Truy xuất kiểm kê ›" ở đầu tab Kiểm kê, mở thay chỗ danh sách + "‹ Quay lại kiểm kê"; link cũ `?tab=truy_xuat` mở tab Kiểm kê với phần này mở sẵn): `components/warehouse/StocktakeTraceView.tsx` — chọn kho + mốc đầu
  (đã chốt) + mốc cuối (mặc định hai mốc gần nhất), bảng hàng Đầu kỳ · Nhập · Xuất · Kế toán cuối · Thực tế · Lệch · Lý do (mặc định chỉ hàng có vấn đề; thẻ ở điện
  thoại), bấm hàng → phiếu trong kỳ (người yêu cầu / xác nhận, phiếu ký / bằng chứng; số phiếu mở `ReceiptSlipDrawer` nếu có quyền Kho); `traceStocktakes`.
- BE DEPLOY.md 8.37 (27/11/2026): tự phân bổ hàng vào container chỉ chạy ở lượt 8h sáng của BE (đơn có B/L + đơn đăng ký kiểm dịch DON_KD, một container — từ 07/12/2026, trước là biên bản lấy mẫu) —
  FE không gọi gì thêm. Tem phụ: QR chứa mã gửi kho (`chi_tiet_container.ma_gui_kho`). Tên tiếng Việt hiển thị của mã hàng = `productNameVn`
  (`utils/productCode.ts`: `name_vn_goc`, trống thì `name_vn`) — dùng ở ô chọn mã, danh mục, tên ảnh kiểm dịch. Xuất ETA chỉ gửi mã các đơn
  đang lọc (`exportEtaOrders`); BE tự dựng dòng giống đồng bộ nền khi DB đổi (chỉ phần mua hàng → B/L / container, không cột vận chuyển / cột khoá; cột tiền theo quyền), cập nhật đúng dòng / thêm dòng, không xoá. Nút chỉ cập nhật Google Sheet (đã bỏ tải Excel
  về máy khi lỗi — người dùng chốt 27/11/2026), báo số dòng sửa / thêm (`exportEtaSheetUpdated`).
- BE DEPLOY.md 8.32: ô upload ảnh kiểm dịch (INSPECTION) ở chi tiết đơn có 2 ô Mở kiểm / Lấy mẫu theo dòng hàng của container (`inspectionLines`,
  lưu bằng `saveInspectionCartons` trước khi upload), tên thư mục ảnh tự ghép tên hàng tiếng Việt (đã map mã SP) + 2 số + ghi chú thêm
  (`inspectionNote`; ô chữ, chỉ nhận chữ số). Bảng trượt nhập kho **luôn** ghi "PKL 1.000 − 2 mẫu = 998 thùng nhập kho" cho hàng theo container, kể cả chưa ghi mẫu (= 0) (`whDueFormula`; ô tiến độ "Chứng từ (PKL)"; kg dòng có nguồn chỉ hiện số tròn, không sửa — BE tính từ DB; mặt hàng chỉ ở một container chưa có số kiện thì BE tự lấy số của đơn hàng; nằm ở nhiều container chưa có số kiện thì không vào form, có dòng nhắc `whUnallocatedLines`) + mở kiểm; số phải
  nhập = chứng từ − lấy mẫu (BE tính). Nút `ReceiptSlipButton` đổi trạng thái theo tiến độ: chờ xác nhận (vàng) / "✓ Đã nhập kho xong" (xanh lá).
- BE DEPLOY.md 8.31: mã yêu cầu `YCN-012-26027+26009-CG` (dài, hiển thị `break-all`; đường dẫn API qua `encodeURIComponent`), Danh mục › Kho có ô
  "Tên viết tắt" (`ten_viet_tat`, viết hoa) — kho chưa có thì BE chặn tạo yêu cầu (`WAREHOUSE_ABBREVIATION_MISSING`).
- BE DEPLOY.md 8.30: bảng trượt phiếu nhập hiện trạng thái dữ liệu tem từng dòng, bổ sung mã SP (`ProductCodeControl`) / nhà máy ngay trên dòng
  (quyền `receiptLineFix` hoặc sửa đơn), chặn lưu khi còn dòng thiếu; Chứng từ phiếu (`uploadSlipAttachments`: upload thẳng lên Drive
  như chứng từ XNK, có % tiến độ; yêu cầu nhập **và xuất**: **có file xác nhận lên là tự xác nhận** (BE DEPLOY.md 8.80 — một nút "Tạo yêu cầu", nút Xác nhận chỉ hiện khi tự xác nhận lỗi; tiến độ % từng file ngay trong mục "File xác nhận…"); phiếu ký `utils/warehouseSignedPdf.ts` (PDF từ bản in có chữ ký `/in?ky=1`, iframe ẩn + `buildPdfBlob`, loại `phieu_ky`) tạo NỀN sau khi xác nhận, như giấy đề nghị đã ký; danh sách file có nhãn Phiếu ký / Bằng chứng; yêu cầu đã xác nhận thiếu phiếu ký có nút "Tạo phiếu có chữ ký"; xác nhận trả `phieu_mau_moi` → tạo phiếu ký nền cho phiếu nhập mẫu về công ty (không kho — hiện "Công ty (mẫu kiểm dịch)", không có nút email); phiếu kiểm kê chốt **không cần file** (người dùng chốt 08/12/2026 — BE DEPLOY.md 8.74), chốt xong tạo phiếu ký cho YCN / YCX điều chỉnh).
  Phiếu xuất: `IssueSlipDrawer.tsx` (tab Yêu cầu xuất, người dùng chốt 21/11/2026 form gọn): ① Thông tin — khách hàng (**một ô** gõ tìm / "+ Thêm
  khách hàng mới", `CustomerPicker`), **Số PO (nếu có)** (cột `so_don_hang`), ghi chú; ② Chọn hàng — lọc theo **tên sản phẩm** + **kho** (hai ô chọn, mỗi ô chỉ hiện lựa chọn còn hàng theo ô kia, kèm số lô), bảng lô khả dụng (cùng mặt
  hàng xếp nhập trước đứng trước; HĐ · container, kho, khả dụng (chỉ số thùng), ô **số thùng xuất** — chuẩn là thùng, gõ số là chọn lô,
  **chỉ thùng, không có kg** (kho quản lý và xuất bằng thùng — thùng là dữ liệu chính; BE tự tính và lưu kg tham chiếu, hết thùng thì kg về 0); tick = lấy hết phần khả dụng; bảng trượt yêu cầu xuất đã tạo, dòng yêu cầu xuất ở danh sách cũng chỉ thùng), một yêu cầu một kho (lô đầu tiên chốt kho, lô kho khác khoá); dải "Quy đổi kg → thùng" chỉ là công
  cụ tính khi danh sách còn một mặt hàng, không tự điền; chân bảng tổng đã chọn + Tạo yêu cầu. Danh mục › Khách hàng (`catalogCustomers`).

## Danh mục sản phẩm (quy cách + ghi nhớ) (BE DEPLOY.md 8.27)

- Người dùng chốt: danh mục sản phẩm là dữ liệu chuẩn duy nhất (quy cách `thuoc_tinh_kha_dung` = mảng chữ, không nhãn / nhóm; ghi nhớ JSON
  `ghi_nho`), không bảng phụ. Dòng hàng `quy_cach` = danh sách (một dòng nhiều quy cách).
- **Hai tên tiếng Việt** (người dùng chốt 16/12/2026 — thay các ghi chú 07–08/12/2026 bên dưới về "Tên sản phẩm" / "Loại sản phẩm"; BE DEPLOY.md 8.115):
  `name_vn_goc` = **Tên kiểm dịch** (khai báo kiểm dịch, tem phụ, ảnh kiểm dịch, phần XNK — sửa linh hoạt); `name_vn` = **Tên bán hàng** (tên chung cố định,
  mọi phần khác hiển thị bằng tên này). Hàm `utils/productCode.ts`: `productNameOf(sp, "quarantine" | "sales")`, `quarantineName` (tên mặc định của mã), `salesName`. Danh mục › Sản phẩm: cột Tên bán hàng (chỉ xem, bắt buộc khi thêm mã) + Tên kiểm dịch
  (`NameCell`). Ô chọn mã (`ProductCodeControl`, mua trong nước / phiếu kho — tên bán hàng) có nút Nhập tên kiểm dịch cho mã chưa có tên
  (`components/product/QuarantineNameEditor.tsx`, quyền `catalogProducts:edit`, nhật ký `UPDATE_MASTER_DATA`) — mã chưa có tên kiểm dịch vẫn không chọn được.
- Khối 03 Xuất nhập khẩu: mỗi B/L có hai ô nhập tay **Số đơn ĐK kiểm dịch** · **Số tờ khai** (`BILL_NUMBER_FIELDS` trong `ShipmentDetailView`, người dùng chốt 16/12/2026, BE DEPLOY.md 8.117); tìm đơn ở trang chủ được theo hai số này.
- **Bảng Chi tiết đơn hàng (khối 02, đơn quốc tế) — popup Sửa** (người dùng duyệt bản vẽ canvas 16/12/2026; chỉ khối 02, khối khác giữ nguyên): cột Item code / Nhà máy /
  Mã SP chỉ xem (`ItemCodeSummary` trong `ShipmentDetailView`: hàng 1 item code · nhà máy — chưa có mã SP thì "Chưa chọn mã…" đỏ ngay trên hàng này; hàng 2 **tên kiểm dịch** – quy cách, không hiện mã) + nút **Sửa** →
  `components/shipment/ItemCodeDialog.tsx` (Item code · Nhà máy `FactoryPicker` · Mã SP công ty (ô tìm, gợi ý theo tên hàng NCC) · Quy cách (ô tick, + thêm) ·
  Tên kiểm dịch — **của riêng đơn** (`ten_thu_y` của dòng item code, BE DEPLOY.md 8.116: cùng mã mỗi đơn có thể một tên; đọc bằng `lineVetName` / `lineExternalName`, không đọc thẳng danh mục);
  người có `catalogProducts:edit` có thêm ô tick "Dùng tên này cho các đơn sau"; Lưu một lần). Dòng hàng đã lưu: popup ghi thẳng DB (item code CRUD — dòng chưa có
  item code thì tạo; `confirmInternationalProductCode` kèm `ten_thu_y`) rồi tải lại đơn — nút khoá khi bảng còn thay đổi chưa lưu. Dòng mới chưa lưu:
  popup chỉ sửa item code + nhà máy vào form (lưu bằng thanh Lưu thay đổi), chọn mã sau khi lưu dòng. Không còn `ProductCodeControl` / ô nhập item code trong bảng
  (trừ chế độ `fullEditing` cũ, không còn nút bật).
- Danh mục › Sản phẩm (`master-data` `?catalog=products`, endpoint `danh-muc-san-pham`, quyền `catalogProducts`: mọi role xem) dùng **màn riêng**
  `components/product/ProductCatalogManager.tsx`, không dùng danh sách / form chung của master-data (người dùng chốt 17/11/2026: bớt rối).
  Người dùng chốt 07/12/2026: **Tên sản phẩm** = `name_vn_goc` (trống thì danh mục hiện "—" + nhắc chưa nhập tên, **không** lấy Loại thay — người dùng chốt 07/12/2026; nơi khác như tem phụ / ô chọn mã vẫn dùng `productNameVn`), **Loại sản phẩm** = `name_vn`; tên tiếng Anh (`name_en`)
  danh mục không quản lý — chỉ để thuật toán so tên hàng NCC nhận ra mã (nhập khi tạo, sau đó chỉ xem, không gửi khi sửa).
  Bảng gọn (mã · tên sản phẩm · tiếng Anh ghép (`englishLabel`) · nhóm · quy cách · trạng thái; điện thoại là thẻ; **không hiện Loại sản phẩm** `name_vn` — người dùng chốt 08/12/2026: tạo mới thì gửi `name_vn` = Tên sản phẩm vì cột DB bắt buộc; **sửa thẳng trên bảng / thẻ, không còn nút Sửa hay bấm dòng mở bảng** (người dùng chốt 08/12/2026): Tên sản phẩm `NameCell` (Enter / rời ô là lưu, Esc bỏ), Quy cách `SpecsCell` (× bỏ, gõ + Enter thêm — lưu ngay, gửi kèm `thuoc_tinh_kha_dung_goc`; BE chặn quy cách đang dùng), Trạng thái `StatusCell` (chọn là lưu); mỗi ô cập nhật đúng dòng tại chỗ (`applySaved`), nhật ký `UPDATE_MASTER_DATA`. Bảng bên phải `ProductEditor` chỉ còn dùng để **thêm mã mới**), lọc loài / nhóm (`group_vn`, trống thì `group_en`; danh sách theo loài đang chọn — người dùng chốt 08/12/2026) / trạng thái (mặc định Đang dùng) / có quy cách. Bấm
  dòng mở bảng bên phải chia mục: Mã (chỉ khi tạo: loài, F/C, số cắt + xem trước mã) · Tên (sửa Tên; tiếng Anh chỉ xem; trên ô Tên có dòng tham khảo tiếng Anh ghép từ danh mục — trạng thái · loài · nhóm · tên tiếng Anh (không có quy cách), `englishLabel`, người dùng chốt 08/12/2026) · Nhóm (chỉ khi tạo) ·
  Quy cách (`ProductAttributesEditor`: thẻ giá trị + ô gõ thêm) · Trạng thái. Không còn mục Ghi nhớ / Thông tin khác (mã nhóm, HS, đơn vị) — BE
  vẫn giữ route xoá ghi nhớ (`removeProductCodeMemory`) nhưng màn không gọi. Không quyền sửa: chỉ xem. Không xoá mã. Nhật ký `CREATE_MASTER_DATA` /
  `UPDATE_MASTER_DATA` như danh mục khác.
- Đã bỏ trang Danh mục › Quy cách sản phẩm (`/product-specs`) — quy cách và ghi nhớ xem / sửa ngay trong bảng sửa sản phẩm.
- Ô mã trên dòng hàng: `components/product/ProductCodeControl.tsx` — dòng có 2 trường `vtf_itemcode` + `quy_cach`; hiện VTF code ghép
  (`buildVtfCode`) + "tên – quy cách"; hiện mọi quy cách của mã, quy cách của dòng có ✓ — bấm để bật / tắt (lưu ngay, bỏ hết được — lưu `[]`; so trùng theo VTF code `specKey`); chỉ hiện khi sửa được đơn (đơn quốc tế: `canEditDetails`, không có ở đơn huỷ / lưu trữ); "+ Quy cách mới" gõ ngay trên dòng (BE thêm vào danh mục, kể cả mã chưa có quy cách); dòng trống → hiện mã gợi ý, bấm vào mã là chọn luôn (không còn nút "Dùng mã này"). Hộp Chọn mã / Đổi mã
  chỉ chọn mã (quy cách chọn ở ô bên ngoài; đổi sang mã khác thì quy cách trống). Chọn mã là BE tự ghi nhớ. Mã chưa có Tên sản phẩm (`name_vn_goc`, `hasProductName`) hiện mờ, không chọn được (BE 400 `PRODUCT_NAME_MISSING`, tự điền cũng bỏ qua — BE DEPLOY.md 8.70) để tem phụ luôn có tên hàng. Dùng ở trang chi tiết đơn trong nước và
  bảng trượt phiếu nhập kho (đơn quốc tế dùng popup `ItemCodeDialog` — mục trên). Mã chỉ đổi qua `services/productApi.ts`.
- Kiểu `types/product.ts`, danh mục `hooks/useProductCatalog.ts` (cache `listCatalogRows`; `reload` / `invalidateProductCatalog` báo mọi ô trên trang cùng đọc lại), hàm thuần
  `utils/productCode.ts` (test `tests/productCode.test.mjs`).

## Mua hàng trong nước (quy trình riêng)

- Trang `/domestic-purchases` (danh sách: bộ lọc `components/domestic/DomesticPurchaseFilters.tsx` cùng kiểu `ShipmentFilters` — tìm kiếm,
  trạng thái, NCC, khoảng ngày hợp đồng; bấm cả dòng để mở đơn như bảng quốc tế; thẻ ở điện thoại, bảng từ md), `/domestic-purchases/new`, `/domestic-purchases/<số HĐ mã hoá>`
  (`domesticPurchasePath`; một trang: thông tin + hoá đơn VAT, dòng hàng, chứng từ; sửa / huỷ). Quyền `domesticPurchases` (nhóm
  `permissionGroupDomestic`, mọi role mặc định không có), tiền theo `purchaseAmounts`. Menu sidebar riêng. Không dùng màn / service đơn quốc tế.
- API `services/domesticPurchaseApi.ts` (BE `/api/mua-hang-trong-nuoc`, số HĐ qua `?code=`). Chứng từ: `components/domestic/DomesticDocuments.tsx`
  — một ô, upload nhiều file vào một thư mục Drive / hợp đồng (`uploadDomesticDocuments`), mở thư mục (`link_drive`), xoá file.
- Số hợp đồng để trống lúc tạo = BE tự cấp `NNN/HĐMH-VTF` (dãy riêng; `getNextDomesticNumber` / `autoDomesticCode`, BE DEPLOY.md 8.64).
- Form `components/domestic/DomesticPurchaseForm.tsx` **trình bày như hợp đồng mua bán** (người dùng chốt 03/12/2026, BE DEPLOY.md 8.48): số, ngày, bên bán
  (NCC loại Trong nước — `loai_ncc`, BE lọc ở `/options`; thông tin pháp lý chỉ đọc từ danh mục, ô thiếu báo vàng + link Danh mục › Nhà cung cấp),
  bên mua Vạn Tín cố định, Điều II bảng hàng (thùng + đơn vị · kg · đơn giá VND/kg · quy cách đóng gói · xuất xứ · thành tiền; thẻ dưới `xl`, hàng ngang
  từ `xl`), Điều III giá trị; hoá đơn VAT ở khung riêng. `contractLocked` (đã có hợp đồng ký) khoá phần hợp đồng, chỉ gửi hoá đơn VAT.
  `components/domestic/DomesticContractPanel.tsx` (trang chi tiết): tải Word `downloadDomesticContract` (cần thêm `purchaseAmounts` + `supplierContact`; nút
  tắt khi `hop_dong.thieu` còn mục) → upload bản ký `kind: "hop_dong_ky"` → nhãn "Đã ký HĐ", ghi chú nhỏ: muốn sửa xoá file hợp đồng ký ở Chứng từ.
  Từ 04/12/2026 tạo từ mẫu là **tuỳ chọn** (hợp đồng có thể do NCC soạn — chỉ upload bản ký): `ContractPanel optionalTemplate` — nút "Tạo HĐ từ mẫu Vạn
  Tín" luôn bấm được, thiếu thông tin thì lúc bấm mới báo; bán hàng giữ kiểu cũ (nút tắt khi thiếu).
  Danh mục NCC: 6 ô hợp đồng (`SUPPLIER_CONTRACT_FIELDS`, `onlyWhen` loai_ncc = trong_nuoc). Hàm thuần `utils/domesticPurchase.ts` (test `tests/domesticPurchase.test.mjs`).
- **Đề nghị thanh toán đơn trong nước** (BE DEPLOY.md 8.52, người dùng chốt 04/12/2026): trang chi tiết đơn có mục "Thanh toán"
  (`components/domestic/DomesticPaymentsSection.tsx`: các khoản từ `detail.thanh_toan`, tiền hàng đã chi / đang chờ chi / còn lại; nút "Tạo đề nghị thanh toán" →
  `/payment-requests/new?trong_nuoc=<số HĐ>` — wizard `prefillDomestic` điền mã HD + dòng gắn đơn, VND, chuyển khoản tới NCC). Trong form đề nghị, ô Hợp đồng
  (`ContractPicker`) của mã HD có cả đơn trong nước (nhãn "Trong nước", phân biệt theo loại vì số HĐ có thể trùng); mã khác (trừ CONT) có ô tuỳ chọn đơn trong
  nước. Khoản gửi `id_mua_trong_nuoc` (`PaymentCost.domesticContract`), không gửi contract / container.

## Biểu mẫu (BE DEPLOY.md 8.51)

- `/forms` (quyền `formTemplates`, menu `FormIcon`): danh mục mẫu chứng từ (`services/formTemplateApi.ts`), xem trước HTML dữ liệu mẫu trong iframe
  `srcDoc` (sandbox) + "Mở tab mới" (`utils/openHtmlTab`), hợp đồng nguyên tắc: chọn khách (`CustomerPicker`) + số + ngày → tải Word. Chỉ xem — mẫu sửa
  trong code BE (`src/templates/bieu-mau/`). Tên / chỗ dùng của mẫu dịch theo mã (`fmName_<mã>`, `fmUse_<mã>` — khoá có dấu "-"). Phiếu kiểm kê có nút
  "In biên bản 05-VT" (`fetchStocktakePrintHtml`). Hợp đồng mua / bán tải về giờ là `.doc`.

## Bán hàng (demo — BE DEPLOY.md 8.49)

- **Xem file trong trang, không mở tab mới** (người dùng chốt 15/12/2026): trang chi tiết đơn bán bọc `components/common/FilePreviewProvider.tsx` (khung `PaymentFilePreview` bên phải, trước / sau, tải, phóng to; `closeOnOutsideClick` — bấm ra ngoài là đóng, chỉ màn bán hàng bật); link file gọi `usePreviewClick()(danh sách, vị trí)` — file ở node (`StageFiles`, file YCX), bản ký node 1, "Xem tất cả" (`SalesDocsByNode`, `ContractDocuments`), `ContractPanel`, link HĐNT (`FrameworkContractLink`). Ctrl / chuột giữa vẫn mở tab; trang không bọc provider (mua trong nước, danh mục) vẫn mở tab như cũ. Link thư mục Drive / trang khác giữ tab mới.
- **Gửi kế toán tạo hoá đơn nháp** (người dùng chốt 15/12/2026): nút ở đầu mục Quy trình (cạnh Mở thư mục chứng từ / Tải lại, title = lần gửi gần nhất) — node VAT chỉ còn dòng "đã gửi lúc · người". Tin Google Chat (BE `invoiceDraftMessage`) chỉ: Đơn hàng · Khách hàng · mỗi dòng tên hàng — thùng · kg · đơn giá · Giá tổng.
- **"Tạo BBGN"** (node giao hàng, người dùng chốt 15/12/2026 — thay "Xuất biên bản giao nhận (Word)"): mở `ContractEditorDialog` như soạn hợp đồng (`getSalesDeliveryNoteEditor` / `saveSalesDeliveryNoteClauses` / `resetSalesDeliveryNoteClauses` / `downloadSalesDeliveryNote`) — khối sửa được: câu xác nhận + câu cuối (BE `dieu_khoan.bien_ban`), hai bên / bảng hàng khoá; luôn sửa được (kể cả đã upload ảnh Ahamove / biên bản vào ô biên bản). Chữ của hộp soạn (`ce*`) nói chung "giấy tờ".
- **Đầu trang chi tiết đơn bán gọn** (người dùng chốt 15/12/2026): bỏ nhãn loại giấy tờ / trạng thái / "Bán hàng trong kho · Công ty bố trí xe" cạnh mã đơn (`SalesKindBadge` / `SalesStatusBadge` không còn chỗ dùng). Đầu mục Quy trình: tên khách (đậm) · MST · tên công ty · địa chỉ · SĐT (từ `getSalesOptions`, người chỉ xem cũng tải) + nút "Mở thư mục chứng từ" (`detail.link_drive`; chưa có thư mục thì mờ, title giải thích) cạnh "Tải lại dữ liệu".
- **Node 0 chỉ là danh sách hàng + khách hàng; thùng · giá · kg nhập ở node 2** (người dùng chốt 15/12/2026, BE DEPLOY.md 8.113): giỏ hàng `SalesCartTable` = STT · Loại sản phẩm · Kho - Hợp đồng - Cont · Tồn khả dụng (chọn loại / lô / chèn / xoá dòng; ô không viền, × vòng nhỏ mép phải khi rê chuột, giỏ khoá lấy HĐ / cont từ `savedLines`) — **không còn đơn giá**. Bảng hàng xuất node 2 `SalesIssueTable` (khung `salesLineTable.ts`): STT · Loại · Kho - HĐ - Cont · Tồn khả dụng · Tổng thùng · Đơn giá · Tổng số kg · Thành tiền + Tổng; thùng + giá ghi bản nháp chung của trang (`SalesStagePanel` `draftLines` / `onDraftLines` / `linesLocked`; đã ký / có YCX: giá chỉ xem, số thùng kho chưa có YCX giữ cục bộ cho Tạo YCX), kg cân `useWeighGroups` (tự lưu), chưa cân ghi "≈" (`estimateKgFor`); Tạo YCX lưu bản nháp trước. Soạn (node 1, `SalesPaperworkInfo lines`) phải đủ Tổng thùng · Đơn giá · Tổng số kg mỗi dòng trong kho (trên biển chỉ giá — đơn trên biển vẫn nhập giá ở node 0 `SeaCartTable`). Bản nháp: 0 thùng = ô trống. Thanh node đơn bán `ProcessRail compact`.
- **Thanh node quy trình bán hàng chỉ còn nhãn** (người dùng chốt 15/12/2026 — bỏ phần thừa cho gọn): mỗi node = vòng số (xanh lá xong · đỏ còn thiếu · mờ không áp dụng) + tên node; không còn dòng trạng thái / "Phụ trách" / tóm tắt / nhãn "Cần làm" (đã xoá `nodeSummary`, khoá `slRail*`). Áp dụng cả trang tạo đơn (`SalesDraftPipeline` chỉ nhận `atSea`). Các ghi chú cũ bên dưới nói "dòng trạng thái + tóm tắt từng node" của đơn bán là đã bỏ; YCN / YCX vẫn giữ.
- **Node 1 chọn HĐNT cho đơn đặt hàng** (bản vẽ S4b người dùng duyệt 14/12/2026, BE DEPLOY.md 8.110): `components/sales/SalesFrameworkPicker.tsx` trong `SalesPaperworkInfo` — chưa chọn / "Đổi HĐNT": danh sách `detail.hdnt_cua_khach` (chỉ HĐNT còn hiệu lực tại ngày đơn chọn được, còn lại xám + lý do) + bản ký (iframe Drive) → "Dùng HĐNT này" (`setSalesFramework`); **chọn xong thu gọn một dòng** (người dùng chốt: Xem bản ký mở khung nhỏ h-72 · Đổi HĐNT). Chưa chọn thì ① Soạn và ③ Upload bản ký tắt ("HĐNT (chưa chọn)"); thanh node ghi "HĐNT <số>". Đơn cũ đã ký chưa chọn: link HĐNT tự suy như cũ. Danh mục › Khách hàng (`CustomerFrameworkSection`): HĐNT đang dùng (`getFrameworkUsage`) ẩn Gia hạn / Xoá, ghi "Đang dùng cho n ĐĐH".
- Ô Khách hàng của giỏ hàng (node 0, tạo / sửa đơn): `CustomerPicker detailed` (người dùng chốt 14/12/2026) — lọc theo tên khách / MST / tên công ty; dòng gợi ý = MST rồi tên khách, dưới là tên công ty · địa chỉ (xám); chọn xong hiện khối MST · Tên công ty · Địa chỉ ("—" nếu trống). Màn Kho / Biểu mẫu dùng ô cũ (không `detailed`).
- Thêm / sửa khách từ màn Bán hàng (`SalesCustomerDialog`: node 0 "Thêm khách hàng mới", node 1 "Sửa thông tin khách") **giống bảng sửa Danh mục › Khách hàng** (người dùng chốt 14/12/2026): bảng trượt phải (portal z-99999, điện thoại toàn màn), cùng ô + thứ tự, **không ô Ghi chú** (không gửi → giữ giá trị cũ), mục HĐNT `CustomerFrameworkSection` (khách mới: validate trước, tạo xong flush), hỏi xác nhận, `SaveShortcutButton` + Ctrl S (`useSaveShortcut(…, formRef)`).
- **Thứ tự tab (người dùng chốt 14/12/2026):** Hàng trên biển (tab đầu, mặc định — `/sales`, link cũ `?tab=bien` vẫn nhận) · Hàng trong kho (`?tab=kho`) · Đơn bán (`?tab=don`); trang tạo đơn quay về đúng tab (`backHref`).
- `/sales` (quyền `salesOrders`, menu riêng `SalesIcon`): tab *Hàng trong kho* (`components/sales/SalesStockPicker.tsx` — tồn khả dụng theo kho + lô, tick lô,
  thanh đáy "Tạo đơn bán" lệch theo sidebar như `SystemVersionBar`) và tab *Đơn bán* (`?tab=don`). `/sales/new?chon=kho|lô,…` → `SalesCartForm` = **node 0 · Giỏ hàng** (người dùng chốt 09/12/2026 — thay form trình bày như HĐMB): Khách hàng (`CustomerPicker` + "＋ Thêm
  khách hàng mới" mở `SalesCustomerDialog` đủ ô như Danh mục › Khách hàng, theo quyền Kho sửa / Danh mục khách hàng sửa — như API `khach-hang`) → Hàng bán (tồn khả dụng · số thùng ·
  kg tự tính · **đơn giá** · quy cách · xuất xứ · thành tiền, "Thêm hàng từ kho") → Thông tin đơn (ngày, số đơn luôn do BE tự cấp `<số>-VTF-<TÊN KHÁCH>` — không có ô nhập, draftToInput không gửi số (BE DEPLOY.md 8.92; `autoSalesCode(số, tên khách)`); Danh mục › Khách hàng: Tên khách hàng (ngắn) + Tên công ty (`ten_cong_ty`), bỏ ô Người liên hệ;
  cách giao; ghi chú). Sửa đơn dùng cùng form. **Node 1** chỉ làm giấy tờ: `SalesPaperworkInfo` (loại theo HĐNT: đơn đặt hàng / hợp đồng mua bán + Bên mua, bổ sung khách ngay
  tại chỗ) + `ContractPanel`. Các node **không phụ thuộc nhau** — node nào chưa xong (kể cả "làm sau được" như hợp đồng / VAT) đều **đỏ** + "Cần làm"; mở đơn tự chọn node chưa xong **đầu tiên theo thứ tự 0 → 5** (`defaultStage`; người dùng chốt 09/12/2026 — trước đó bỏ qua node 1 nên nhảy sang node 2). Bộ đếm ghi rõ "x/6 node" (trên biển x/4) ở cả thanh dọc và thanh ngang; node không áp dụng (giao hàng khi xe người mua) **vẫn là một node**: giữ số thứ tự, tính là xong (`ProcessRail` đếm mọi node — YCN / YCX cũng vậy).
  BE DEPLOY.md 8.83: node 0 giỏ hàng → 1 đơn đặt hàng / hợp đồng → 2 YCX / UNC / giữ xe → 3 xuất kho → 4 giao hàng (nếu có) → 5 VAT, người phụ trách `slNodeOwner_*` (chỉ
  ghi tên); bỏ node hoá đơn nháp (nút Gửi kế toán ở node VAT). Node 2 (`SalesStagePanel`): xe công ty / xe người mua (`giao_hang`, lưu `updateSalesOrder`), **kg cân**
  `WeightEditor` (một ô / loại hàng ở một kho → `saveSalesWeights`, BE chia theo thùng). Kho tính bằng thùng, khách tính tiền theo kg: thành tiền = kg cân (`so_kg_can` /
  `kg_can`) nếu đã cân, không thì kg ước tính. Node 0 / 1 có "Sửa giỏ hàng" — cùng một nguồn dữ liệu đơn.
  BE DEPLOY.md 8.84 — **gọn**: node 0 (`SalesCartForm`) chỉ Khách hàng + bảng Hàng · Tồn · Đơn giá (không số lượng / ngày / số đơn / ghi chú); node 2 bảng `IssueLines`
  Hàng · Số thùng (≤ tồn, kho đã có YCX chỉ xem) · Kg cân + Tạo YCX (`createSalesIssues(code, xe, so_luong)`) / Lưu kg cân.
  Chi tiết đơn **không còn nút Sửa** (như phần XNK): node 0 sửa thẳng, ngày đơn ở node 1 — chung một bản nháp trang, lưu bằng `UnsavedChangesBar` + Ctrl+S (`useSaveShortcut`);
  thanh công cụ đầu trang **chỉ Xem tất cả · Huỷ đơn** (bộ bản vẽ người dùng duyệt 12/12/2026, BE DEPLOY.md 8.104 — quy tắc: thao tác nằm trong đúng node, trong khung chỉ upload / nhập liệu, nút chốt bước ngoài khung cạnh "Tiếp", không chip trạng thái trong khung): Gửi email khách = bước ② của node 1 (`SalesPaperworkInfo` 3 bước ① Soạn → ② Gửi email khách (+ lúc gửi `tien_trinh.gui_email_khach`) → ③ Upload bản ký; email kèm file Word — `SalesEmailDialog` dòng Đính kèm), Gửi kế toán = node VAT (+ lúc gửi); node 2 danh sách YCX dạng hàng + "Tạo YCX cho kho còn thiếu"; node 3 bảng chứng từ kho (`yeu_cau_xuat[].tep / bien_so_xe`); node 4 Xác nhận giao hàng ngoài khung, xe người mua chỉ ô giải thích; Xem tất cả có `SalesDocsByNode`; tab Đơn bán = **bảng trơn** (bản vẽ P3 người dùng chọn 12/12/2026, thay bản V3 danh sách + xem nhanh — `components/sales/SalesOrderList.tsx`: ô tìm (số đơn · khách · hàng) + ô chọn Đang làm (mặc định) / Xong / Huỷ / Tất cả; cột Số đơn · Ngày · Khách hàng · Hàng hoá (BE `ten_hang`, BE DEPLOY.md 8.105) · Số thùng · Giá trị · Trạng thái = chữ "Còn thiếu: …" + "Đã xong x/y bước" + thanh mỏng — node 0 giỏ hàng không tính, `orderStepProgress` trong `utils/salesOrder.ts`; bấm dòng mở đơn; điện thoại là thẻ; người dùng muốn **đơn giản nhất**, đừng thêm chip / màu / cột khi chưa hỏi); dải đơn huỷ (`tien_trinh.huy_don`) / chỉ xem / giỏ khoá (`lockInfo`); đơn trên biển bảng `SeaCartTable` + dải "đang giữ … chờ UNC". Node 1: chọn Hợp đồng mua bán / Đơn đặt hàng là **lưu vào đơn** (`setSalesPaperKind`, BE DEPLOY.md 8.89 — `detail.loai_giay_to`, null = đang tự suy); nút upload ghi theo loại, bản ký hiện nhãn HĐMB / ĐĐH (`giay_to`), đã ký thì khoá chọn loại. Node 2 = bảng **Hàng xuất** dạng bảng như giỏ hàng (`components/sales/SalesIssueTable.tsx`, BE DEPLOY.md 8.103): STT · Loại sản phẩm · Hợp đồng / lô (kho · HĐ · cont của lô — `ma_hop_dong_lo` / `ma_container_lo`) · Tồn lô · Số thùng (≤ tồn; kho đã có YCX chỉ xem) · Kg cân (một ô / loại hàng ở một kho, dòng sau "↳ cân chung dòng n") · Thành tiền (kg chia theo thùng × đơn giá) + dòng Tổng; khung < `@4xl` thành thẻ. **Nhãn từ 15/12/2026** (người dùng chốt): Kho - Hợp đồng - Cont (dữ liệu "Con Gấu - 26027 - MSGU1111111") · Tồn khả dụng · Tổng thùng · Tổng số kg; không còn dòng hướng dẫn trên bảng; ô kg hiện sẵn "≈ x kg" theo thùng + kg hệ thống (so_kg của dòng đã lưu, hoặc tỉ lệ kg ÷ thùng của lô) tới khi nhập kg cân. Kg cân **tự lưu** khi rời ô / Enter (không có nút Lưu kg cân); trong khung node 2 chỉ còn nút Upload UNC — **Tạo YCX / Huỷ YCX chờ nằm ngoài khung**, cùng hàng với "Tiếp: …" (`SalesStagePanel` prop `footer`; số thùng giữ ở `SalesStagePanel`, so chữ ký dòng để về số đã lưu sau khi tải lại) — người dùng chốt 11/12/2026. Node 1 **chỉ giấy tờ** (người dùng duyệt bản vẽ 11/12/2026 — đã bỏ bảng "Số lượng trên đơn" `SalesOrderQuantities` của BE DEPLOY.md 8.88): số thùng + kg cân chỉ nhập ở node 2 (Tạo YCX / Lưu kg cân); soạn giấy tờ trước khi có số thì cột số lượng trống; Soạn khi còn sửa chưa lưu thì lưu trước. Node 1 (`SalesPaperworkInfo`): khách (tên, bấm xem đủ) · một hàng Ngày đơn + chọn Hợp đồng mua bán /
  Đơn đặt hàng (chưa có HĐNT còn hạn → báo, không chọn) + Soạn (BE `?loai=`) · một hàng Bản đã ký + Upload; không còn ô ghi chú. `/sales/<số HĐ mã hoá>`: trang chỉ còn mục Quy trình (`SalesPipeline` + thao tác + danh sách YCX); thông tin đơn, bảng hàng + giá trị và `ContractDocuments` nằm trong
  bảng trượt **"Xem tất cả"** (nút đầu tiên của thanh công cụ, ai xem đơn cũng mở được — `components/sales/SalesAllInfoDrawer.tsx`, người dùng chốt 11/12/2026: không hiện ở cuối trang nữa). **Mã đơn đổi được (BE DEPLOY.md 8.109):** mã tạm → mã chuẩn `-HDMB` / `-DDH` khi soạn / upload giấy tờ; BE nhận cả mã cũ, trang đơn tự `router.replace` sang mã mới, đóng hộp soạn thì tải lại đơn (`id_don_ban` là khoá không đổi). API `services/salesApi.ts`, hàm thuần `utils/salesOrder.ts` (test `tests/salesOrder.test.mjs`; không import "@/" vì test chạy bằng node).
- **Hợp đồng nguyên tắc** (BE DEPLOY.md 8.54, người dùng chốt 04/12/2026): khách có HĐNT còn hiệu lực tại ngày đơn → đơn bán là **đơn hàng** (`loai` "don_hang" do BE
  trả; form tự đổi thành "Đơn đặt hàng" theo `orderKindOf` trong `utils/salesOrder.ts`), không thì hợp đồng bán. Link nhỏ file HĐNT: `components/sales/FrameworkContractLink.tsx`
  (form bán, chi tiết, danh sách — cột "Loại / HĐNT", nhãn `SalesKindBadge`). Nhập / gia hạn / thay / xoá HĐNT ở Danh mục › Khách hàng: cột "HĐNT" (`framework: true`)
  + mục `components/sales/CustomerFrameworkSection.tsx` trong bảng sửa khách (upload chạy nền). API `uploadFrameworkContract` / `updateFrameworkContract` /
  `removeFrameworkContract` trong `salesApi.ts`. Mua trong nước không áp dụng. Từ 05/12/2026 (BE phần G) khách có **danh sách HĐNT** — "Thêm HĐNT mới" ghi thêm,
  HĐNT cũ giữ lại; sửa / xoá theo `fileId`; đơn khớp HĐNT theo ngày đơn (`frameworkList` / `frameworkOnDate` trong `utils/salesOrder.ts`). Ô số HĐNT mới **điền sẵn** gợi ý `<STT>-HDNT-VTF-<KHÁCH>-<năm>` (`suggestFrameworkNumber`, nhãn ghi ví dụ 01-HDNT-VTF-TUENGAN-26; tự đổi theo tên khách / ngày bắt đầu tới khi người dùng sửa ô — người dùng chốt 14/12/2026; số gợi ý chưa sửa + chưa chọn file vẫn tính là chưa nhập). Ô "Thêm HĐNT mới" có nút **Soạn HĐNT** (BE DEPLOY.md 8.107 — khách đã có mã + số HĐNT): mở `ContractEditorDialog` như đơn bán, chỉ điều khoản sửa được, lưu theo số HĐNT (`saveFrameworkContractClauses` / `resetFrameworkContractClauses` / `downloadFrameworkContract`); số đã có HĐNT ký thì chỉ xem. Mục HĐNT nằm trong form khách: Lưu chung / Enter lưu luôn HĐNT đang sửa / thêm (`CustomerFrameworkHandle.flush` qua `handleRef`, người dùng báo 09/12/2026 — trước đó Lưu chung chỉ lưu khách, HĐNT mất). **Thêm khách mới cũng nhập được HĐNT** (người dùng chốt 10/12/2026): `customerId` null → form gọi `validate()` trước khi tạo khách, tạo xong `flush(<mã mới>)` để upload nền; không có nút lưu riêng, chỉ dòng nhắc `fcSaveWithCustomer`. Từ 14/12/2026 khách đã có cũng **không còn nút "Tải lên và lưu" / "Lưu HĐNT" riêng** — HĐNT lưu bằng nút Lưu cuối bảng sửa hoặc **Ctrl / Cmd + S** (bảng sửa danh mục dùng chung nút `SaveShortcutButton` (cùng nút của thanh lưu `UnsavedChangesBar` phần XNK: vòng xoay, nhãn Ctrl S) + `useSaveShortcut(…, drawerFormRef)` — tham số `dialog` cho phép lưu khi chỉ có chính bảng sửa đang mở, có hộp khác chồng lên thì thôi); đã bỏ link "Tạo HĐNT từ mẫu (tab Biểu mẫu)". Ô **Ghi chú** của khách tạm ẩn (`hidden: true` trong cấu hình trường — giá trị cũ giữ nguyên; người dùng báo khi nào cần thì hiện lại). Khách **chưa có HĐNT** (thêm mới / khách cũ chưa có): ô nhập HĐNT **hiện sẵn** (không bấm "Tải lên HĐNT"), không có nút Huỷ; để trống (chưa gõ số, chưa chọn file — `pristine`) = không lưu HĐNT, khách vẫn lưu bình thường.
- **Quy trình bán hàng — bản khung** (BE DEPLOY.md 8.56, người dùng chốt 05/12/2026): tab *Hàng trên biển* (`?tab=bien`, `SeaStockPicker` → `/sales/new?bien=…`; **từ 14/12/2026 theo bản vẽ A1 gọn** — chữ 14 / 12px, dòng tóm tắt "n dòng · n B/L · n thùng" dưới ô tìm, thứ tự hàng bán được → đang giữ → thiếu thông tin, trong mỗi nhóm theo ETA (`sellRank`, người dùng chốt 14/12/2026), cột tick · Sản phẩm (SKU ở title) · HĐ (dưới là cont) · B/L · Về cảng ("còn x ngày") · Nhà máy / Xuất xứ · **Số lượng (NET)** (kg = NET dòng container, chưa có NET hiện "—"), dòng khoá chữ xám (giữ chỗ) / chữ đỏ gọn "Thiếu NET, cont, B/L" (`missingOf`; chỉ thiếu NET chặn bán, câu dài ở title), thanh đáy "Đã chọn n dòng · thùng · kg NET"; cùng component dùng ở hộp "Thêm hàng trên biển" của giỏ hàng; BE DEPLOY.md 8.82 — chỉ hàng có số B/L, dòng đang giữ cho đơn khác chưa UNC
  hiện "Đang giữ cho đơn … · chờ UNC" và khoá (`giu_cho`), cột "Nhà máy / Xuất xứ"; đơn bán trên biển: node `nhan_tien` (upload UNC = bán xong), trạng thái `cho_thanh_toan`;
  dòng chưa có NET khoá + nhắc XNK bổ sung — `thieu_net`, BE DEPLOY.md 8.60);
  thứ tự node từ 07/12/2026 (BE DEPLOY.md 8.61): hợp đồng → YCX + giữ xe (ô chuyến xe `VehicleFields` trong giai đoạn YCX — biển số bắt buộc) → hoá đơn nháp → xuất kho → giao hàng
  (xuất biên bản + upload biên bản + xác nhận — nút xác nhận khoá khi chưa có biên bản) → VAT; danh sách YCX hiện cả YCX đã huỷ (mờ), mã YCX mở `ReceiptSlipDrawer`
  (quyền Kho); nút "Tải lại" ở đầu mục Quy trình;
  chi tiết đơn có `SalesPipeline` **bấm được** (chọn node → `SalesStagePanel` hiện thông tin + file + thao tác của giai đoạn; mặc định node đang cần làm —
  `defaultStage`; Tạo YCX xong mở luôn `SlipEmailDialog` với API `previewSalesIssueEmail` / `sendSalesIssueEmail` theo quyền đơn bán; `ContractPanel bare` nằm
  trong giai đoạn Hợp đồng) (node từ BE `quy_trinh`: giỏ hàng → 1 hợp đồng ký → 2 hoá đơn nháp → 3 YCX → 4 xuất kho → 5 VAT → 6 giao → 7 biên bản ký; node
  `deferrable` chưa xong tô đỏ, không chặn bước sau) + nút Gửi email khách (`SalesEmailDialog`), Gửi kế toán tạo hoá đơn nháp, **Tạo YCX** / **Huỷ YCX chờ**
  (`createSalesIssues` / `cancelSalesIssues`), Upload tiền hàng (UNC) và Upload biên bản đã ký (`SalesKindUploadButton` — upload nền, loại cố định), Xác nhận giao hàng,
  Xuất biên bản giao nhận; chứng từ upload theo loại (`ContractDocuments kinds`); form khoá dòng hàng khi đã ký hoặc còn YCX; có Giao hàng (công ty / khách lấy). Nút
  Phiếu nhập kho hiện "Hàng đã bán trên biển" (`ban_tren_bien`).
- **Soạn hợp đồng / đơn đặt hàng bán trên khổ A4** (BE DEPLOY.md 8.65, người dùng chốt 07/12/2026): `ContractPanel onOpenTemplate` mở `components/contract/ContractEditorDialog.tsx`
  (iframe trang soạn từ BE `getSalesContractEditor`; Xuất PDF = `buildPdfBlob` trong trang). **Từ 12/12/2026 (BE DEPLOY.md 8.106): chỉ khối điều khoản (khung nét đứt `div.dieu-khoan[data-khoi]`) sửa được**, thông tin hai bên / hàng / giá khoá cứng; "Lưu điều khoản" gửi HTML từng khối (`saveSalesContractClauses`) — mở lại là bản đã lưu, khách muốn sửa thì sửa tiếp rồi lưu đè; Tải Word (`downloadSalesContract(code, loại)`) / Xuất PDF tự lưu trước nếu còn sửa; "Về mẫu gốc" = `resetSalesContractClauses`; đơn đã ký: chỉ xem (`sua_duoc`).
- Khung dùng chung cho hợp đồng (mua trong nước + bán): `components/contract/ContractPanel.tsx`, `ContractDocuments.tsx`, kiểu `types/contract.ts`;
  `DomesticContractPanel` / `DomesticDocuments` chỉ còn là lớp bọc.

## Tải dữ liệu

- Danh sách đơn hàng tải bằng **một** request `GET shipment-snapshot` (`fetchPostgresShipmentListSnapshot`), tự quay về
  tải từng bảng nếu BE trả 404. Ghép quan hệ bằng chỉ mục (`buildRelationIndex`), không `.filter` cả bảng cho từng đơn.
- Trang chi tiết đơn (mở trang, `onRefresh` sau khi lưu) và sửa nhanh ETA ở bảng tải **một đơn** bằng `fetchShipment(mã)`
  (`shipment-snapshot?orderCode=`), thay đúng đơn đó trong cache danh sách; không gọi `fetchShipments()` (cả danh sách)
  sau khi lưu một đơn. Lưu nhiều bảng: kiểm tra / tra danh mục trước, rồi ghi các bảng độc lập song song
  (`updatePostgresShipmentFields`, `handleSaveDetails`); chỉ nối tiếp khi cần id vừa tạo hoặc cần giữ thứ tự dòng mới.
- Màn Kho (tăng tốc 27/11/2026): `warehouseApi.ts` giữ lần tải gần nhất của danh sách yêu cầu (`getCachedSlips`, theo bộ lọc), tồn kho
  (`getCachedStock`) và khách hàng (`getCachedWarehouseCustomers`) — màn hiện ngay rồi tải lại nền; mọi thao tác ghi yêu cầu xoá bộ nhớ tồn kho.
  Trang Yêu cầu nhập xuất tải lại danh sách **một lần khi đóng bảng trượt** (nếu có thay đổi), đang tải lại thì giữ bảng mờ đi. Nút
  `ReceiptSlipButton` đưa nguồn đã đọc cho `ReceiptSlipDrawer` (`initialSource`, hiện ngay + đọc lại nền), bảng báo lại qua `onSourceChange`
  (đóng bảng không đọc lại). Chi tiết yêu cầu nhập chờ xác nhận có `nguon_dong` (BE) → không gọi `getSourceLines` riêng (còn giữ làm dự phòng /
  sau khi bổ sung mã SP). Số / ngày ở màn Kho dùng formatter dựng sẵn `utils/warehouseFormat.ts`.
- Không gọi API theo từng đơn trong vòng lặp. Dữ liệu vận chuyển/trả cont lấy từ `shipment.database` qua
  `returnItemsFromRelations`. Danh mục NCC/hãng tàu/kho dùng `listCatalogRows` (cache 5 phút theo token,
  tự xoá khi tạo/sửa); màn danh mục vẫn dùng `listDatabaseRows` để luôn mới.

## Trang Gửi email

- `app/(admin)/email/page.tsx`: gửi bằng `startEmailJob` (BE gửi nền, 3 giây / email), hỏi tiến độ `getEmailJob` mỗi 1,5 giây,
  hiện từng người nhận ở `components/email/EmailSendProgress.tsx`; id lượt gửi lưu sessionStorage để tải lại trang vẫn theo dõi.
  Không quay lại kiểu một request chờ gửi hết (gateway / Cloudflare cắt khi quá lâu).
- Bộ lọc và chọn người nhận là hàm thuần ở `utils/emailRecipients.ts` (test `tests/emailRecipients.test.mjs`). "Chọn tất cả"
  chỉ áp dụng cho email đang hiện ở trang hiện tại; tối đa `MAX_EMAIL_RECIPIENTS` (đồng bộ BE).

## Người đang online

- Người dùng chốt 02/12/2026: **không có request định kỳ riêng** (gateway Cloudflare gói Free ~100k request / ngày) và **chỉ hiện ai
  đang đăng nhập** (tên + email), không hiện trang đang xem. Đừng thêm lại heartbeat / polling.
- Danh sách đi kèm `GET /api/auth/me` (trường `onlineUsers`, ngoài `data`): `fetchCurrentUser` gọi `publishOnlineUsers`
  (`services/presenceApi.ts`), `components/header/OnlineUsers.tsx` đọc bằng `useSyncExternalStore`. /me vốn đã gọi khi mở trang /
  F5 / chuyển trang (≤ 1 lần / phút); `AuthContext` đọc lại thêm khi quay lại tab (**sau** `ensureFreshSession`, ≤ 1 lần / 5 phút
  — gọi /me bằng token hết hạn song song với lúc gia hạn thì 401 xoá mất phiên vừa gia hạn), component đọc lại khi bấm mở danh sách
  (≤ 1 lần / 10 giây, bỏ qua khi token sắp hết hạn). Đăng xuất (`AuthContext.logout`) gọi `leavePresence` (keepalive) để BE bỏ ngay. Ngồi yên một trang thì danh sách không tự
  cập nhật — người dùng chấp nhận. Chỉ hiện người khác (không có ai thì ẩn); hàm thuần `utils/presence.ts` (test `tests/presence.test.mjs`).

## Chatbox AI

- `src/components/ai/AiChatBox.tsx` (nút nổi trong layout admin, quyền `useAiChat`) gọi `src/services/aiChatApi.ts`.
  Bảng kết quả lấy từ `results` do BE trả (dữ liệu DB), không lấy từ chữ AI viết. Không gọi OpenRouter từ trình duyệt.

## Quy trình khi sửa

1. Đọc trang/component gần nhất đang làm việc tương tự, và route/controller BE của API liên quan
   (đừng đoán tên trường từ nhãn giao diện).
2. Chức năng mới cần quyền: thêm vào `PERMISSION_FUNCTIONS` + `PERMISSION_GROUPS`, bản dịch `permissionFn_*` /
   `permissionFnDesc_*`; cùng lúc thêm ở BE
   (`PERMISSION_FUNCTIONS`, `ROLE_PERMISSIONS`, route). Ẩn nút ở FE **không** thay cho kiểm tra ở BE.
3. Mọi chữ hiển thị mới: thêm key vào cả `vi` và `en`. Không dịch lan sang phần code cũ không liên quan.
4. Có đủ trạng thái loading / rỗng / lỗi / không có quyền / đang gửi (khoá nút, chống bấm hai lần).
5. **Mọi giao diện viết mới hoặc sửa phải responsive ngay trong cùng thay đổi** (không để "làm sau"):
   dùng được ở điện thoại 375px, tablet 768px, laptop 1024–1280px và màn lớn; không cuộn ngang cả trang.
   Viết mobile-first theo mẫu sẵn có (bảng: thẻ `md:hidden` chỉ ở điện thoại + bảng `hidden md:block` từ tablet, như `ShipmentTable`).
   Quy tắc chi tiết: mục 8.1 của `.claude/docs/frontend-rules.md`.
6. Xong việc: tsc, lint, test, build; báo rõ nếu chưa bấm thử trên trình duyệt (kể cả chưa thử ở màn nhỏ).

## Không được làm khi chưa được yêu cầu rõ

- Push lên `main` (chạy Docker CI, xem `.github/workflows/docker.yml`).
- Commit `.env`, đưa hostname BE, `BE_XNK_API_KEY` hay secret vào code phía client.
- Đổi danh mục chức năng / quyền chuẩn ngoài phạm vi yêu cầu, đổi contract API mà không sửa BE cùng lúc.

Trả lời người dùng bằng tiếng Việt.
