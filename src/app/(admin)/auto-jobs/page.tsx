"use client";

// Công cụ hỗ trợ › Chạy thử việc tự động (người dùng chốt 27/11/2026: trang test, chỉ tài khoản users.id = 1 thấy — BE cũng chặn). Mỗi việc của lượt
// 8h sáng một nút (đồng bộ chứng từ, phân bổ hàng vào container, nhắc hàng sắp về) + nút chạy cả lượt. BE chạy nền trong hàng đợi chung với lượt 8h;
// trang hỏi tiến độ 2 giây / lần khi đang chạy. Sheet ETA / Eir-Logs không còn ở lượt 8h (BE đồng bộ nền mỗi khi DB đổi — người dùng chốt 30/11/2026);
// mục riêng "Xuất Google Sheet" có 2 nút bấm tay (người dùng chốt 04/12/2026): ghi đè cột của hệ thống bằng dữ liệu mới nhất, không xoá dòng /
// cột người dùng tự thêm (BE etaSpreadsheetSyncService.syncAllEtaRows / transportSpreadsheetSyncService.syncAllContracts).
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  DAILY_JOB_TEST_USER_ID, fetchDailyJobStatus, runDailyJob, type DailyJobResult, type DailyJobStatus, type DailyJobStep,
} from "@/services/dailyJobApi";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

const STEPS: DailyJobStep[] = ["documents", "allocation", "reminders"];
const SHEET_STEPS: DailyJobStep[] = ["eta", "eirLogs"];
// Chạy một lần sau khi deploy (BE DEPLOY.md 8.63, người dùng chốt 07/12/2026): chuyển thư mục Drive cũ sang cấu trúc mới.
const ONCE_STEPS: DailyJobStep[] = ["driveFolders"];
const POLL_MS = 2000;

const time = (value: string | null) => (value ? new Date(value).toLocaleString("vi-VN", { hour12: false }) : "—");
const num = (value: unknown) => Number(value ?? 0).toLocaleString("vi-VN");

