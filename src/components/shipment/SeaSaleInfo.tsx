"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import type { SeaSaleRecord } from "@/types/postgresShipment";
import { salesOrderPath } from "@/utils/salesOrder";

const WIDTH = 288;

/**
 * Chữ "i" nhỏ cạnh số hợp đồng ở danh sách XNK (người dùng chốt 14/12/2026): hợp đồng có hàng đang bán / đã bán trên biển thì bấm xem các đơn bán —
 * mỗi đơn "Đang bán · chờ UNC" (chưa có UNC, đang giữ hàng) hoặc "Đã bán" (đã có UNC) + số thùng. Dữ liệu từ snapshot (`shipment.database.seaSales`).
 * Khung nổi `fixed` theo vị trí nút (bảng danh sách có vùng cuộn, khung absolute sẽ bị cắt); bấm ra ngoài / Esc / cuộn thì đóng.
 * Số đơn là link sang trang đơn bán khi có quyền xem bán hàng.
 */
export default function SeaSaleInfo({ sales }: { sales?: SeaSaleRecord[] }) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number } | null>(null);

  useEffect(() => {
    if (!position) return;
    const close = () => setPosition(null);
    const onPointer = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !buttonRef.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [position]);

  if (!sales?.length) return null;

  const toggle = () => {
    if (position) { setPosition(null); return; }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(WIDTH, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const estimated = 56 + sales.length * 40;
    setPosition(rect.bottom + 6 + estimated > window.innerHeight && rect.top > estimated
      ? { left, bottom: window.innerHeight - rect.top + 6 }
      : { left, top: rect.bottom + 6 });
  };
  const canOpenOrder = can("salesOrders", "view");

  return (
    <>
      <button ref={buttonRef} type="button" aria-expanded={Boolean(position)} aria-label={t("xnSeaSaleAria")} title={t("xnSeaSaleTitle")}
        onClick={(event) => { event.stopPropagation(); toggle(); }}
        onKeyDown={(event) => event.stopPropagation()}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-gray-300 font-serif text-[11px] font-bold italic text-gray-500 hover:border-brand-400 hover:text-brand-600 dark:border-gray-600 dark:text-gray-400">
        i
      </button>
      {position && (
        <div ref={boxRef} role="dialog" aria-label={t("xnSeaSaleTitle")} onClick={(event) => event.stopPropagation()}
          style={{ left: position.left, top: position.top, bottom: position.bottom, width: Math.min(WIDTH, typeof window === "undefined" ? WIDTH : window.innerWidth - 16) }}
          className="fixed z-[60] rounded-xl border border-gray-200 bg-white p-3 text-left text-xs font-normal text-gray-700 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
          <p className="font-semibold text-gray-900 dark:text-white">{t("xnSeaSaleTitle")}</p>
          <ul className="mt-1.5 space-y-1.5">
            {sales.map((sale) => (
              <li key={sale.ma_don_ban} className="min-w-0">
                {canOpenOrder
                  ? <Link href={salesOrderPath(sale.ma_don_ban)} className="break-all font-semibold text-brand-600 hover:underline dark:text-brand-400">{sale.ma_don_ban}</Link>
                  : <span className="break-all font-semibold">{sale.ma_don_ban}</span>}
                <span className="block text-gray-500 dark:text-gray-400">
                  {t(sale.trang_thai === "da_ban" ? "xnSeaSold" : "xnSeaSelling")} · {Number(sale.so_thung || 0).toLocaleString("vi-VN")} {t("slCartonsShort")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
