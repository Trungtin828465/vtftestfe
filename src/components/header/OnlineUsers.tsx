"use client";

import AvatarText from "@/components/ui/avatar/AvatarText";
import { Dropdown } from "@/components/ui/dropdown/Dropdown";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { sessionNeedsRefresh } from "@/services/authApi";
import { getOnlineUsersSnapshot, getServerOnlineUsersSnapshot, subscribeOnlineUsers } from "@/services/presenceApi";
import { othersOnline, type OnlineUser } from "@/utils/presence";
import React, { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";

// Không có request riêng: danh sách đi kèm GET /api/auth/me (mở trang, F5, chuyển trang, quay lại tab — AuthContext).
// Bấm mở danh sách thì đọc lại /me, tối đa 1 lần / 10 giây.
const OPEN_REFRESH_MS = 10 * 1000;
// Số avatar hiện trước "+N": điện thoại 1, từ sm 3, từ lg 4 (hàng nút header ở 375px chỉ còn chỗ cho một avatar).
const VISIBLE_BY_BREAKPOINT = { base: 1, sm: 3, lg: 4 } as const;

/** Avatar thứ index (0-based) chỉ hiện từ breakpoint nào. */
function avatarVisibility(index: number): string {
  if (index < VISIBLE_BY_BREAKPOINT.base) return "flex";
  if (index < VISIBLE_BY_BREAKPOINT.sm) return "hidden sm:flex";
  return "hidden lg:flex";
}

/**
 * Avatar những người khác đang đăng nhập (hoạt động trong 15 phút gần nhất — BE presenceService). Chỉ hiện tên + email,
 * không hiện họ đang ở trang nào. Bấm vào để xem danh sách đầy đủ (thay cho tooltip khi dùng màn hình cảm ứng).
 */
export default function OnlineUsers() {
  const { user, refreshUser } = useAuth();
  const { t } = useLanguage();
  const users = useSyncExternalStore(subscribeOnlineUsers, getOnlineUsersSnapshot, getServerOnlineUsersSnapshot);
  const [isOpen, setIsOpen] = useState(false);
  const lastRefreshAt = useRef(0);
  const token = user?.token;

  const closeDropdown = useCallback(() => setIsOpen(false), []);
  const toggleDropdown = useCallback(() => {
    const now = Date.now();
    // Token sắp / đã hết hạn thì để AuthContext gia hạn trước: /me bằng token hết hạn trả 401 sẽ xoá phiên.
    if (!isOpen && token && !sessionNeedsRefresh(token) && now - lastRefreshAt.current >= OPEN_REFRESH_MS) {
      lastRefreshAt.current = now;
      void refreshUser();
    }
    setIsOpen(!isOpen);
  }, [isOpen, refreshUser, token]);

  const others = useMemo(() => othersOnline(users), [users]);
  const me = useMemo(() => users.find((item) => item.isMe) || null, [users]);

  // Chỉ có mình mình (hoặc chưa tải được): không hiện gì, như Google Drive.
  if (!token || others.length === 0) return null;

  const totalOnline = others.length + (me ? 1 : 0);
  const shown = others.slice(0, VISIBLE_BY_BREAKPOINT.lg);
  // Điện thoại: số người còn lại là chấm đếm đè góc avatar (không thêm ô tròn, hàng nút header không đủ chỗ).
  const mobileExtra = others.length - VISIBLE_BY_BREAKPOINT.base;
  const extraBadges = [
    { count: others.length - VISIBLE_BY_BREAKPOINT.sm, className: "hidden sm:flex lg:hidden" },
    { count: others.length - VISIBLE_BY_BREAKPOINT.lg, className: "hidden lg:flex" },
  ].filter((badge) => badge.count > 0);

  const tooltip = (item: OnlineUser) => `${item.name}${item.email ? ` (${item.email})` : ""}`;

  const renderRow = (item: OnlineUser) => (
    <li key={item.id} className="flex items-center gap-3 rounded-xl px-2 py-2">
      <span className="relative shrink-0">
        <AvatarText name={item.name} className="h-9! w-9!" />
        <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-success-500 ring-2 ring-white dark:ring-gray-900" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-gray-800 dark:text-gray-100" title={item.name}>{item.name}</span>
          {item.isMe && <span className="shrink-0 text-xs text-gray-400">({t("onlineUsersYou")})</span>}
        </span>
        {item.email && <span className="block truncate text-xs text-gray-500 dark:text-gray-400" title={item.email}>{item.email}</span>}
      </span>
    </li>
  );

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggleDropdown}
        aria-expanded={isOpen}
        aria-label={`${t("onlineUsersOpen")} — ${t("onlineUsersCount", { count: totalOnline })}`}
        className="dropdown-toggle relative flex h-10 items-center rounded-full p-1 transition-colors hover:bg-gray-100 dark:hover:bg-gray-800 lg:h-11"
      >
        {mobileExtra > 0 && (
          <span
            title={t("onlineUsersMore", { count: mobileExtra })}
            className="absolute -right-1 -top-1 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-gray-700 px-1 text-[10px] font-bold text-white ring-2 ring-white dark:bg-gray-200 dark:text-gray-900 dark:ring-gray-900 sm:hidden"
          >
            +{mobileExtra}
          </span>
        )}
        <span className="flex -space-x-2">
          {shown.map((item, index) => (
            <span key={item.id} title={tooltip(item)} className={`presence-avatar-enter relative shrink-0 ${avatarVisibility(index)}`}>
              <AvatarText name={item.name} className="h-8! w-8! ring-2 ring-white dark:ring-gray-900 lg:h-9! lg:w-9!" />
              <span className="presence-dot absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-success-500 ring-2 ring-white dark:ring-gray-900" aria-hidden="true" />
            </span>
          ))}
          {extraBadges.map((badge) => (
            <span
              key={badge.className}
              title={t("onlineUsersMore", { count: badge.count })}
              className={`${badge.className} relative h-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-gray-100 px-1.5 text-xs font-semibold text-gray-600 ring-2 ring-white dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-900 lg:h-9 lg:min-w-9`}
            >
              +{badge.count}
            </span>
          ))}
        </span>
      </button>

      {/* Dưới lg nút nằm ở hàng menu thu gọn: hộp cố định theo bề ngang màn hình để không bị cắt (như hộp thông báo). */}
      <Dropdown
        isOpen={isOpen}
        onClose={closeDropdown}
        className="flex flex-col p-3 max-lg:fixed max-lg:inset-x-3 max-lg:top-[140px] max-lg:mt-0 max-lg:max-h-[calc(100dvh-156px)] lg:right-0 lg:mt-[17px] lg:max-h-[70dvh] lg:w-[340px]"
      >
        <div className="mb-2 flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-2 pb-3 dark:border-gray-700">
          <div className="min-w-0">
            <h5 className="flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-gray-200">
              <span className="h-2 w-2 rounded-full bg-success-500" aria-hidden="true" />
              {t("onlineUsersTitle")}
            </h5>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("onlineUsersCount", { count: totalOnline })}</p>
          </div>
          <button
            type="button"
            onClick={closeDropdown}
            aria-label={t("close")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-2xl leading-none text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800"
          >
            ×
          </button>
        </div>
        <ul className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
          {others.map(renderRow)}
          {me && renderRow(me)}
        </ul>
      </Dropdown>
    </div>
  );
}