export default function AutoJobsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const allowed = user?.id === DAILY_JOB_TEST_USER_ID;
  const [status, setStatus] = useState<DailyJobStatus | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [starting, setStarting] = useState<DailyJobStep | "all" | null>(null);

  useEffect(() => {
    if (user && !allowed) router.replace("/");
  }, [allowed, router, user]);

  const load = useCallback(async () => {
    try {
      setStatus(await fetchDailyJobStatus());
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t("autoJobsLoadError"));
    }
  }, [t]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  // Đang chạy: hỏi tiến độ định kỳ tới khi xong.
  const running = Boolean(status?.busy || status?.lastRun?.running);
  useEffect(() => {
    if (!allowed || !running) return undefined;
    const timer = window.setInterval(() => { void load(); }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [allowed, load, running]);

  const start = async (step: DailyJobStep | "all") => {
    if (running || starting) return;
    setStarting(step);
    setNotice("");
    setError("");
    try {
      setStatus(await runDailyJob(step));
      setNotice(t("autoJobsStartedNotice"));
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : t("autoJobsLoadError"));
      void load();
    } finally {
      setStarting(null);
    }
  };

  const describe = (result: DailyJobResult) => {
    if (result.error) {
      return `${t("autoJobsErrorLabel")}${result.attempts && result.attempts > 1 ? ` (${t("autoJobsAttempts", { count: result.attempts })})` : ""}: ${result.error}`;
    }
    const value = result.value || {};
    if (typeof value.skipped === "string") return t("autoJobsSkipped", { reason: value.skipped });
    switch (result.key) {
      // Cùng câu kết quả với nút "Chạy ngay" ở trang Đồng bộ chứng từ (hai nút chạy cùng một hàm BE).
      case "documents": return t("documentSyncAutoRunResult", {
        scanned: num(value.scannedFiles), newFiles: num(value.newFiles), accepted: num(value.accepted), renamed: num(value.renamed),
        skipped: num(value.skipped), failed: num(value.failed), removed: num(value.removed),
      }) + (typeof value.removeError === "string" && value.removeError ? ` ${t("autoJobsRemoveCheckFailed", { error: value.removeError })}` : "");
      case "allocation": return t("autoJobsResult_allocation", { allocated: num(value.allocated), checked: num(value.checked), codes: num(value.codes) });
      case "reminders": return t("autoJobsResult_reminders", { checked: num(value.checked), sent: num(value.sent) });
      case "eta": return t("autoJobsResult_eta", { rows: num(value.rows), updated: num(value.updated), appended: num(value.appended) });
      case "eirLogs": return t("autoJobsResult_eirLogs", {
        contracts: num(Array.isArray(value.contracts) ? value.contracts.length : 0), written: num(value.written), deleted: num(value.deleted),
      });
      case "driveFolders": return t("autoJobsResult_driveFolders", {
        moved: num(value.phieu), already: num(value.daDung), skipped: num(value.boQua), orders: num(value.donBan), frameworks: num(value.hdnt),
        cleaned: num(value.donDep), failed: num(value.loi), renamed: num(value.tenFile), copies: num(value.banSao),
      }) + (Array.isArray(value.ghiChu) && value.ghiChu.length ? ` — ${value.ghiChu.join("; ")}` : "");
      default: return "";
    }
  };

  if (!allowed) return null;
  const lastRun = status?.lastRun || null;
  const buttonClass = "inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto";
  const spinner = <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" />;

  // Thẻ một việc: tên, mô tả, nút chạy (đang chạy thì quay vòng).
  const renderStep = (step: DailyJobStep) => {
    const isCurrent = lastRun?.running && lastRun.current === step;
    return (
      <li key={step} className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
        <div className="min-w-0">
          <p className="font-semibold text-gray-900 dark:text-white">{t(`autoJobsStep_${step}`)}</p>
          <p className="mt-1 break-words text-sm text-gray-500 dark:text-gray-400">{t(`autoJobsStepDesc_${step}`)}</p>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void start(step)} disabled={running || Boolean(starting)} aria-busy={starting === step || isCurrent}
            className={`${buttonClass} border border-brand-200 bg-brand-50 text-brand-600 hover:bg-brand-100 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300`}>
            {(starting === step || isCurrent) && spinner}{isCurrent ? t("autoJobsRunning") : t("autoJobsRun")}
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 md:space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white sm:text-xl md:text-2xl">{t("autoJobsMenu")}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-sm:hidden">{t("autoJobsDescription")}</p>
        </div>
        <button type="button" onClick={() => void start("all")} disabled={running || Boolean(starting)} aria-busy={starting === "all"}
          className={`${buttonClass} bg-brand-500 text-white hover:bg-brand-600`}>
          {starting === "all" && spinner}{t("autoJobsRunAll")}
        </button>
      </div>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{t("autoJobsTestOnly")}</p>
      {notice && <div className="rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300">{notice}</div>}
      {error && <div className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">{error}</div>}

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {STEPS.map(renderStep)}
      </ul>

      <section className="flex flex-col gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-gray-900 dark:text-white">{t("autoJobsSheetsTitle")}</h2>
          <p className="mt-1 break-words text-sm text-gray-500 dark:text-gray-400">{t("autoJobsSheetsDescription")}</p>
        </div>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {SHEET_STEPS.map(renderStep)}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-gray-900 dark:text-white">{t("autoJobsOnceTitle")}</h2>
          <p className="mt-1 break-words text-sm text-gray-500 dark:text-gray-400">{t("autoJobsOnceDescription")}</p>
        </div>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {ONCE_STEPS.map(renderStep)}
        </ul>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-gray-900 dark:text-white">{t("autoJobsLastRun")}</h2>
          <button type="button" onClick={() => void load()} className="min-h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-white/[0.04]">{t("autoJobsReload")}</button>
        </div>
        {!lastRun ? (
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{t("autoJobsNoRun")}</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
              {t(lastRun.trigger === "manual" ? "autoJobsTriggerManual" : "autoJobsTriggerSchedule")} · {t("autoJobsStartedAt", { time: time(lastRun.startedAt) })}
              {" · "}{lastRun.running ? t("autoJobsInProgress") : t("autoJobsFinishedAt", { time: time(lastRun.finishedAt) })}
            </p>
            <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-800">
              {lastRun.steps.map((step) => {
                const result = lastRun.results.find((item) => item.key === step);
                const state = result ? (result.error ? "error" : "done") : lastRun.running && lastRun.current === step ? "running" : lastRun.running ? "waiting" : "skipped";
                const tone = state === "error" ? "text-error-600 dark:text-error-400" : state === "done" ? "text-success-600 dark:text-success-400" : "text-gray-500 dark:text-gray-400";
                return (
                  <li key={step} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-start sm:gap-3">
                    <span className="shrink-0 font-medium text-gray-800 dark:text-gray-200 sm:w-48">{t(`autoJobsStep_${step}`)}</span>
                    <span className={`min-w-0 break-words text-sm ${tone}`}>
                      {result ? describe(result) : t(state === "running" ? "autoJobsRunning" : state === "waiting" ? "autoJobsWaiting" : "autoJobsNotRun")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
