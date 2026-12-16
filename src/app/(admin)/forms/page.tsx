"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CustomerPicker } from "@/components/warehouse/IssueSlipDrawer";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import {
  downloadFrameworkContract, fetchFormPreviewHtml, listFormCustomers, listFormTemplates, type FormCustomer, type FormTemplate, type FormTemplateCode,
} from "@/services/formTemplateApi";
import { todayInVietnam } from "@/utils/domesticPurchase";
import { openHtmlTab } from "@/utils/openHtmlTab";

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

/**
 * Tab Biểu mẫu (quyền formTemplates — người dùng chốt 04/12/2026): các mẫu chứng từ HTML của hệ thống (ĐNTT, YCN, YCX, biên bản kiểm kê, hợp đồng mua /
 * bán / nguyên tắc). CHỈ XEM — mẫu nằm trong code BE (src/templates/bieu-mau/), chứng từ thật in / tải đều điền vào đúng các mẫu này. Xem trước
 * bằng dữ liệu mẫu trong khung bên phải (hoặc mở tab mới để In / Tải PDF). Hợp đồng nguyên tắc: chọn khách → tải Word để ký. Mẫu đang xem nằm trên
 * URL (?mau=).
 */
export default function FormsPage() {
  return <Suspense fallback={null}><FormsContent /></Suspense>;
}

function FormsContent() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { notify } = useSystemNotification();
  const canView = can("formTemplates");
  const [templates, setTemplates] = useState<FormTemplate[] | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ code: FormTemplateCode; html: string } | null>(null);
  const [previewError, setPreviewError] = useState("");
  const selected = (templates || []).find((item) => item.ma === searchParams.get("mau")) || templates?.[0] || null;

  useEffect(() => {
    if (!canView) return;
    let active = true;
    listFormTemplates()
      .then((data) => { if (active) { setTemplates(data); setError(""); } })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : t("fmLoadError")); });
    return () => { active = false; };
  }, [canView, t]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    fetchFormPreviewHtml(selected.ma)
      .then((html) => { if (active) { setPreview({ code: selected.ma, html }); setPreviewError(""); } })
      .catch((loadError) => { if (active) setPreviewError(loadError instanceof Error ? loadError.message : t("fmLoadError")); });
    return () => { active = false; };
  }, [selected, t]);

  if (!canView) {
    return <div className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">{t("fmNoPermission")}</div>;
  }

  const choose = (code: FormTemplateCode) => router.replace(`/forms?mau=${code}`, { scroll: false });
  const openTab = async () => {
    if (!selected) return;
    try {
      if ((await openHtmlTab(() => fetchFormPreviewHtml(selected.ma), t("whFormLoading"))) === "blocked") notify(t("prPrintBlocked"), "error");
    } catch (openError) {
      notify(openError instanceof Error ? openError.message : String(openError), "error");
    }
  };
  const html = preview && selected && preview.code === selected.ma ? preview.html : null;

  return (
    <div className="space-y-5">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold text-gray-800 dark:text-white/90 sm:text-xl md:text-2xl">{t("fmMenu")}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-sm:hidden">{t("fmPageHint")}</p>
      </div>
      {error && <p className="rounded-2xl border border-error-200 bg-error-50 p-4 text-sm text-error-700">{error}</p>}
      {!templates && !error && <p className="text-sm text-gray-500">{t("dpLoading")}</p>}
      {templates && selected && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <nav aria-label={t("fmMenu")} className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 lg:content-start">
            {templates.map((item) => (
              <button key={item.ma} type="button" onClick={() => choose(item.ma)} aria-current={item.ma === selected.ma ? "page" : undefined}
                className={`min-w-0 rounded-xl border px-3 py-2.5 text-left ${item.ma === selected.ma ? "border-brand-300 bg-brand-50 dark:border-brand-500/40 dark:bg-brand-500/10" : "border-gray-200 bg-white hover:bg-gray-50 dark:border-gray-800 dark:bg-white/[0.02] dark:hover:bg-white/[0.04]"}`}>
                <span className="flex min-w-0 items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-semibold text-gray-900 dark:text-white">{t(`fmName_${item.ma}`)}</span>
                  <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-gray-600 dark:bg-gray-800 dark:text-gray-300">{t(`fmKind_${item.kieu}`)}</span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-gray-500">{t(`fmUse_${item.ma}`)}</span>
              </button>
            ))}
          </nav>

          <section className="min-w-0 space-y-3">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.02] sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-gray-900 dark:text-white">{t(`fmName_${selected.ma}`)}</h2>
                  <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{t("fmUsedAt")}: {t(`fmUse_${selected.ma}`)}</p>
                  <p className="mt-1 break-all text-xs text-gray-400">{t("fmFile")}: <code>{selected.file}</code></p>
                </div>
                <button type="button" onClick={() => void openTab()} className="min-h-9 rounded-lg border border-brand-200 px-3 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 dark:border-brand-500/30 dark:text-brand-300">{t("fmOpenTab")}</button>
              </div>
              <p className="mt-2 text-xs text-gray-400">{t("fmViewOnlyHint")}</p>
              {selected.ma === "hop-dong-nguyen-tac" && <FrameworkContractForm />}
            </div>
            {previewError ? <p className="rounded-2xl border border-error-200 bg-error-50 p-4 text-sm text-error-700">{previewError}</p>
              : !html ? <p className="text-sm text-gray-500">{t("dpLoading")}</p>
                : (
                  <iframe
                    key={selected.ma}
                    title={t(`fmName_${selected.ma}`)}
                    srcDoc={html}
                    sandbox="allow-scripts allow-modals allow-popups allow-downloads"
                    className="h-[75vh] w-full rounded-2xl border border-gray-200 bg-white dark:border-gray-800"
                  />
                )}
          </section>
        </div>
      )}
    </div>
  );
}

