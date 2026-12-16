"use client";

import Link from "next/link";
import { PaymentStatusBadge } from "@/components/payment/PaymentRequestParts";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { goodsPaymentKind } from "@/services/paymentCostApi";
import type { DomesticPurchaseDetail, DomesticPurchasePayment } from "@/services/domesticPurchaseApi";
import { formatDate, formatNumber } from "@/utils/domesticPurchase";
import { canCreatePaymentRequests, canOpenPaymentRequests } from "@/utils/paymentRequest";

// Mục "Thanh toán" ở trang chi tiết đơn mua trong nước: các khoản đề nghị thanh toán gắn đơn (BE detail.thanh_toan) + nút tạo đề nghị
// (mở form đề nghị điền sẵn đơn này). Tổng: tiền hàng (cọc + thanh toán còn lại) đã chi / đang chờ chi / còn lại so với tổng thành tiền;
// khoản khác (vận chuyển nội địa...) chỉ cộng riêng. Đề nghị từ chối / huỷ không tính.

const PAID = new Set([2, 3]);
const PENDING = new Set([0, 1]);

const amountOf = (payment: DomesticPurchasePayment) => {
  const value = Number(payment.so_tien);
  return Number.isFinite(value) ? value : 0;
};
const isGoods = (payment: DomesticPurchasePayment) => goodsPaymentKind({ code: payment.ma_phi || "", name: payment.ten_phi || "" }) !== null;

export default function DomesticPaymentsSection({ detail, showAmounts }: { detail: DomesticPurchaseDetail; showAmounts: boolean }) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const payments = detail.thanh_toan || [];
  const canCreate = canCreatePaymentRequests(can) && !detail.is_deleted;
  const canOpen = canOpenPaymentRequests(can);

  const sum = (filter: (payment: DomesticPurchasePayment) => boolean) => payments.filter(filter).reduce((total, payment) => total + amountOf(payment), 0);
  const goodsPaid = sum((payment) => isGoods(payment) && PAID.has(Number(payment.status)));
  const goodsPending = sum((payment) => isGoods(payment) && PENDING.has(Number(payment.status)));
  const otherPaid = sum((payment) => !isGoods(payment) && PAID.has(Number(payment.status)));
  const total = detail.tong_tien ?? null;
  const tiles: Array<[string, number | null, string]> = showAmounts ? [
    [t("dpPayContractTotal"), total, "text-gray-900 dark:text-white"],
    [t("dpPayGoodsPaid"), goodsPaid, "text-success-700 dark:text-success-300"],
    [t("dpPayGoodsPending"), goodsPending, "text-warning-700 dark:text-warning-300"],
    [t("dpPayRemaining"), total === null ? null : total - goodsPaid, "text-brand-700 dark:text-brand-300"],
  ] : [];
  const money = (value: number | null | string) => (value === null || value === "" ? "—" : `${formatNumber(Number(value), 2)} đ`);
  const requestLink = (payment: DomesticPurchasePayment) => {
    if (!payment.id_payment_request) return <span className="text-gray-400">—</span>;
    return canOpen
      ? <Link href={`/payment-requests/${encodeURIComponent(payment.id_payment_request)}`} className="break-all font-semibold text-brand-600 hover:underline dark:text-brand-300">{payment.id_payment_request}</Link>
      : <span className="break-all font-semibold">{payment.id_payment_request}</span>;
  };
  const statusOf = (payment: DomesticPurchasePayment) => (payment.status === null ? "—" : <PaymentStatusBadge status={payment.status} draft={!payment.da_gui} />);
  const costName = (payment: DomesticPurchasePayment) => [payment.ma_phi?.toUpperCase(), payment.ten_phi].filter(Boolean).join(" · ") || "—";

  return (
    <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.02]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5">
        <h2 className="text-sm font-bold text-gray-900 dark:text-white">{t("dpPayments")}</h2>
        {canCreate && (
          <Link href={`/payment-requests/new?trong_nuoc=${encodeURIComponent(detail.ma_hop_dong)}`}
            className="inline-flex min-h-10 items-center rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600">
            + {t("dpCreatePaymentRequest")}
          </Link>
        )}
      </div>

      {tiles.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 px-4 pt-3 sm:px-5 lg:grid-cols-4">
          {tiles.map(([label, value, tone]) => (
            <div key={label} className="min-w-0 rounded-xl bg-gray-50 px-3 py-2 dark:bg-gray-900/50">
              <dt className="truncate text-xs text-gray-500" title={label}>{label}</dt>
              <dd className={`break-words text-sm font-semibold ${tone}`}>{money(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {showAmounts && otherPaid > 0 && (
        <p className="px-4 pt-2 text-xs text-gray-500 sm:px-5">{t("dpPayOtherPaid", { amount: money(otherPaid) })}</p>
      )}

      {payments.length === 0 ? (
        <p className="px-4 py-4 text-sm text-gray-500 sm:px-5">{t("dpPaymentsEmpty")}</p>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-800 md:hidden">
            {payments.map((payment) => (
              <li key={payment.id_payment_cost} className="space-y-1 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {requestLink(payment)}
                  {statusOf(payment)}
                </div>
                <p className="break-words text-gray-800 dark:text-gray-200">{costName(payment)}</p>
                {payment.noi_dung && <p className="break-words text-xs text-gray-500">{payment.noi_dung}</p>}
                <p className="text-xs text-gray-500">
                  {[formatDate(payment.ngay_tao), showAmounts ? money(payment.so_tien) : ""].filter(Boolean).join(" · ")}
                </p>
              </li>
            ))}
          </ul>
          <div className="custom-scrollbar mt-3 hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] table-fixed text-left">
              <thead className="bg-gray-50 text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:bg-gray-900/50 dark:text-gray-400">
                <tr>
                  <th className="w-[18%] px-4 py-3">{t("dpPayRequest")}</th>
                  <th className="px-4 py-3">{t("dpPayCost")}</th>
                  <th className="w-[12%] px-4 py-3">{t("dpPayDate")}</th>
                  {showAmounts && <th className="w-[16%] px-4 py-3 text-right">{t("dpAmount")}</th>}
                  <th className="w-[16%] px-4 py-3">{t("dpPayStatus")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
                {payments.map((payment) => (
                  <tr key={payment.id_payment_cost} className="align-top">
                    <td className="px-4 py-3">{requestLink(payment)}</td>
                    <td className="px-4 py-3">
                      <p className="break-words text-gray-800 dark:text-gray-200">{costName(payment)}</p>
                      {payment.noi_dung && <p className="break-words text-xs text-gray-500">{payment.noi_dung}</p>}
                    </td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{formatDate(payment.ngay_tao) || "—"}</td>
                    {showAmounts && <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{money(payment.so_tien)}</td>}
                    <td className="px-4 py-3">{statusOf(payment)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="pb-2" />
    </section>
  );
}
