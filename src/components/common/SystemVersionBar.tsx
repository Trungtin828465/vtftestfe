"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { useSidebar } from "@/context/SidebarContext";
import systemVersion from "@/config/systemVersion.json";

// Thanh thông tin phiên bản dính đáy màn hình ở mọi trang có sidebar (gắn ở layout admin), chữ chạy ngang
// liên tục không đứt (rê chuột thì dừng).
// Dữ liệu ở `src/config/systemVersion.json`: một mảng lịch sử, mỗi lần push dán thêm một khối `{...}` vào cuối mảng;
// thanh chỉ hiện khối cuối cùng. Trường để trống thì không hiện.
type SystemVersionInfo = {
  version?: string;
  pushedAt?: string;
  environment?: string;
  Module?: string;
  // Tương thích với các bản ghi lịch sử trước khi đổi Commit thành Module.
  commit?: string;
  note?: string;
};

// Lấy bản cuối cùng của mảng lịch sử (vẫn nhận file kiểu cũ chỉ có một khối).
function latestSystemVersion(data: unknown): SystemVersionInfo {
  if (Array.isArray(data)) return (data[data.length - 1] as SystemVersionInfo | undefined) ?? {};
  return (data as SystemVersionInfo | null) ?? {};
}

// Tốc độ chạy cố định (px / giây): thêm thông tin thì một vòng dài hơn chứ không chạy nhanh hơn.
const MARQUEE_SPEED_PX_PER_SECOND = 30;

export default function SystemVersionBar() {
  const { t } = useLanguage();
  const { isExpanded } = useSidebar();
  const info = latestSystemVersion(systemVersion);

  const viewportRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  // Số lần lặp nội dung trong một nửa dải chạy, đủ để nửa dải luôn dài hơn khung nhìn.
  const [repeat, setRepeat] = useState(1);
  const [duration, setDuration] = useState(30);

  const items = [
    { key: "version", label: t("systemVersionLabel"), value: info.version },
    { key: "pushedAt", label: t("systemPushedAtLabel"), value: info.pushedAt },
    { key: "environment", label: t("systemEnvironmentLabel"), value: info.environment },
    {
      key: "module",
      label: info.Module ? t("systemModuleLabel") : t("systemCommitLabel"),
      value: info.Module ?? info.commit,
    },
  ].filter((item) => item.value?.trim());
  const note = info.note?.trim();
  const isEmpty = !items.length && !note;

  // Dải chạy = [nửa A][nửa B] giống hệt nhau, dịch -50% rồi lặp lại: chỗ nối khớp tuyệt đối. Mỗi nửa phải dài hơn
  // khung nhìn, nếu không cuối vòng sẽ lộ khoảng trống (bị "đứt") — nên đo khung + một bản nội dung để tính số lần lặp.
  useEffect(() => {
    const viewport = viewportRef.current;
    const copy = copyRef.current;
    if (!viewport || !copy) return;

    const measure = () => {
      const copyWidth = copy.offsetWidth;
      if (!copyWidth) return;
      const nextRepeat = Math.max(1, Math.ceil(viewport.clientWidth / copyWidth));
      setRepeat(nextRepeat);
      setDuration(Math.max(10, (copyWidth * nextRepeat) / MARQUEE_SPEED_PX_PER_SECOND));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(copy);
    return () => observer.disconnect();
  }, [isEmpty]);

  if (isEmpty) return null;

  // Cùng lề trái với nội dung trang: rail 90px từ lg, nav đầy đủ 290px từ 1680px (layout admin).
  const leftOffset = isExpanded ? "lg:left-[90px] min-[1680px]:left-[290px]" : "lg:left-[90px]";

  const renderCopy = (index: number) => (
    <div
      key={index}
      ref={index === 0 ? copyRef : undefined}
      className="flex shrink-0 items-center gap-8 pr-8"
      aria-hidden={index > 0 ? true : undefined}
    >
      {items.map((item) => (
        <span key={item.key} className="whitespace-nowrap">
          {item.label}:{" "}
          <span className="font-medium text-gray-700 dark:text-gray-300">
            {item.value}
          </span>
        </span>
      ))}
      {note ? <span className="whitespace-nowrap">{note}</span> : null}
      <span className="text-gray-300 dark:text-gray-600">•</span>
    </div>
  );

  return (
    <>
      {/* Chừa chỗ cuối trang để thanh cố định không che dòng / phân trang cuối bảng. */}
      <div aria-hidden className="h-10" />
      <footer
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white text-xs text-gray-500 transition-all duration-300 ease-in-out dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 ${leftOffset}`}
      >
        {/* Lề phải chừa nút chatbox AI (góc phải dưới). */}
        <div ref={viewportRef} className="mr-20 overflow-hidden py-2 sm:mr-24">
          <div className="system-version-marquee flex w-max" style={{ animationDuration: `${duration}s` }}>
            {Array.from({ length: repeat * 2 }, (_, index) => renderCopy(index))}
          </div>
        </div>
      </footer>
    </>
  );
}