/** Hợp đồng nguyên tắc: chọn khách (danh mục khách hàng), số + ngày ký (tuỳ chọn) → tải file Word điền sẵn để sửa / ký. */
function FrameworkContractForm() {
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const [customers, setCustomers] = useState<FormCustomer[] | null>(null);
  const [customer, setCustomer] = useState("");
  const [number, setNumber] = useState("");
  const [day, setDay] = useState(() => todayInVietnam());
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    listFormCustomers()
      .then((data) => { if (active) setCustomers(data); })
      .catch((error) => { if (active) notify(error instanceof Error ? error.message : t("fmLoadError"), "error"); });
    return () => { active = false; };
  }, [notify, t]);

  const download = async () => {
    if (!customer) {
      notify(t("fmChooseCustomer"), "warning");
      return;
    }
    if (downloading) return;
    setDownloading(true);
    try {
      const { blob, fileName } = await downloadFrameworkContract({ khach: customer, so: number.trim(), ngay: day });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(t("dpContractDownloaded", { file: fileName }), "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : t("dpContractDownloadError"), "error");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mt-4 border-t border-gray-100 pt-4 dark:border-gray-800">
      <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t("fmFrameworkTitle")}</h3>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_10rem_auto] xl:items-end">
        <div className="min-w-0 text-sm font-medium text-gray-700 dark:text-gray-300">
          <span>{t("slCustomer")} <span className="text-error-500">*</span></span>
          <CustomerPicker customers={customers || []} value={customer} disabled={!customers || downloading} onChange={setCustomer} />
        </div>
        <label className="block min-w-0 text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("fmContractNo")}
          <input value={number} onChange={(event) => setNumber(event.target.value)} maxLength={100} placeholder={t("fmContractNoPlaceholder")} className={`mt-1 ${INPUT}`} />
        </label>
        <label className="block min-w-0 text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("fmSignDate")}
          <input type="date" value={day} onChange={(event) => setDay(event.target.value)} className={`mt-1 ${INPUT}`} />
        </label>
        <button type="button" onClick={() => void download()} disabled={downloading} className="h-10 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60">
          {downloading ? t("dpContractDownloading") : t("fmDownloadWord")}
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-400">{t("fmFrameworkHint")}</p>
    </div>
  );
}
