"use client";

import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { DRIVE_IMAGE_ZOOM_WIDTH, driveImageUrl } from "@/services/driveImageApi";
import { previewKeysToMount, quickImageFileId } from "@/utils/documentPreview";

// Vùng hiển thị file của khung xem chứng từ (chi tiết đơn, đề nghị thanh toán) — nhanh hơn trình xem Google Drive:
// - File ảnh (link Drive): hiện bằng ảnh BE lấy từ Drive (/api/drive-image, trình duyệt giữ 1 ngày), thường dưới 1 giây; bấm vào
//   ảnh để phóng to / thu vừa khung. Ảnh lỗi (chưa có quyền Drive...) thì tự quay về trình xem Drive như cũ.
// - PDF / Office / video (link Drive): trình xem Drive, hiện "Đang tải" tới khi tải xong (thêm REVEAL_DELAY_MS cho Drive vẽ trang) rồi mới hiện.
//   Không còn ảnh trang đầu hiện tạm (người dùng chốt 12/12/2026: ảnh tạm không bôi đen / copy chữ được, dễ tưởng là file lỗi).
// - File vừa chọn trên máy (blob:...): iframe như cũ.
// - Giữ sẵn: các file đã mở gần đây vẫn nằm trong trang (ẩn đi), quay lại là hiện ngay không tải lại; khi file đang xem đã tải
//   xong thì tải trước file trước / sau (previewKeysToMount). File ẩn giữ nguyên kích thước (invisible) để trình xem Drive dựng
//   đúng khổ.

export interface CachedPreviewItem {
  /** Link mở trong iframe (link xem trước Drive, blob:...). Cũng là khoá của file. */
  url: string;
  /** Tên file (nhận biết ảnh theo đuôi file). */
  fileName?: string;
  /** Tiêu đề iframe / chữ thay thế của ảnh. */
  title: string;
}

interface Props {
  items: CachedPreviewItem[];
  index: number;
}

// Số file giữ sẵn trong trang (mỗi trình xem Drive tốn vài chục MB bộ nhớ trình duyệt).
const KEEP_MOUNTED = 4;
// File đang xem chưa báo tải xong sau chừng này thì vẫn tải trước file bên cạnh.
const PREFETCH_FALLBACK_MS = 4000;
// Trình xem Drive báo tải xong trang rồi mới vẽ nội dung: chờ thêm chừng này mới hiện, đỡ thấy màn xám.
const REVEAL_DELAY_MS = 700;

const addKey = (key: string) => (set: Set<string>) => (set.has(key) ? set : new Set(set).add(key));

export default function CachedFilePreview({ items, index }: Props) {
  const { t } = useLanguage();
  const keys = useMemo(() => items.map((item) => item.url), [items]);
  const current = keys[index];
  // Khoá đã mở gần đây, mới nhất trước.
  const [recent, setRecent] = useState<string[]>([]);
  // Đã tải xong (ảnh / trình xem Drive).
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  // Trình xem Drive đã đủ thời gian vẽ trang -> hiện lên.
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  // Ảnh xem nhanh (file ảnh) bị lỗi -> trình xem Drive.
  const [imageFailed, setImageFailed] = useState<Set<string>>(() => new Set());
  const [zoomed, setZoomed] = useState<string | null>(null);
  const [fallbackReady, setFallbackReady] = useState<string | null>(null);

  // Đổi file: ghi vào danh sách đã mở, bỏ phóng to (cập nhật ngay lúc render, không qua effect).
  const [shown, setShown] = useState<string | undefined>(undefined);
  if (current !== shown) {
    setShown(current);
    if (current) setRecent((list) => [current, ...list.filter((key) => key !== current)].slice(0, KEEP_MOUNTED * 2));
    setZoomed(null);
  }

  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => setFallbackReady(current), PREFETCH_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [current]);

  const frameLoaded = (key: string) => {
    setLoaded(addKey(key));
    window.setTimeout(() => setRevealed(addKey(key)), REVEAL_DELAY_MS);
  };

  const mounted = previewKeysToMount(keys, index, recent, {
    keep: KEEP_MOUNTED,
    currentLoaded: Boolean(current && (loaded.has(current) || fallbackReady === current)),
  });
  const byKey = new Map(items.map((item) => [item.url, item]));
  // File ảnh xem nhanh: tải xong là xong; trình xem Drive: chờ thêm REVEAL_DELAY_MS.
  const isQuickImage = (key: string) => Boolean(!imageFailed.has(key) && quickImageFileId(key, byKey.get(key)?.fileName));
  const currentReady = Boolean(current && loaded.has(current) && (isQuickImage(current) || revealed.has(current)));

  return (
    <div className="relative h-full min-h-[320px] w-full overflow-hidden rounded-lg bg-white dark:bg-gray-900">
      {mounted.map((key) => {
        const item = byKey.get(key);
        if (!item) return null;
        const visible = key === current;
        const layer = `absolute inset-0 ${visible ? "visible z-10" : "invisible pointer-events-none"}`;
        const imageId = imageFailed.has(key) ? "" : quickImageFileId(item.url, item.fileName);
        if (imageId) {
          const isZoomed = visible && zoomed === key;
          return (
            <div key={key} className={`${layer} ${isZoomed ? "overflow-auto custom-scrollbar" : "flex items-center justify-center"} bg-gray-50 dark:bg-gray-950`} aria-hidden={!visible}>
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh từ BE (có phiên đăng nhập), không qua Image Optimization */}
              <img
                src={driveImageUrl(imageId, isZoomed ? DRIVE_IMAGE_ZOOM_WIDTH : undefined)}
                alt={item.title}
                decoding="async"
                onLoad={() => setLoaded(addKey(key))}
                onError={() => setImageFailed(addKey(key))}
                onClick={() => setZoomed((value) => (value === key ? null : key))}
                title={isZoomed ? t("imageZoomOut") : t("imageZoomIn")}
                className={isZoomed ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"}
              />
            </div>
          );
        }
        // Trình xem Drive / file trên máy: ẩn tới khi tải xong rồi mới hiện (không có ảnh tạm).
        const hideFrame = !revealed.has(key);
        return (
          <div key={key} className={layer} aria-hidden={!visible}>
            <iframe
              title={item.title}
              src={item.url}
              onLoad={() => frameLoaded(key)}
              tabIndex={visible ? undefined : -1}
              className={`absolute inset-0 block h-full w-full bg-white transition-opacity duration-300 ${hideFrame ? "pointer-events-none opacity-0" : "opacity-100"}`}
            />
          </div>
        );
      })}
      {current && !currentReady && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center" role="status" aria-live="polite">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-gray-600 shadow dark:bg-gray-800/90 dark:text-gray-300">
            <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
            {t("previewLoading")}
          </span>
        </div>
      )}
    </div>
  );
}
