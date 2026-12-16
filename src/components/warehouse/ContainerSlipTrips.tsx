"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import ReceiptSlipDrawer from "@/components/warehouse/ReceiptSlipDrawer";
import { getReceiptSource, type ReceiptSource } from "@/services/warehouseApi";

/**
 * Xe + kho nhận của một container theo các yêu cầu nhập kho (tab Nhập kho của đơn — chỉ xem để đối soát; BE DEPLOY.md 8.78, người dùng chốt 08/12/2026:
 * nhà xe / biển số / tài xế / kho chỉ nhập trên YCN). Đọc nguồn YCN của container (`getReceiptSource`, dùng chung request đang chạy với nút Phiếu nhập kho).
 * Không có quyền Kho → chỉ nhắc nơi nhập. Container chưa phân bổ hàng / chưa có YCN → dòng nhắc.
 * Số phiếu là link: bấm mở bảng trượt của YCN ngay trên trang (người dùng chốt 09/12/2026); đóng bảng mà có thay đổi thì đọc lại.
 */
export default function ContainerSlipTrips({ containerId }: { containerId: string }) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const canView = can("warehouse");
  const [loaded, setLoaded] = useState<{ id: string; slips: ReceiptSource["phieu"] } | null>(null);
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!containerId || !canView) return;
    let active = true;
    // Lần đầu dùng chung request đang chạy (nút Phiếu nhập kho); đọc lại sau khi sửa YCN thì request mới.
    getReceiptSource({ containerId }, { share: version === 0 })
      .then((source) => { if (active) setLoaded({ id: containerId, slips: source.phieu || [] }); })
      .catch(() => { if (active) setLoaded({ id: containerId, slips: [] }); });
    return () => { active = false; };
  }, [containerId, canView, version]);

  if (!canView) return <p className="px-4 py-4 text-sm text-gray-500 sm:px-5">{t("returnTripNoPermission")}</p>;
  if (!containerId || loaded?.id !== containerId) return <p className="px-4 py-4 text-sm text-gray-400 sm:px-5">{t("loading")}</p>;
  if (!loaded.slips.length) return <p className="px-4 py-4 text-sm text-gray-500 sm:px-5">{t("returnTripNone")}</p>;
  return (
    <>
    <ul className="divide-y divide-gray-100 dark:divide-gray-800">
      {loaded.slips.map((slip) => {
        const trip = slip.thong_tin_xe;
        const vehicle = [trip?.bien_so && `${t("returnTripPlate")} ${trip.bien_so}`, trip?.nha_xe, trip?.ten_tai_xe, trip?.so_dien_thoai].filter(Boolean).join(" · ");
        // Mỗi yêu cầu MỘT dòng (người dùng chốt 08/12/2026): kho · số phiếu · xe; màn hẹp mới tự xuống dòng.
        return (
          <li key={slip.so_phieu} className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:px-5">
            <span className="shrink-0 text-xs font-semibold text-gray-700 dark:text-gray-200">{t("whSlipWarehouse")}: {slip.ten_kho || "—"}</span>
            <button type="button" onClick={() => setOpenCode(slip.so_phieu)} title={t("returnTripOpenSlip")}
              className="shrink-0 break-all text-left text-xs font-semibold text-brand-600 hover:underline dark:text-brand-300">{slip.so_phieu}</button>
            <span className="min-w-0 flex-1 break-words font-medium text-gray-800 dark:text-white/90">{vehicle || t("returnTripNoVehicle")}</span>
          </li>
        );
      })}
    </ul>
    {openCode && (
      <ReceiptSlipDrawer slipCode={openCode} onChanged={() => setChanged(true)}
        onClose={() => { setOpenCode(null); if (changed) { setChanged(false); setVersion((value) => value + 1); } }} />
    )}
    </>
  );
}
