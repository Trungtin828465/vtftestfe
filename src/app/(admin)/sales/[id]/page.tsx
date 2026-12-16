"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import ContractDocuments from "@/components/contract/ContractDocuments";
import ContractEditorDialog from "@/components/contract/ContractEditorDialog";
import UnsavedChangesBar, { UNSAVED_BAR_SPACER, useSaveShortcut } from "@/components/common/UnsavedChangesBar";
import FrameworkContractLink from "@/components/sales/FrameworkContractLink";
import SalesAllInfoDrawer from "@/components/sales/SalesAllInfoDrawer";
import SalesCartForm, { salesDraftErrorMessage } from "@/components/sales/SalesCartForm";
import SalesPaperworkInfo from "@/components/sales/SalesPaperworkInfo";
import SalesEmailDialog from "@/components/sales/SalesEmailDialog";
import SalesPipeline, { defaultStage, nextStage } from "@/components/sales/SalesPipeline";
import SalesStagePanel, { type IssueTransport } from "@/components/sales/SalesStagePanel";
import ReceiptSlipDrawer from "@/components/warehouse/ReceiptSlipDrawer";
import SlipEmailDialog from "@/components/warehouse/SlipEmailDialog";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemConfirm } from "@/context/SystemConfirmContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import SalesDocsByNode from "@/components/sales/SalesDocsByNode";
import { formatViDateTime } from "@/utils/warehouseFormat";
import {
  cancelSalesIssues, cancelSalesOrder, confirmSalesDelivered, createSalesIssues, previewSalesIssueEmail, sendSalesIssueEmail, downloadSalesContract, downloadSalesDeliveryNote, getSalesContractEditor, getSalesDeliveryNoteEditor, resetSalesDeliveryNoteClauses, saveSalesDeliveryNoteClauses, resetSalesContractClauses, saveSalesContractClauses, getSalesOptions, getSalesOrder, removeSalesDocument,
  requestSalesInvoiceDraft, SALES_DOCUMENT_KINDS, saveSalesWeights, updateSalesOrder, uploadSalesDocuments, type SalesCustomer, type SalesOrderDetail, type SalesPaperKind, type SalesPipelineNode,
} from "@/services/salesApi";
import type { ContractUpload } from "@/types/contract";
import { formatDate, formatNumber } from "@/utils/domesticPurchase";
import { draftFromDetail, draftToInput, salesOrderPath, validateDraft, type SalesDraft } from "@/utils/salesOrder";
import FilePreviewProvider from "@/components/common/FilePreviewProvider";

const SECTION = "rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/[0.02]";
const TOOL = "min-h-9 rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.04]";

/**
 * Chi tiết đơn bán (URL = số hợp đồng mã hoá): thông tin, bảng hàng, khung Hợp đồng bán (tải Word → ký → upload bản ký — được trì hoãn, node đỏ khi thiếu),
 * chứng từ. Sửa / huỷ theo salesOrders:edit; đã ký hoặc còn YCX hiệu lực thì form khoá phần hợp đồng (chỉ ghi chú / cách giao).
 * Khách có HĐNT còn hiệu lực (detail.loai "don_hang", người dùng chốt 04/12/2026): khung là "Đơn hàng bán (theo HĐNT)", file tải về = đơn đặt hàng; link
 * nhỏ file HĐNT ở phần thông tin.
 * Quy trình (BE utils/salesOrder.salesPipeline, người dùng chốt 07/12/2026): hợp đồng / PO → YCX + giữ xe → hoá đơn nháp (tuỳ chọn) → xuất kho thành công (kho
 * xác nhận, số thực xuất — dòng đơn đổi theo YCX) → giao hàng thành công (kèm biên bản) → hoá đơn VAT. Thanh node bấm được — chọn node nào thì khung bên dưới
 * (SalesStagePanel) hiện thông tin + file + thao tác của giai đoạn đó (mặc định node đang cần làm). Tạo YCX xong mở luôn hộp email gửi kho (quyền đơn bán); mã YCX
 * bấm mở bảng YCX (quyền Kho). Nút "Tải lại" đọc lại đơn (kho xác nhận / huỷ ở màn khác). Hàng trên biển: không YCX / xuất kho.
 */
