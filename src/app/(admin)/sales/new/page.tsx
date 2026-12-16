"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import SalesCartForm, { salesDraftErrorMessage } from "@/components/sales/SalesCartForm";
import { SalesDraftPipeline } from "@/components/sales/SalesPipeline";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { createSalesOrder, getSalesOptions, listSalesStock, listSeaStock, type SalesCustomer } from "@/services/salesApi";
import { todayInVietnam } from "@/utils/domesticPurchase";
import {
  draftToInput, groupStockTypes, lineFromSea, lineFromStock, lotKey, parseSeaSelection, parseSelection, parseTypeSelection, salesOrderPath, stockTypeKey, suggestLot,
  validateDraft, type SalesDraft, type SalesLineDraft,
} from "@/utils/salesOrder";

/**
 * Tạo đơn bán từ các lô chọn ở tồn kho (/sales/new?chon=kho|lô,…) hoặc hàng trên biển (/sales/new?bien=<dòng container>,… — BE phần I: bán cả dòng container,
 * không nhập kho / không YCX) — quyền salesOrders:edit. Chứng từ / hợp đồng ở trang chi tiết sau khi lưu.
 */
export default function NewSalesOrderPage() {
  return <Suspense fallback={null}><NewSalesOrderContent /></Suspense>;
}

function NewSalesOrderContent() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { notify } = useSystemNotification();
  const { confirm } = useSystemConfirm();
  const canEdit = can("salesOrders", "edit");
  const selection = useMemo(() => parseSelection(searchParams.get("chon")), [searchParams]);
  // Tab Hàng trong kho gửi LOẠI sản phẩm (?loai=tên|tên — người dùng chốt 10/12/2026): mỗi loại một dòng với lô gợi ý HSD gần nhất, đổi lô ở giỏ hàng.
  const typeSelection = useMemo(() => parseTypeSelection(searchParams.get("loai")), [searchParams]);
  const seaSelection = useMemo(() => parseSeaSelection(searchParams.get("bien")), [searchParams]);
  const atSea = seaSelection.length > 0;
  // Quay lại đúng tab đã chọn hàng (tab trên biển là /sales — tab đầu, người dùng chốt 14/12/2026).
  const backHref = atSea ? "/sales" : "/sales?tab=kho";
  const [customers, setCustomers] = useState<SalesCustomer[] | null>(null);
  const [draft, setDraft] = useState<SalesDraft | null>(null);
  const [initial, setInitial] = useState("");
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const dirty = draft !== null && JSON.stringify(draft) !== initial;
  const confirmLeave = useCallback(() => confirm({ title: t("dpLeaveTitle"), message: t("dpLeaveMessage"), confirmText: t("dpLeaveConfirm"), tone: "danger" }), [confirm, t]);
  const { allowLeave } = useLeaveGuard(dirty && !saving, confirmLeave);

  useEffect(() => {
    if (!canEdit) return;
    let active = true;
    Promise.all([getSalesOptions(), atSea ? listSeaStock() : listSalesStock()])
      .then(([options, stock]) => {
        if (!active) return;
        const stockRows = stock as Awaited<ReturnType<typeof listSalesStock>>;
        const typeLines = (): SalesLineDraft[] => {
          const groups = new Map(groupStockTypes(stockRows).map((group) => [group.key, group]));
          return typeSelection.map((name) => suggestLot(groups.get(stockTypeKey(name))?.rows || []))
            .filter((row): row is (typeof stockRows)[number] => Boolean(row)).map(lineFromStock);
        };
        const lines = atSea
          ? (stock as Awaited<ReturnType<typeof listSeaStock>>).filter((row) => seaSelection.includes(row.id_chi_tiet_container)).map(lineFromSea)
          : typeSelection.length ? typeLines() : stockRows.filter((row) => new Set(selection).has(lotKey(row))).map(lineFromStock);
        const next: SalesDraft = {
          ma_hop_dong: "", ngay_hop_dong: todayInVietnam(), id_khach_hang: "", ghi_chu: "", hinh_thuc_ban: atSea ? "tren_bien" : "trong_kho", giao_hang: "cong_ty",
          lines,
        };
        setCustomers(options.customers);
        setDraft(next);
        setInitial(JSON.stringify(next));
        const wanted = atSea ? seaSelection.length : typeSelection.length || selection.length;
        if (wanted && next.lines.length < wanted) notify(t("slSomeLotsGone"), "warning");
      })
      .catch((error) => { if (active) setLoadError(error instanceof Error ? error.message : t("slLoadError")); });
    return () => { active = false; };
  }, [canEdit, selection, typeSelection, seaSelection, atSea, notify, t]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft || saving) return;
    const error = validateDraft(draft);
    if (error) {
      notify(salesDraftErrorMessage(error, t), "warning");
      return;
    }
    setSaving(true);
    try {
      const created = await createSalesOrder(draftToInput(draft, true));
      notify(t("slCreated", { code: created.ma_hop_dong }), "success");
      allowLeave();
      router.push(salesOrderPath(created.ma_hop_dong));
    } catch (saveError) {
      notify(saveError instanceof Error ? saveError.message : t("slSaveError"), "error");
      setSaving(false);
    }
  };

  // Tóm tắt giỏ hàng cho node đang làm (theo lúc nhập).
  const pipelineSummary = { atSea };

  if (!canEdit) {
    return <div className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">{t("slNoEditPermission")}</div>;
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      <div className="min-w-0">
        <Link href={backHref} className="text-sm text-brand-600 hover:underline dark:text-brand-300">← {t("slMenu")}</Link>
        <h1 className="mt-1 text-lg font-semibold text-gray-800 dark:text-white/90 sm:text-xl md:text-2xl">{t("slCreateTitle")}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-sm:hidden">{t("slCreateHint")}</p>
      </div>
      {loadError ? <p className="rounded-2xl border border-error-200 bg-error-50 p-4 text-sm text-error-700">{loadError}</p>
        : !draft || !customers ? <p className="text-sm text-gray-500">{t("dpLoading")}</p>
          : (
            // Node quy trình như trang chi tiết đơn / form tạo YCX (người dùng chốt 09/12/2026): từ lg thanh dọc bên trái (dính khi cuộn), màn hẹp thanh ngang trên form.
            <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-5 xl:grid-cols-[17rem_minmax(0,1fr)]">
              <SalesDraftPipeline variant="rail" {...pipelineSummary}
                className="hidden self-start rounded-xl bg-gray-50/70 px-2 py-3 dark:bg-white/[0.02] lg:sticky lg:top-[90px] lg:block" />
              <div className="@container min-w-0 space-y-5">
                <SalesDraftPipeline {...pipelineSummary} className="lg:hidden" />
                <SalesCartForm value={draft} onChange={setDraft} customers={customers} onCustomersChange={setCustomers} isNew disabled={saving} />
                <div className="flex flex-wrap justify-end gap-2">
                  <Link href={backHref} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</Link>
                  <button type="submit" disabled={saving} className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60">{saving ? t("dpSaving") : t("slSaveOrder")}</button>
                </div>
              </div>
            </div>
          )}
    </form>
  );
}
