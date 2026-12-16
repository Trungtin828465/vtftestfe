"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { fetchLabelsHtml, getLabelEligibility, setLabelsPrinted, type LabelEligibility } from "@/services/receivingApi";
import type { Shipment, ShipmentJourneyFilter } from "@/types/shipment";
import { MAX_LABEL_CONTRACTS, filterLabelCandidates, labelCandidates, splitLabelTabs, type LabelCandidate } from "@/utils/bulkLabels";
import { shipmentJourney } from "@/utils/shipmentJourney";

type Tab = "toPrint" | "printed" | "blocked";
type Stage = "all" | ShipmentJourneyFilter;
type LabelWindow = Window & { LABEL_PDF?: (button: null) => Promise<boolean> };

const TABS: Array<{ value: Tab; labelKey: string }> = [
  { value: "toPrint", labelKey: "blTabToPrint" },
  { value: "printed", labelKey: "blTabPrinted" },
  { value: "blocked", labelKey: "blTabBlocked" },
];

const STAGES: Array<{ value: Stage; labelKey: string }> = [
  { value: "all", labelKey: "blAll" },
  { value: "not_arrived", labelKey: "onTheWayToVn" },
  { value: "arrived", labelKey: "arrivedAtPort" },
];

const stageOf = (shipment: Shipment): Stage => shipmentJourney(shipment) || "all";
const PRINTED_AT = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const formatPrintedAt = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : PRINTED_AT.format(date);
};
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Nút "In tem phụ nhiều HĐ" ở trang chủ (người dùng chốt 07/12/2026). Hộp hai bên: trái chọn hợp đồng theo 3 tab — **In tem** (đủ điều kiện, chưa in) ·
 * **Đã in** (mua_hang.ngay_in_tem, gỡ được khi bấm nhầm) · **Chưa đủ dữ liệu** (lý do từ BE); phải là thiết kế tem của các hợp đồng đang chọn (trang tem
 * chỉ xem của BE trong iframe). Bấm "Tải file in" ở dưới: tải PDF (mỗi tem một trang, LABEL_PDF trong khung xem trước) rồi đánh dấu đã in → danh sách
 * đổi. Chỉ đơn chưa hoàn thành; điều kiện in = BE GET /api/kho/tem-phu/du-dieu-kien. Tải / gỡ cần quyền In tem phụ (auxLabelPrint — vận chuyển có
 * sẵn), người khác chỉ xem. Bảng đơn hàng giữ nguyên; tem một đơn vẫn ở nút "Tem phụ" tab Nhập kho (AuxLabelButton).
 */
