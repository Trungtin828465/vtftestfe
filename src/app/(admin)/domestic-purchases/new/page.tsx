"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import DomesticPurchaseForm, { draftErrorMessage } from "@/components/domestic/DomesticPurchaseForm";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { createDomesticPurchase, getDomesticPurchaseOptions, type DomesticPurchaseOptions } from "@/services/domesticPurchaseApi";
import { domesticPurchasePath, draftToInput, emptyDraft, todayInVietnam, validateDraft, type DomesticDraft } from "@/utils/domesticPurchase";

/** Tạo đơn mua trong nước (quyền domesticPurchases:edit). Chứng từ upload ở trang chi tiết sau khi lưu đơn. */
export default function NewDomesticPurchasePage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const router = useRouter();
  const { notify } = useSystemNotification();
  const { confirm } = useSystemConfirm();
  const canEdit = can("domesticPurchases", "edit");
  const showAmounts = can("purchaseAmounts");
  const canSeeSupplier = can("supplierContact");
  const [options, setOptions] = useState<DomesticPurchaseOptions | null>(null);
  const [loadError, setLoadError] = useState("");
  const [initial] = useState<DomesticDraft>(() => emptyDraft(todayInVietnam()));
  const [draft, setDraft] = useState<DomesticDraft>(initial);
  const [saving, setSaving] = useState(false);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(initial), [draft, initial]);
  const confirmLeave = useCallback(() => confirm({ title: t("dpLeaveTitle"), message: t("dpLeaveMessage"), confirmText: t("dpLeaveConfirm"), tone: "danger" }), [confirm, t]);
  const { allowLeave } = useLeaveGuard(dirty && !saving, confirmLeave);

  useEffect(() => {
    if (!canEdit) return;
    getDomesticPurchaseOptions().then(setOptions).catch((error) => setLoadError(error instanceof Error ? error.message : t("dpLoadError")));
  }, [canEdit, t]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const error = validateDraft(draft, showAmounts);
    if (error) {
      notify(draftErrorMessage(error, t), "warning");
      return;
    }
    setSaving(true);
    try {
      const created = await createDomesticPurchase(draftToInput(draft, showAmounts));
      notify(t("dpCreated", { contract: created.ma_hop_dong }), "success");
      allowLeave();
      router.push(domesticPurchasePath(created.ma_hop_dong));
    } catch (saveError) {
      notify(saveError instanceof Error ? saveError.message : t("dpSaveError"), "error");
      setSaving(false);
    }
  };

  if (!canEdit) {
    return <div className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">{t("dpNoEditPermission")}</div>;
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-5">
      <div className="min-w-0">
        <Link href="/domestic-purchases" className="text-sm text-brand-600 hover:underline dark:text-brand-300">← {t("domesticPurchases")}</Link>
        <h1 className="mt-1 text-lg font-semibold text-gray-800 dark:text-white/90 sm:text-xl md:text-2xl">{t("dpCreate")}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-sm:hidden">{t("dpCreateHint")}</p>
      </div>
      {loadError ? <p className="rounded-2xl border border-error-200 bg-error-50 p-4 text-sm text-error-700">{loadError}</p>
        : !options ? <p className="text-sm text-gray-500">{t("dpLoading")}</p>
          : (
            <>
              <DomesticPurchaseForm value={draft} onChange={setDraft} options={options} showAmounts={showAmounts} canSeeSupplier={canSeeSupplier} isNew disabled={saving} />
              <div className="flex flex-wrap justify-end gap-2">
                <Link href="/domestic-purchases" className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</Link>
                <button type="submit" disabled={saving} className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60">{saving ? t("dpSaving") : t("dpSaveOrder")}</button>
              </div>
            </>
          )}
    </form>
  );
}
