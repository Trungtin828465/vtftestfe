const GOOGLE_DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com"]);

// Đường dẫn docs.google.com theo loại file và đuôi file tải về khi đó là file Google gốc (không phải file Office).
const GOOGLE_EDITOR_EXPORTS: Record<string, string> = {
  spreadsheets: "export?format=xlsx",
  document: "export?format=docx",
  presentation: "export/pptx",
};

type DriveLink = {
  fileId: string;
  /** spreadsheets / document / presentation với link docs.google.com, rỗng với link drive.google.com. */
  editor: string;
  /** File Google gốc (Sheets/Docs/Slides tạo trên Drive): phải export, không tải trực tiếp được. */
  isNativeGoogleFile: boolean;
};

/**
 * Link Drive của file PDF / ảnh có dạng drive.google.com/file/d/<id>; file Office (xlsx, docx, pptx) lại có dạng
 * docs.google.com/spreadsheets|document|presentation/d/<id>/edit?...&rtpof=true. rtpof=true nghĩa là file Office
 * thật được lưu trên Drive; không có rtpof là file Google gốc.
 */
function parseDriveLink(url: URL): DriveLink | null {
  const fileMatch = url.pathname.match(/\/file\/d\/([^/]+)/i);
  if (fileMatch?.[1]) return { fileId: fileMatch[1], editor: "", isNativeGoogleFile: false };

  const editorMatch = url.pathname.match(/\/(spreadsheets|document|presentation)\/d\/([^/]+)/i);
  if (editorMatch?.[2]) {
    return {
      fileId: editorMatch[2],
      editor: editorMatch[1].toLowerCase(),
      isNativeGoogleFile: url.searchParams.get("rtpof") !== "true",
    };
  }

  const queryId = url.searchParams.get("id")?.trim();
  return queryId ? { fileId: queryId, editor: "", isNativeGoogleFile: false } : null;
}

function parseGoogleDriveUrl(value: string): DriveLink | null {
  try {
    const url = new URL(value);
    return GOOGLE_DRIVE_HOSTS.has(url.hostname.toLowerCase()) ? parseDriveLink(url) : null;
  } catch {
    return null;
  }
}

/** Chuyển link xem/chia sẻ Drive thành link dành cho iframe xem trước. */
export function toDocumentPreviewUrl(value: string): string {
  const raw = value.trim();
  if (!raw || raw.startsWith("blob:") || raw.startsWith("data:")) return raw;
  const link = parseGoogleDriveUrl(raw);
  if (!link) return raw;
  const fileId = encodeURIComponent(link.fileId);
  return link.isNativeGoogleFile
    ? `https://docs.google.com/${link.editor}/d/${fileId}/preview`
    : `https://drive.google.com/file/d/${fileId}/preview`;
}

/** Chuyển link Drive thành link tải file về máy (file Google gốc thì export sang định dạng Office). */
export function toDocumentDownloadUrl(value: string): string {
  const raw = value.trim();
  if (!raw || raw.startsWith("blob:") || raw.startsWith("data:")) return raw;
  const link = parseGoogleDriveUrl(raw);
  if (!link) return raw;
  const fileId = encodeURIComponent(link.fileId);
  return link.isNativeGoogleFile
    ? `https://docs.google.com/${link.editor}/d/${fileId}/${GOOGLE_EDITOR_EXPORTS[link.editor]}`
    : `https://drive.google.com/uc?export=download&id=${fileId}`;
}

/** fileId Drive trong link xem / chia sẻ (dữ liệu cũ chỉ lưu link); không phải link Drive thì trả chuỗi rỗng. */
export function driveFileIdFromUrl(value: string): string {
  return parseGoogleDriveUrl(String(value || "").trim())?.fileId || "";
}

// File ảnh xem nhanh bằng ảnh (BE /api/drive-image, trình duyệt giữ 1 ngày) thay cho trình xem Drive. Ảnh kiểm dịch có logo (watermark) là
// JPG dù tên file gốc là HEIC. Video / PDF / Office vẫn xem bằng trình xem Drive.
const IMAGE_FILE_PATTERN = /\.(jpe?g|png|gif|webp|bmp|heic|heif)$/i;

/** Tên file là ảnh (theo đuôi file). */
export function isImageFileName(fileName: string | null | undefined): boolean {
  return IMAGE_FILE_PATTERN.test(String(fileName || "").trim());
}

/**
 * fileId Drive để xem nhanh bằng ảnh: chỉ khi là file ảnh và link là link Drive (link xem trước / chia sẻ); còn lại "" (xem
 * bằng iframe như cũ — kể cả file vừa chọn trên máy: blob:, data:).
 */
export function quickImageFileId(url: string, fileName: string | null | undefined): string {
  return isImageFileName(fileName) ? driveFileIdFromUrl(url) : "";
}

/**
 * Các file cần giữ sẵn trong khung xem: file đang xem, các file đã mở gần đây (tối đa keep, mới nhất trước) và — khi file đang
 * xem đã tải xong — file trước / sau để chuyển sang là hiện ngay. Trả danh sách khoá không trùng.
 */
export function previewKeysToMount(keys: string[], index: number, recent: string[], { keep = 4, currentLoaded = false } = {}): string[] {
  const current = keys[index];
  if (current === undefined) return [];
  const available = new Set(keys);
  const mounted = [current, ...recent.filter((key) => key !== current && available.has(key)).slice(0, keep - 1)];
  if (currentLoaded) {
    for (const neighbor of [keys[index + 1], keys[index - 1]]) {
      if (neighbor !== undefined && !mounted.includes(neighbor)) mounted.push(neighbor);
    }
  }
  return mounted;
}