export default function SalesOrderDetailPage() {
  const { t } = useLanguage();
  const { can } = useAuth();
  const { notify } = useSystemNotification();
  const { confirm } = useSystemConfirm();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const code = useMemo(() => {
    const raw = String(params?.id || "");
    try { return decodeURIComponent(raw); } catch { return raw; }
  }, [params]);
  const canView = can("salesOrders");
  const canEdit = can("salesOrders", "edit");
  const [detail, setDetail] = useState<SalesOrderDetail | null>(null);
  const [customers, setCustomers] = useState<SalesCustomer[] | null>(null);
  const [error, setError] = useState("");
  // Bản nháp đang sửa (null = chưa sửa): giỏ hàng (node 0) + ngày đơn (node 1) sửa thẳng, lưu bằng thanh nổi / Ctrl+S như phần XNK (người dùng chốt 09/12/2026).
  const [draft, setDraft] = useState<SalesDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  // Bảng trượt "Xem tất cả": thông tin đơn · hàng hoá · chứng từ (người dùng chốt 11/12/2026 — không còn hiện ở cuối trang).
  const [allOpen, setAllOpen] = useState(false);
  // Khung soạn hợp đồng / đơn đặt hàng trên khổ A4 (bản sửa chỉ giữ khi đang mở — người dùng chốt 07/12/2026).
  const [editorOpen, setEditorOpen] = useState(false);
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  // Loại giấy tờ người dùng chọn ở node 1 khi bấm Soạn (hợp đồng mua bán / đơn đặt hàng).
  const [editorKind, setEditorKind] = useState<SalesPaperKind | undefined>(undefined);
  // Giai đoạn đang xem trên thanh node (null = node đang cần làm) + YCX đang soạn email gửi kho.
  const [stageKey, setStageKey] = useState<SalesPipelineNode["key"] | null>(null);
  const [issueEmail, setIssueEmail] = useState<string | null>(null);
  // YCX đang mở xem ở bảng trượt Kho (người có quyền Kho).
  const [openIssue, setOpenIssue] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);

  const load = useCallback(async () => {
    try {
      setDetail(await getSalesOrder(code));
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t("slLoadError"));
    }
  }, [code, t]);

  useEffect(() => {
    if (!canView || !code) return;
    let active = true;
    getSalesOrder(code)
      .then((data) => { if (active) { setDetail(data); setError(""); } })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : t("slLoadError")); });
    return () => { active = false; };
  }, [canView, code, t]);

  // Mã đơn đổi (mã tạm → mã chuẩn -HDMB / -DDH khi có giấy tờ, đổi đuôi khi đổi loại — BE DEPLOY.md 8.109): BE vẫn tìm ra đơn theo mã gốc → đổi đường dẫn
  // sang mã mới cho đúng (không thêm lịch sử trình duyệt).
  useEffect(() => {
    if (detail?.ma_hop_dong && detail.ma_hop_dong !== code) router.replace(salesOrderPath(detail.ma_hop_dong), { scroll: false });
  }, [detail?.ma_hop_dong, code, router]);

  // Danh sách khách: ô chọn khách của node 0 + thông tin khách ở đầu mục Quy trình (người xem đơn cũng cần — BE /options theo quyền xem đơn bán).
  useEffect(() => {
    if (!canView) return;
    let active = true;
    getSalesOptions().then((options) => { if (active) setCustomers(options.customers); }).catch(() => {});
    return () => { active = false; };
  }, [canView]);

  const base = useMemo(() => (detail ? draftFromDetail(detail) : null), [detail]);
  const original = useMemo(() => (base ? JSON.stringify(base) : ""), [base]);
  const current = draft ?? base;
  const dirty = draft !== null && JSON.stringify(draft) !== original;
  const confirmLeave = useCallback(() => confirm({ title: t("dpLeaveTitle"), message: t("dpLeaveMessage"), confirmText: t("dpLeaveConfirm"), tone: "danger" }), [confirm, t]);
  useLeaveGuard(dirty && !saving, confirmLeave);

  const save = useCallback(async (): Promise<boolean> => {
    if (!detail || !draft || saving) return false;
    // BE khoá ngày / khách / dòng hàng khi đã ký hoặc còn YCX hiệu lực — chỉ gửi ghi chú, cách giao.
    const isLocked = detail.da_ky_hop_dong || detail.yeu_cau_xuat.some((issue) => issue.trang_thai !== "huy");
    const draftError = validateDraft(draft, isLocked);
    if (draftError) {
      notify(salesDraftErrorMessage(draftError, t), "warning");
      return false;
    }
    setSaving(true);
    try {
      setDetail(await updateSalesOrder(detail.ma_hop_dong, draftToInput(draft, false, isLocked)));
      setDraft(null);
      notify(t("slSaved"), "success");
      return true;
    } catch (saveError) {
      notify(saveError instanceof Error ? saveError.message : t("slSaveError"), "error");
      return false;
    } finally {
      setSaving(false);
    }
  }, [detail, draft, saving, notify, t]);
  useSaveShortcut(dirty && !saving, async () => { await save(); });

  if (!canView) {
    return <div className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-gray-900">{t("slNoPermission")}</div>;
  }
  if (error && !detail) {
    return (
      <div className="space-y-3">
        <Link href="/sales?tab=don" className="text-sm text-brand-600 hover:underline dark:text-brand-300">← {t("slMenu")}</Link>
        <p className="rounded-2xl border border-error-200 bg-error-50 p-4 text-sm text-error-700">{error} <button type="button" onClick={() => void load()} className="ml-2 font-semibold underline">{t("dpRetry")}</button></p>
      </div>
    );
  }
  if (!detail) return <p className="text-sm text-gray-500">{t("dpLoading")}</p>;

  const editable = canEdit && !detail.is_deleted;
  // Thông tin khách cho đầu mục Quy trình (danh sách khách của màn Bán hàng).
  const customerInfo = customers?.find((item) => item.id_khach_hang === detail.id_khach_hang) || null;
  const signed = detail.da_ky_hop_dong;
  const issuedAny = detail.yeu_cau_xuat.some((issue) => issue.trang_thai === "da_xac_nhan");
  // BE khoá ngày / khách / dòng hàng khi đã ký hoặc còn YCX hiệu lực (SALES_CONTRACT_SIGNED / SALES_HAS_ISSUES) — chỉ gửi ghi chú, cách giao.
  const locked = signed || detail.yeu_cau_xuat.some((issue) => issue.trang_thai !== "huy");

  const cancelOrder = async () => {
    if (busy) return;
    const approved = await confirm({ title: t("slCancelTitle"), message: t("slCancelMessage", { code: detail.ma_hop_dong }), confirmText: t("slCancelConfirm"), tone: "danger" });
    if (!approved) return;
    setBusy(true);
    try {
      const result = await cancelSalesOrder(detail.ma_hop_dong);
      notify(result.yeu_cau_huy.length ? t("slCancelledWithIssues", { codes: result.yeu_cau_huy.join(", ") }) : t("slCancelled"), "success");
      await load();
    } catch (cancelError) {
      notify(cancelError instanceof Error ? cancelError.message : t("slSaveError"), "error");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (work: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    try {
      notify(await work(), "success");
      await load();
    } catch (actionError) {
      notify(actionError instanceof Error ? actionError.message : t("slSaveError"), "error");
    } finally {
      setBusy(false);
    }
  };
  const sendToAccounting = () => runAction(async () => {
    const { results } = await requestSalesInvoiceDraft(detail.ma_hop_dong);
    const sent = results.filter((item) => item.sent).map((item) => item.name);
    return sent.length ? t("slInvoiceDraftSent", { names: sent.join(", ") }) : t("slInvoiceDraftNotSent");
  });
  const createIssues = async (transport: IssueTransport, quantities: Array<{ id_dong: number; so_thung: number }>) => {
    // Số thùng / đơn giá nhập ở node 2 là bản nháp chung với node 0 → lưu trước (tạo YCX xong đơn khoá dòng hàng, không lưu giá được nữa).
    if (dirty && !locked && !(await save())) return;
    await createIssuesNow(transport, quantities);
  };
  const createIssuesNow = (transport: IssueTransport, quantities: Array<{ id_dong: number; so_thung: number }>) => runAction(async () => {
    const { yeu_cau_moi: created } = await createSalesIssues(detail.ma_hop_dong, transport, quantities);
    if (created.length) setIssueEmail(created[0]);
    return created.length ? t("slIssuesCreated", { codes: created.join(", ") }) : t("slIssuesNone");
  });
  const cancelIssues = async () => {
    const approved = await confirm({ title: t("slCancelIssuesTitle"), message: t("slCancelIssuesMessage", { code: detail.ma_hop_dong }), confirmText: t("slCancelIssues"), tone: "danger" });
    if (approved) await runAction(async () => t("slIssuesCancelled", { codes: (await cancelSalesIssues(detail.ma_hop_dong)).yeu_cau_huy.join(", ") || "—" }));
  };
  const markDelivered = async () => {
    const approved = await confirm({ title: t("slDeliverTitle"), message: t("slDeliverMessage", { code: detail.ma_hop_dong }), confirmText: t("slDeliverConfirm") });
    if (approved) await runAction(async () => { await confirmSalesDelivered(detail.ma_hop_dong); return t("slDelivered"); });
  };
  // Node 2 (người dùng chốt 09/12/2026): xe công ty / xe người mua + kg cân — cùng nguồn dữ liệu đơn (node 0 / 1 / 2 sửa chung).
  const changeDelivery = (value: SalesOrderDetail["giao_hang"]) => runAction(async () => {
    await updateSalesOrder(detail.ma_hop_dong, { giao_hang: value });
    return t("slDeliveryChanged");
  });
  const saveWeights = (groups: Array<{ ids: number[]; so_kg_can: number | null }>) => runAction(async () => {
    await saveSalesWeights(detail.ma_hop_dong, groups);
    return t("slWeightSaved");
  });
  const nodes = Object.fromEntries(detail.quy_trinh.map((node) => [node.key, node]));
  const atSea = detail.hinh_thuc_ban === "tren_bien";
  // Nút xác nhận giao: chưa giao (hợp đồng ký được trì hoãn — không bắt buộc); hàng trong kho phải xuất kho xong và là công ty giao (khách tự lấy thì tự xong
  // khi YCX xác nhận).
  // Bán trên biển (09/12/2026): không có bước giao hàng — có UNC là xong.
  const canConfirmDelivery = editable && !atSea && !nodes.giao_hang?.done && Boolean(nodes.xuat_kho?.done) && detail.giao_hang === "cong_ty";

  const cartCustomers: SalesCustomer[] = [{
    id_khach_hang: detail.id_khach_hang, ten_khach_hang: detail.ten_khach_hang || detail.id_khach_hang,
    ma_so_thue: null, dia_chi: null, so_dien_thoai: null, nguoi_dai_dien: null, chuc_vu: null, so_tai_khoan: null, ngan_hang: null,
  }];
  const uploadDocs: ContractUpload = (files, onProgress, hooks) => uploadSalesDocuments(detail.ma_hop_dong, files, onProgress, hooks);
  const activeStage = detail.quy_trinh.find((node) => node.key === (stageKey ?? defaultStage(detail.quy_trinh))) || detail.quy_trinh[0];
  const nextNode = activeStage ? nextStage(detail.quy_trinh, activeStage.key) : null;
  const info: Array<[string, string]> = [
    [t("dpContractDate"), formatDate(detail.ngay_hop_dong)],
    [t("slCustomer"), detail.ten_khach_hang || detail.id_khach_hang],
    [t("slCreatedBy"), detail.ten_nguoi_tao || "—"],
    [t("slNote"), detail.ghi_chu || "—"],
  ];

  return (
    // Xem file trong trang (khung bên phải) thay vì mở tab mới — người dùng chốt 15/12/2026.
    <FilePreviewProvider>
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href="/sales?tab=don" className="text-sm text-brand-600 hover:underline dark:text-brand-300">← {t("slMenu")}</Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className={`min-w-0 break-all text-lg font-semibold sm:text-xl md:text-2xl ${detail.is_deleted ? "text-gray-400 line-through" : "text-gray-800 dark:text-white/90"}`}>{detail.ma_hop_dong}</h1>
            {/* Người dùng chốt 15/12/2026: bỏ nhãn loại giấy tờ / trạng thái / hình thức bán · cách giao ở đầu trang (thanh node đã cho biết). */}
            {detail.co_tien_coc && <span className="rounded-full bg-success-50 px-2 py-0.5 text-[11px] font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-400">{t("slHasDeposit")}</span>}
          </div>
          <FrameworkContractLink framework={detail.hop_dong_nguyen_tac} date={detail.ngay_hop_dong} className="mt-1" />
        </div>
        {/* Thanh công cụ gọn (bộ bản vẽ người dùng duyệt 12/12/2026): chỉ Xem tất cả · Huỷ đơn. Gửi email khách nằm ở node 1 (bước ②), Gửi kế toán ở node VAT.
            Lưu thay đổi = thanh nổi đáy màn hình / Ctrl+S. */}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setAllOpen(true)} className={`${TOOL} border-brand-200 text-brand-600 hover:bg-brand-50 dark:border-brand-500/30 dark:text-brand-300`}>{t("slViewAll")}</button>
          {editable && !issuedAny && <button type="button" onClick={() => void cancelOrder()} disabled={busy} className={`${TOOL} border-error-200 text-error-600 hover:bg-error-50 dark:border-error-500/30 dark:text-error-400`}>{t("slCancelOrder")}</button>}
        </div>
      </div>

      {/* Đơn đã huỷ (bản vẽ C1): một dải xám — mọi thao tác khoá, chỉ xem; lúc huỷ · ai huỷ (tien_trinh.huy_don — BE DEPLOY.md 8.104). */}
      {detail.is_deleted && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-white/[0.04] dark:text-gray-300">
          <span>{t("slCancelledBanner")}</span>
          {detail.tien_trinh?.huy_don?.luc && <span className="text-xs text-gray-500">{t("slCancelledAt", { time: formatViDateTime(detail.tien_trinh.huy_don.luc), by: detail.tien_trinh.huy_don.nguoi || "—" })}</span>}
        </div>
      )}
      {/* Chỉ có quyền xem (bản vẽ C3). */}
      {!detail.is_deleted && !canEdit && (
        <p className="rounded-xl bg-gray-50 px-4 py-2.5 text-sm text-gray-600 dark:bg-white/[0.03] dark:text-gray-300">{t("slViewOnlyBanner")}</p>
      )}

      {activeStage && current && (
        <section className={`${SECTION} space-y-3 p-4 sm:p-5`}>
          {/* Đầu mục Quy trình (người dùng chốt 15/12/2026): thông tin khách để người phụ trách nắm nhanh + Mở thư mục chứng từ (Drive của đơn) cạnh Tải lại. */}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-gray-900 dark:text-white">{t("slProcess")}</h2>
              <p className="mt-1 break-words text-xs text-gray-500 dark:text-gray-400">
                <span className="font-semibold text-gray-800 dark:text-gray-200">{customerInfo?.ten_khach_hang || detail.ten_khach_hang || detail.id_khach_hang}</span>
                {[
                  customerInfo?.ma_so_thue ? `${t("whIssueTaxCode")} ${customerInfo.ma_so_thue}` : "",
                  customerInfo?.ten_cong_ty || "",
                  customerInfo?.dia_chi || "",
                  customerInfo?.so_dien_thoai || "",
                ].filter(Boolean).map((text) => <span key={text}> · {text}</span>)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {/* Gửi kế toán tạo hoá đơn nháp (người dùng chốt 15/12/2026: lên đầu mục Quy trình, mở node nào cũng bấm được — trước ở node VAT). */}
              {editable && (
                <button type="button" onClick={() => void sendToAccounting()} disabled={busy}
                  title={detail.tien_trinh?.gui_ke_toan?.luc ? t("slAccountingSentShort", { time: formatViDateTime(detail.tien_trinh.gui_ke_toan.luc), by: detail.tien_trinh.gui_ke_toan.nguoi || "—" }) : undefined}
                  className="inline-flex min-h-9 items-center rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/30 dark:text-brand-300">
                  {t("slSendAccounting")}
                </button>
              )}
              {detail.link_drive ? (
                <a href={detail.link_drive} target="_blank" rel="noreferrer"
                  className="inline-flex min-h-9 items-center rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300">
                  {t("slOpenDocsFolder")}
                </a>
              ) : (
                <span title={t("slNoDocsFolder")} className="inline-flex min-h-9 cursor-not-allowed items-center rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-400 dark:border-gray-700">
                  {t("slOpenDocsFolder")}
                </span>
              )}
            <button type="button" disabled={reloading || busy} onClick={() => { setReloading(true); void load().finally(() => setReloading(false)); }}
              className="min-h-9 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300">
              {reloading ? t("dpLoading") : t("refreshData")}
            </button>
            </div>
          </div>
          {/* Node trạng thái (người dùng chốt 09/12/2026, cùng kiểu YCN / YCX): từ lg thanh dọc bên trái, bấm node nào panel bên phải đổi theo; màn hẹp thanh ngang. */}
          <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-5 xl:grid-cols-[17rem_minmax(0,1fr)]">
          <SalesPipeline variant="rail" detail={detail} selected={activeStage.key} onSelect={setStageKey}
            className={`hidden self-start rounded-xl bg-gray-50/70 px-2 py-3 dark:bg-white/[0.02] lg:sticky lg:top-[90px] lg:block ${detail.is_deleted ? "opacity-60 grayscale" : ""}`} />
          <div className="@container min-w-0 space-y-3">
          <SalesPipeline detail={detail} selected={activeStage.key} onSelect={setStageKey} className={`lg:hidden ${detail.is_deleted ? "opacity-60 grayscale" : ""}`} />
          <SalesStagePanel
            stage={activeStage}
            detail={detail}
            editable={editable}
            busy={busy}
            upload={uploadDocs}
            onChanged={load}
            cartPanel={(
              <SalesCartForm value={current} onChange={setDraft} customers={customers || cartCustomers} onCustomersChange={editable ? setCustomers : undefined}
                isNew={false} disabled={saving || !editable || !customers} locked={locked}
                lockInfo={locked && editable ? { signed, issues: detail.yeu_cau_xuat.filter((issue) => issue.trang_thai !== "huy").length, onGo: setStageKey } : undefined}
                savedLines={detail.lines} />
            )}
            contractPanel={(
              // Node 1 chỉ giấy tờ (người dùng duyệt bản vẽ 11/12/2026): khách (tên, bấm xem đủ) · ngày · chọn Hợp đồng mua bán / Đơn đặt hàng → Soạn · bản đã ký.
              // Số thùng + kg cân nhập ở node 2 (đã bỏ bảng "Số lượng trên đơn").
              <SalesPaperworkInfo detail={detail} lines={current?.lines} editable={editable} locked={locked} upload={uploadDocs} onChanged={load}
                date={current.ngay_hop_dong} onDateChange={(value) => setDraft({ ...current, ngay_hop_dong: value })}
                onCompose={async (kind) => {
                  // Giấy tờ dựng từ dữ liệu đã lưu → còn sửa chưa lưu (giỏ hàng / ngày) thì lưu trước rồi mới soạn.
                  if (dirty && !(await save())) return;
                  setEditorKind(kind);
                  setEditorOpen(true);
                }}
                onEmailCustomer={() => setEmailOpen(true)} />
            )}
            onCreateIssues={(transport, quantities) => void createIssues(transport, quantities)}
            draftLines={current?.lines}
            onDraftLines={current ? (lines) => setDraft({ ...current, lines }) : undefined}
            linesLocked={locked}
            onCancelIssues={() => void cancelIssues()}
            onEmailIssue={setIssueEmail}
            onConfirmDelivered={canConfirmDelivery ? () => void markDelivered() : undefined}
            onOpenDeliveryNote={() => setNoteEditorOpen(true)}
            onOpenIssue={can("warehouse") ? setOpenIssue : undefined}
            onChangeDelivery={changeDelivery}
            onSaveWeights={saveWeights}
            onGoStage={setStageKey}
            // Như chân bảng YCN: nút sang bước kế (bỏ qua bước không áp dụng) — cùng hàng với nút thao tác ngoài khung (Tạo YCX…).
            footer={nextNode && !detail.is_deleted ? (
              <button type="button" onClick={() => setStageKey(nextNode.key)} disabled={busy}
                className="min-h-9 rounded-lg border border-brand-300 px-4 py-2 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/40 dark:text-brand-300">
                {t("slNextStage", { step: t(`slNode_${nextNode.key}`) })} ›
              </button>
            ) : undefined}
          />
          </div>
          </div>
        </section>
      )}

      {allOpen && (
        <SalesAllInfoDrawer title={t("slAllInfoTitle")} subtitle={detail.ma_hop_dong} onClose={() => setAllOpen(false)}>
          <section className={`${SECTION} p-4 sm:p-5`}>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
              {info.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-gray-500">{label}</dt>
                  <dd className="break-words text-sm font-medium text-gray-800 dark:text-gray-200">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className={SECTION}>
            <h2 className="px-4 pt-4 text-sm font-bold text-gray-900 dark:text-white sm:px-5">{t("dpContractGoodsTitle")}</h2>
            <ul className="divide-y divide-gray-100 dark:divide-gray-800 md:hidden">
              {detail.lines.map((line, index) => (
                <li key={line.id_dong ?? index} className="space-y-1 p-4">
                  <p className="break-words text-sm font-semibold text-gray-900 dark:text-white">{index + 1}. {line.ten_hang}</p>
                  <p className="break-all text-xs text-gray-400">{[line.id_chi_tiet_container ? [line.ma_hop_dong_nhap, line.ma_container].filter(Boolean).join(" · ") : line.ten_kho, line.sku || line.vtf_itemcode].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-300">
                    {formatNumber(line.so_thung)} {t("slCartonsShort")} · {formatNumber(line.so_kg_can ?? line.so_kg)} kg{line.so_kg_can != null ? ` (${t("slWeighedShort")})` : ""} · {line.don_gia != null ? t("slPricePerKg", { price: formatNumber(line.don_gia, 2) }) : t("slNoPrice")}
                    {line.thanh_tien != null ? ` · ${t("slAmountVnd", { amount: formatNumber(line.thanh_tien, 0) })}` : ""}
                  </p>
                  {(line.quy_cach_dong_goi || line.xuat_xu) && <p className="break-words text-xs text-gray-500">{[line.quy_cach_dong_goi, line.xuat_xu].filter(Boolean).join(" · ")}</p>}
                </li>
              ))}
            </ul>
            <div className="custom-scrollbar mt-3 hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] table-fixed text-left">
                <thead className="bg-gray-50 text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:bg-gray-900/50 dark:text-gray-400">
                  <tr>
                    <th className="w-10 px-4 py-3">#</th>
                    <th className="px-4 py-3">{t("productName")}</th>
                    <th className="w-[14%] px-4 py-3">{t("slWarehouse")}</th>
                    <th className="w-[9%] px-4 py-3 text-right">{t("dpCartons")}</th>
                    <th className="w-[9%] px-4 py-3 text-right">{t("dpKg")}</th>
                    <th className="w-[11%] px-4 py-3 text-right">{t("dpUnitPricePerKg")}</th>
                    <th className="w-[11%] px-4 py-3">{t("dpPacking")}</th>
                    <th className="w-[9%] px-4 py-3">{t("dpOrigin")}</th>
                    <th className="w-[12%] px-4 py-3 text-right">{t("dpAmount")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
                  {detail.lines.map((line, index) => (
                    <tr key={line.id_dong ?? index} className="align-top">
                      <td className="px-4 py-3 text-xs font-bold text-gray-500">{index + 1}</td>
                      <td className="px-4 py-3">
                        <p className="break-words text-gray-800 dark:text-gray-200">{line.ten_hang}</p>
                        <p className="break-all text-xs text-gray-400">{line.sku || line.vtf_itemcode}</p>
                      </td>
                      <td className="break-words px-4 py-3 text-gray-700 dark:text-gray-300">{line.id_chi_tiet_container ? `${line.ma_hop_dong_nhap || ""} · ${line.ma_container || ""}` : line.ten_kho || line.id_kho}</td>
                      <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{formatNumber(line.so_thung)}</td>
                      <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300" title={line.so_kg_can != null ? t("slWeightSystem", { kg: formatNumber(line.so_kg) }) : undefined}>{formatNumber(line.so_kg_can ?? line.so_kg)}{line.so_kg_can != null && <span className="block text-[11px] text-success-600 dark:text-success-400">{t("slWeighedShort")}</span>}</td>
                      <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{line.don_gia != null ? formatNumber(line.don_gia, 2) : "—"}</td>
                      <td className="break-words px-4 py-3 text-gray-700 dark:text-gray-300">{line.quy_cach_dong_goi || "—"}</td>
                      <td className="break-words px-4 py-3 text-gray-700 dark:text-gray-300">{line.xuat_xu || "—"}</td>
                      <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-300">{line.thanh_tien != null ? formatNumber(line.thanh_tien, 0) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-gray-100 px-4 py-3 text-right text-sm text-gray-600 dark:border-gray-800 dark:text-gray-300 sm:px-5">
              {t("dpContractValue")}: <b>{formatNumber(detail.tong_tien, 0)} VND</b>
            </p>
          </section>


          <SalesDocsByNode detail={detail} />
          <ContractDocuments
            orderCode={detail.ma_hop_dong}
            files={detail.chung_tu}
            folderUrl={detail.link_drive}
            canEdit={editable}
            onChanged={load}
            upload={uploadDocs}
            remove={(fileId) => removeSalesDocument(detail.ma_hop_dong, fileId)}
            signedRemoveMessage={(file) => t("slRemoveSignedMessage", { file })}
            kinds={SALES_DOCUMENT_KINDS}
            kindLabel={(kind) => t(`slDocKind_${kind}`)}
            hint={t("slDocsHint")}
          />
        </SalesAllInfoDrawer>
      )}
      {emailOpen && <SalesEmailDialog code={detail.ma_hop_dong} onClose={() => setEmailOpen(false)} onSent={() => void load()} />}
      {/* "Tạo BBGN" (người dùng chốt 15/12/2026): trang soạn biên bản như soạn hợp đồng — Lưu / Về mẫu gốc / Tải Word / Xuất PDF. */}
      {noteEditorOpen && (
        <ContractEditorDialog
          load={() => getSalesDeliveryNoteEditor(detail.ma_hop_dong)}
          save={(blocks) => saveSalesDeliveryNoteClauses(detail.ma_hop_dong, blocks)}
          reset={() => resetSalesDeliveryNoteClauses(detail.ma_hop_dong)}
          downloadWord={() => downloadSalesDeliveryNote(detail.ma_hop_dong)}
          onClose={() => { setNoteEditorOpen(false); void load(); }}
        />
      )}
      {editorOpen && (
        <ContractEditorDialog
          load={() => getSalesContractEditor(detail.ma_hop_dong, editorKind)}
          save={(blocks) => saveSalesContractClauses(detail.ma_hop_dong, editorKind ?? detail.loai, blocks)}
          reset={() => resetSalesContractClauses(detail.ma_hop_dong, editorKind ?? detail.loai)}
          downloadWord={() => downloadSalesContract(detail.ma_hop_dong, editorKind ?? detail.loai)}
          onClose={() => { setEditorOpen(false); void load(); }}
        />
      )}
      {issueEmail && (
        <SlipEmailDialog
          code={issueEmail}
          loadPreview={() => previewSalesIssueEmail(detail.ma_hop_dong, issueEmail)}
          sendEmail={(input) => sendSalesIssueEmail(detail.ma_hop_dong, issueEmail, input)}
          onClose={() => setIssueEmail(null)}
          onSent={() => void load()}
        />
      )}
      {openIssue && <ReceiptSlipDrawer slipCode={openIssue} onClose={() => { setOpenIssue(null); void load(); }} />}
      {dirty && current && base && (
        <>
          <div className={UNSAVED_BAR_SPACER} aria-hidden="true" />
          <UnsavedChangesBar
            title={t("slUnsavedTitle")}
            sections={[
              ...(cartSignature(current) !== cartSignature(base) ? [t("slNode_gio_hang")] : []),
              ...(current.ngay_hop_dong !== base.ngay_hop_dong ? [t("slCartDate")] : []),
            ]}
            saving={saving}
            onSave={() => void save()}
            onDiscard={() => setDraft(null)}
          />
        </>
      )}
    </div>
    </FilePreviewProvider>
  );
}

/** Phần giỏ hàng của bản nháp (bỏ ngày + số lượng / kg cân — hai phần đó ghi riêng trên thanh "chưa lưu"). */
const cartSignature = (draft: SalesDraft) =>
  JSON.stringify({ ...draft, ngay_hop_dong: "", lines: draft.lines.map((line) => ({ ...line, so_thung: "", kg_can_text: "" })) });
/** Số thùng + kg cân từng dòng (node 1). */