export default function BulkLabelButton({ shipments, disabled }: { shipments: Shipment[]; disabled?: boolean }) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { confirm } = useSystemConfirm();
  const { notify } = useSystemNotification();
  const canPrint = can("auxLabelPrint", "edit");
  const frameRef = useRef<HTMLIFrameElement>(null);

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("toPrint");
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState<Stage>("all");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<"download" | "unmark" | null>(null);
  const [eligibility, setEligibility] = useState<LabelEligibility[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  // Khung xem trước: HTML / lỗi gắn với khoá = danh sách hợp đồng đang chọn (đổi chọn → khoá mới → đang tải).
  const [preview, setPreview] = useState<{ key: string; html: string } | null>(null);
  const [previewError, setPreviewError] = useState<{ key: string; message: string } | null>(null);
  const [loadedKey, setLoadedKey] = useState("");

  const checkEligibility = useCallback(async () => {
    setChecking(true);
    setCheckError("");
    try {
      setEligibility(await getLabelEligibility());
    } catch (error) {
      setCheckError(errorText(error));
    } finally {
      setChecking(false);
    }
  }, []);

  const tabs = useMemo(
    () => (open && eligibility ? splitLabelTabs(labelCandidates(shipments), eligibility) : { toPrint: [], printed: [], blocked: [] }),
    [open, eligibility, shipments],
  );
  const list: LabelCandidate[] = tabs[tab];
  const visible = useMemo(
    () => filterLabelCandidates(list, query).filter((item) => stage === "all" || stageOf(item.shipment) === stage),
    [list, query, stage],
  );
  const selectable = tab !== "blocked";
  const chosen = useMemo(() => (selectable ? list.filter((item) => selected.has(item.contract)) : []), [list, selected, selectable]);
  const contracts = useMemo(() => chosen.map((item) => item.contract), [chosen]);
  const previewKey = contracts.join("|");
  const labelCount = chosen.reduce((sum, item) => sum + item.lines, 0);
  const allVisibleChosen = visible.length > 0 && visible.every((item) => selected.has(item.contract));
  const previewHtml = preview && preview.key === previewKey ? preview.html : "";
  const previewFailed = previewError && previewError.key === previewKey ? previewError.message : "";
  const previewReady = Boolean(previewHtml) && loadedKey === previewKey;

  // Dựng lại khung xem trước khi đổi hợp đồng chọn (chờ 350 ms để tick liên tiếp chỉ tải một lần).
  useEffect(() => {
    if (!open || !previewKey) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetchLabelsHtml(previewKey.split("|"), { preview: true })
        .then((html) => { if (!cancelled) setPreview({ key: previewKey, html }); })
        .catch((error) => { if (!cancelled) setPreviewError({ key: previewKey, message: errorText(error) }); });
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [open, previewKey]);

  const openDialog = () => {
    setOpen(true);
    void checkEligibility();
  };

  const close = () => {
    if (busy) return;
    setOpen(false);
  };

  const switchTab = (next: Tab) => {
    setTab(next);
    setSelected(new Set());
  };

  const toggle = (contract: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(contract)) next.delete(contract);
      else if (next.size >= MAX_LABEL_CONTRACTS) notify(t("blTooMany", { max: MAX_LABEL_CONTRACTS }), "error");
      else next.add(contract);
      return next;
    });
  };

  const toggleVisible = () => {
    setSelected((current) => {
      const next = new Set(current);
      if (allVisibleChosen) {
        visible.forEach((item) => next.delete(item.contract));
        return next;
      }
      for (const item of visible) {
        if (next.size >= MAX_LABEL_CONTRACTS) {
          notify(t("blTooMany", { max: MAX_LABEL_CONTRACTS }), "error");
          break;
        }
        next.add(item.contract);
      }
      return next;
    });
  };

  // Tải file in: PDF vector từ khung xem trước (đúng tem đang thấy), tải xong mới đánh dấu đã in.
  const download = async () => {
    const frame = frameRef.current?.contentWindow as LabelWindow | null | undefined;
    if (busy || !canPrint || !previewReady || typeof frame?.LABEL_PDF !== "function") return;
    setBusy("download");
    try {
      if (!(await frame.LABEL_PDF(null))) return;
      await setLabelsPrinted(contracts, true);
      notify(t("blPrintedDone", { count: contracts.length }), "success");
      setSelected(new Set());
      await checkEligibility();
    } catch (error) {
      notify(errorText(error), "error");
    } finally {
      setBusy(null);
    }
  };

  const unmark = async () => {
    if (busy || !canPrint || !contracts.length) return;
    const ok = await confirm({
      title: t("blUnmarkTitle"),
      message: t("blUnmarkMessage", { count: contracts.length, list: contracts.join(", ") }),
      confirmText: t("blUnmark"),
      tone: "danger",
    });
    if (!ok) return;
    setBusy("unmark");
    try {
      await setLabelsPrinted(contracts, false);
      notify(t("blUnmarkDone", { count: contracts.length }), "success");
      setSelected(new Set());
      await checkEligibility();
    } catch (error) {
      notify(errorText(error), "error");
    } finally {
      setBusy(null);
    }
  };

  const tabCount = (value: Tab) => (eligibility ? tabs[value].length : null);

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        disabled={disabled}
        title={t("blHint")}
        className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-brand-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-600 shadow-sm transition hover:bg-brand-50 disabled:opacity-60 dark:border-brand-500/40 dark:bg-transparent dark:text-brand-300 dark:hover:bg-brand-500/10 md:min-h-10 md:px-4 md:py-2 md:text-sm"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.6 13.4 12 22l-9-9V4h9z" /><circle cx="7.5" cy="8.5" r="1.5" />
        </svg>
        {t("blButton")}
      </button>

      <Modal
        isOpen={open}
        onClose={close}
        showCloseButton={false}
        contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
        className="mx-2 my-2 flex h-[94dvh] max-w-7xl flex-col overflow-hidden sm:mx-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-gray-900 dark:text-white">{t("blTitle")}</h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 max-sm:hidden">{t("blSubtitle")}</p>
          </div>
          <button type="button" onClick={close} aria-label={t("close")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Trái: chọn hợp đồng (điện thoại: nửa trên). */}
          <section className="flex max-h-[45%] min-h-0 flex-col border-b border-gray-100 dark:border-gray-800 lg:max-h-none lg:w-[400px] lg:shrink-0 lg:border-b-0 lg:border-r">
            <div className="flex gap-1 border-b border-gray-100 px-3 pt-2 dark:border-gray-800" role="tablist">
              {TABS.map((item) => {
                const count = tabCount(item.value);
                const active = tab === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchTab(item.value)}
                    className={`-mb-px min-w-0 flex-1 truncate border-b-2 px-1.5 pb-2 text-xs font-semibold transition sm:text-sm ${active ? "border-brand-500 text-brand-600 dark:text-brand-300" : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"}`}
                  >
                    {t(item.labelKey)}{count !== null && <span className={`ml-1 ${item.value === "blocked" && count ? "text-warning-600 dark:text-warning-400" : ""}`}>({count})</span>}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 px-3 py-2.5">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("blSearch")}
                aria-label={t("blSearch")}
                className="h-10 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {STAGES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setStage(item.value)}
                    aria-pressed={stage === item.value}
                    className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition ${stage === item.value ? "bg-brand-500 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-gray-300"}`}
                  >
                    {t(item.labelKey)}
                  </button>
                ))}
                {selectable && (
                  <button type="button" onClick={toggleVisible} disabled={!visible.length} className="ml-auto h-7 px-1 text-[11px] font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-50 dark:text-brand-300">
                    {allVisibleChosen ? t("blUnselectVisible") : t("blSelectVisible")}
                  </button>
                )}
              </div>
            </div>

            <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto border-t border-gray-100 dark:border-gray-800">
              {checking && !eligibility ? (
                <div className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-gray-400">
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                  {t("blChecking")}
                </div>
              ) : checkError && !eligibility ? (
                <div className="space-y-2 px-5 py-8 text-center">
                  <p className="break-words text-sm text-error-600 dark:text-error-400">{checkError}</p>
                  <button type="button" onClick={() => void checkEligibility()} className="h-9 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("blRetry")}</button>
                </div>
              ) : !list.length ? (
                <p className="px-5 py-10 text-center text-sm text-gray-400">{t(tab === "toPrint" ? "blEmpty" : tab === "printed" ? "blEmptyPrinted" : "blEmptyBlocked")}</p>
              ) : !visible.length ? (
                <p className="px-5 py-10 text-center text-sm text-gray-400">{t("noData")}</p>
              ) : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {visible.map((item) => {
                    const checked = selectable && selected.has(item.contract);
                    const itemStage = stageOf(item.shipment);
                    const printedAt = "printedAt" in item ? String(item.printedAt) : "";
                    const reasons = "reasons" in item ? (item.reasons as string[]) : [];
                    const body = (
                      <>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <span className="break-all font-mono text-sm font-semibold text-gray-900 dark:text-white">{item.contract}</span>
                            {itemStage !== "all" && <span className="text-[11px] text-gray-500 dark:text-gray-400">{t(STAGES.find((s) => s.value === itemStage)?.labelKey || "blAll")}</span>}
                          </span>
                          {item.supplier && <span className="block truncate text-xs text-gray-600 dark:text-gray-300" title={item.supplier}>{item.supplier}</span>}
                          {item.containers.length > 0 && <span className="block break-all text-[11px] text-gray-400">{item.containers.join(", ")}</span>}
                          {printedAt && <span className="mt-0.5 block text-[11px] font-semibold text-success-600 dark:text-success-400">{t("blPrintedAt", { time: formatPrintedAt(printedAt) })}</span>}
                          {reasons.length > 0 && <span className="mt-0.5 block break-words text-[11px] text-warning-700 dark:text-warning-400">{reasons.join(" · ")}</span>}
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">{t("blLabels", { count: item.lines })}</span>
                      </>
                    );
                    return (
                      <li key={item.contract}>
                        {selectable ? (
                          <label className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 ${checked ? "bg-brand-50/60 dark:bg-brand-500/10" : "hover:bg-gray-50 dark:hover:bg-white/[0.02]"}`}>
                            <input type="checkbox" checked={checked} onChange={() => toggle(item.contract)} className="mt-1 h-4 w-4 shrink-0" />
                            {body}
                          </label>
                        ) : (
                          <div className="flex items-start gap-3 px-3 py-2.5">{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* Phải: thiết kế tem của các hợp đồng đang chọn (trang tem chỉ xem của BE). */}
          <section className="relative flex min-h-0 flex-1 flex-col bg-gray-100 dark:bg-gray-950">
            {!selectable ? (
              <p className="m-auto max-w-sm px-6 text-center text-sm text-gray-500 dark:text-gray-400">{t("blBlockedHint")}</p>
            ) : !contracts.length ? (
              <p className="m-auto max-w-sm px-6 text-center text-sm text-gray-500 dark:text-gray-400">{t("blPreviewEmpty")}</p>
            ) : previewFailed ? (
              <p className="m-auto max-w-md break-words px-6 text-center text-sm text-error-600 dark:text-error-400">{previewFailed}</p>
            ) : (
              <>
                {previewHtml && (
                  <iframe
                    key={previewKey}
                    ref={frameRef}
                    title={t("blPreviewTitle")}
                    srcDoc={previewHtml}
                    onLoad={() => setLoadedKey(previewKey)}
                    className="absolute inset-0 h-full w-full border-0"
                  />
                )}
                {!previewReady && (
                  <div className="absolute inset-0 flex items-center justify-center gap-2 bg-gray-100/70 text-sm text-gray-500 dark:bg-gray-950/70 dark:text-gray-400">
                    <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                    {t("rcvLabelLoading")}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <p className="min-w-0 text-xs text-gray-600 dark:text-gray-300">
            {chosen.length ? t("blSelected", { count: chosen.length, lines: labelCount }) : selectable ? t("blNoneSelected") : ""}
            {chosen.length > 0 && (
              <button type="button" onClick={() => setSelected(new Set())} className="ml-2 font-semibold text-gray-500 underline hover:text-gray-700 dark:text-gray-400">{t("blClear")}</button>
            )}
            {!canPrint && <span className="mt-0.5 block text-gray-400">{t("blViewOnly")}</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={close} disabled={Boolean(busy)} className="h-10 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-gray-600 disabled:opacity-60 dark:border-gray-700 dark:text-gray-300">{t("close")}</button>
            {canPrint && tab === "printed" && (
              <button type="button" onClick={() => void unmark()} disabled={Boolean(busy) || !chosen.length} className="h-10 whitespace-nowrap rounded-xl border border-error-200 px-4 text-sm font-semibold text-error-600 hover:bg-error-50 disabled:opacity-60 dark:border-error-500/40 dark:text-error-400 dark:hover:bg-error-500/10">
                {busy === "unmark" ? t("blUnmarking") : t("blUnmark")}
              </button>
            )}
            {canPrint && selectable && (
              <button type="button" onClick={() => void download()} disabled={Boolean(busy) || !chosen.length || !previewReady} className="h-10 whitespace-nowrap rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60">
                {busy === "download" ? t("blDownloading") : tab === "printed" ? t("blDownloadAgain") : t("blDownload")}
              </button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
