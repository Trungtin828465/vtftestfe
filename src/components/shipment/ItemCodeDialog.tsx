"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import FactoryPicker from "@/components/shipment/FactoryPicker";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { invalidateProductCatalog, useProductCatalog } from "@/hooks/useProductCatalog";
import { recordActivity, startActivityTimer } from "@/services/activityLogApi";
import { createDatabaseRow, databaseEndpoints, updateDatabaseRow } from "@/services/postgresShipmentApi";
import { confirmInternationalProductCode, suggestProductCode } from "@/services/productApi";
import type { FactoryRecord, PurchaseItemCodeRecord, SupplierRecord } from "@/types/postgresShipment";
import type { ProductCodeSuggestion, ProductRecord } from "@/types/product";
import { describeFactoryChoice, factoryChoiceFromItem, factoryChoicePayload, factorySaveNotice, isFactoryChoiceEmpty, sameFactoryChoice, type FactoryChoice, type FactorySaveResult } from "@/utils/factoryCatalog";
import { lineVetName, orderSpecs, quarantineName, searchProducts, specKey, specList, specValues } from "@/utils/productCode";

const INPUT = "h-10 w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 disabled:bg-gray-50 disabled:text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
const LABEL = "text-[13px] font-semibold text-gray-700 dark:text-gray-300";
const LINK = "text-[13px] font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-50 dark:text-brand-300";

const specSignature = (values: unknown) => specValues(values).map(specKey).sort().join("|");

/**
 * Popup "Sửa" một dòng item code của bảng Chi tiết đơn hàng (đơn quốc tế — người dùng chốt 16/12/2026, bản vẽ trên canvas): Item code · Nhà máy ·
 * Mã sản phẩm công ty · Quy cách · Tên kiểm dịch, bấm Lưu một lần. Tên kiểm dịch là của RIÊNG ĐƠN (dòng item code, ten_thu_y): cùng một mã, mỗi đơn có thể
 * khai báo bằng tên khác nhau. Có quyền danh mục thì chọn được "dùng cho các đơn sau" (đổi tên mặc định của mã — đơn cũ giữ tên cũ, BE lo).
 * - mode "save" (dòng hàng đã lưu): Lưu ghi thẳng DB — item code / nhà máy (CRUD chi-tiet-mua-hang-item-code; dòng chưa có item code thì tạo), rồi mã
 *   + quy cách + tên kiểm dịch (confirmInternationalProductCode — BE ghi nhớ + nhật ký); xong onSaved (tải lại đơn).
 * - mode "local" (dòng hàng mới chưa lưu): chỉ item code + nhà máy, đưa vào form trang (onLocalApply) — lưu cùng thanh Lưu thay đổi; chọn mã sau khi lưu dòng.
 * Mã chưa có tên kiểm dịch: ô Tên kiểm dịch bắt buộc (BE chặn PRODUCT_NAME_MISSING).
 */
export default function ItemCodeDialog({
  mode, orderCode, lineNo, lineName, detailId, item, factoryChoice, factories, suppliers, supplier, onLocalApply, onSaved, onClose,
}: {
  mode: "save" | "local";
  orderCode: string;
  lineNo: number;
  lineName: string;
  detailId: string;
  /** Dòng item code (id "new-item-…" = chưa có trong DB). */
  item: PurchaseItemCodeRecord | null;
  /** Nhà máy đang chọn của dòng (form trang hoặc theo dòng). */
  factoryChoice: FactoryChoice;
  factories: FactoryRecord[];
  suppliers: SupplierRecord[];
  supplier: SupplierRecord | null;
  onLocalApply: (itemCode: string, choice: FactoryChoice) => void;
  onSaved: () => void | Promise<void>;
  onClose: () => void;
}) {
  const { user, can } = useAuth();
  const { t } = useLanguage();
  const { notify } = useSystemNotification();
  const { products, byCode } = useProductCatalog();
  const canEditDefault = can("catalogProducts", "edit");
  /** Dòng item code vừa tạo mà bước chọn mã sau đó lỗi: bấm Lưu lại thì sửa đúng dòng đó, không tạo dòng thứ hai. */
  const [createdItemId, setCreatedItemId] = useState<string | null>(null);
  const savedItemId = item && !item.id_item_code.startsWith("new-item-") ? item.id_item_code : createdItemId;

  const [itemCode, setItemCode] = useState(item?.item_code || "");
  const [choice, setChoice] = useState<FactoryChoice>(factoryChoice);
  const [code, setCode] = useState(item?.vtf_itemcode || "");
  const [specs, setSpecs] = useState<string[]>(specValues(item?.quy_cach));
  const [searching, setSearching] = useState(!item?.vtf_itemcode);
  const [query, setQuery] = useState("");
  const [hint, setHint] = useState<ProductCodeSuggestion | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [defaultChoice, setDefaultChoice] = useState<boolean | null>(null);
  const [addingSpec, setAddingSpec] = useState(false);
  const [newSpec, setNewSpec] = useState("");
  const [busy, setBusy] = useState(false);

  const product = code ? byCode.get(code) : undefined;
  const defaultName = quarantineName(product);
  // Giữ mã của dòng → tên đơn đã lưu; chọn mã khác → tên mặc định của mã đó.
  const savedName = code && code === item?.vtf_itemcode ? lineVetName(item, product) : defaultName;
  // Ô tên kiểm dịch theo mã đang chọn; người dùng gõ thì giữ bản gõ (nameDraft), đổi mã thì về tên của mã mới.
  const nameValue = nameDraft ?? savedName;
  const factoryName = choice.id_nha_may ? factories.find((factory) => factory.id_nha_may === choice.id_nha_may)?.ten_nha_may || "" : choice.nha_may_moi?.ten_nha_may || "";

  // Mở popup là đọc lại danh mục (bộ nhớ tạm 5 phút): tên mặc định người khác vừa đổi hiện đúng ngay.
  useEffect(() => { invalidateProductCatalog(); }, []);

  useEffect(() => {
    if (mode !== "save" || !lineName.trim()) return;
    let active = true;
    suggestProductCode({ name: lineName, factoryName: factoryName || null, itemCode: itemCode || null })
      .then((result) => { if (active) setHint(result); })
      .catch(() => { if (active) setHint(null); });
    return () => { active = false; };
    // Gợi ý theo tên hàng + nhà máy / item code lúc mở popup (không gọi lại mỗi phím gõ).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, lineName]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy && !event.defaultPrevented) { event.preventDefault(); onClose(); } };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [busy, onClose]);

  // Danh sách chọn mã: chưa gõ → mã gợi ý theo tên hàng NCC; gõ → tìm trong danh mục (mã đang dùng).
  const options = useMemo<Array<{ product: ProductRecord; suggested: boolean }>>(() => {
    if (query.trim()) return searchProducts(products, query, 8).map((item) => ({ product: item, suggested: false }));
    const codes = [hint?.vtf_itemcode, ...(hint?.products || []).map((item) => item.vtf_itemcode)].filter((value): value is string => Boolean(value));
    return [...new Set(codes)].map((value) => byCode.get(value)).filter((value): value is ProductRecord => Boolean(value) && value?.status !== "Inactive")
      .map((value) => ({ product: value, suggested: true }));
  }, [byCode, hint, products, query]);

  const pick = (next: string) => {
    setCode(next);
    setSearching(false);
    setQuery("");
    setNameDraft(null);
    setDefaultChoice(null);
    setAddingSpec(false);
    // Giữ mã cũ → quy cách cũ; đúng mã gợi ý → quy cách gợi ý; mã khác → chưa có quy cách.
    setSpecs(next === item?.vtf_itemcode ? specValues(item?.quy_cach) : next === hint?.vtf_itemcode ? specValues(hint?.quy_cach) : []);
  };
  const specOptions = [...specList(product?.thuoc_tinh_kha_dung), ...specs.filter((value) => !specList(product?.thuoc_tinh_kha_dung).some((spec) => specKey(spec) === specKey(value)))];
  const toggleSpec = (value: string) => setSpecs((current) => (current.some((spec) => specKey(spec) === specKey(value))
    ? current.filter((spec) => specKey(spec) !== specKey(value))
    : [...current, value]));
  const typedSpec = newSpec.replace(/\s+/g, " ").trim();
  const addSpec = () => {
    if (!typedSpec || !specKey(typedSpec)) return;
    if (!specs.some((spec) => specKey(spec) === specKey(typedSpec))) setSpecs((current) => [...current, typedSpec]);
    setNewSpec("");
    setAddingSpec(false);
  };

  const trimmedName = nameValue.replace(/\s+/g, " ").trim();
  const productChanged = Boolean(code) && (code !== (item?.vtf_itemcode || "") || specSignature(specs) !== specSignature(item?.quy_cach));
  const nameChanged = Boolean(code) && trimmedName !== savedName;
  const nameMissing = Boolean(code) && !trimmedName;
  /** Tên vừa nhập khác tên mặc định của mã → hỏi có dùng cho các đơn sau không (chỉ người sửa được danh mục). */
  const offerDefault = canEditDefault && nameChanged && Boolean(trimmedName) && trimmedName !== defaultName;
  // Chưa bấm: đơn đang theo tên mặc định (đơn mới) → tick sẵn; đơn cũ đã có tên khác mặc định → không tick, tránh kéo tên mặc định về tên cũ.
  const makeDefault = defaultChoice ?? savedName === defaultName;

  const save = async () => {
    if (busy) return;
    const nextItemCode = itemCode.trim();
    const factoryChanged = !sameFactoryChoice(choice, factoryChoiceFromItem(item));
    if (mode === "local") {
      onLocalApply(nextItemCode, choice);
      onClose();
      return;
    }
    if (nameMissing && (productChanged || nameChanged)) {
      notify(t("icdQuarantineRequired"), "warning");
      return;
    }
    const needItemWrite = savedItemId
      ? nextItemCode !== (item?.item_code || "").trim() || factoryChanged
      : Boolean(nextItemCode) || !isFactoryChoiceEmpty(choice);
    if (!needItemWrite && !productChanged && !nameChanged) { onClose(); return; }
    setBusy(true);
    let wrote = false;
    try {
      let targetId = savedItemId;
      if (needItemWrite) {
        const startedAt = startActivityTimer();
        // Sửa dòng có sẵn: chỉ gửi nhà máy khi đổi; tạo dòng mới: gửi khi đã chọn nhà máy.
        const factoryPart = savedItemId
          ? (factoryChanged ? factoryChoicePayload(choice) : {})
          : (isFactoryChoiceEmpty(choice) ? {} : factoryChoicePayload(choice));
        const response = savedItemId
          ? await updateDatabaseRow(databaseEndpoints.itemCodes, savedItemId, { item_code: nextItemCode, ...factoryPart })
          : await createDatabaseRow<PurchaseItemCodeRecord>(databaseEndpoints.itemCodes, { id_chi_tiet: detailId, item_code: nextItemCode, ...factoryPart });
        wrote = true;
        const row = (response && typeof response === "object" && "data" in response ? (response as { data: unknown }).data : response) as (Partial<PurchaseItemCodeRecord> & { nha_may_moi_ket_qua?: FactorySaveResult }) | null;
        if (!savedItemId && row?.id_item_code) {
          targetId = row.id_item_code;
          setCreatedItemId(row.id_item_code);
        }
        const factoryText = (value: FactoryChoice) => describeFactoryChoice(value, factories).label || "(trống)";
        recordActivity(user, {
          startedAt,
          action: "EDIT_SHIPMENT_DETAILS",
          location: "ShipmentDetailModal/Details",
          detail: `Đơn ${orderCode}; hàng ${lineName}: Item Code ${(item?.item_code || "").trim() || "(trống)"} → ${nextItemCode || "(trống)"}, nhà máy: ${factoryText(factoryChoiceFromItem(item))} → ${factoryText(choice)} (sửa từ popup)`,
        });
        if (row?.nha_may_moi_ket_qua) {
          const notice = factorySaveNotice(row.nha_may_moi_ket_qua, (id) => suppliers.find((candidate) => candidate.id_ncc === id)?.ten_ncc || id);
          notify(t(notice.key, notice.params), "info");
        }
      }
      if (productChanged || nameChanged) {
        const ordered = orderSpecs(product?.thuoc_tinh_kha_dung, specs);
        await confirmInternationalProductCode(targetId ? { id_item_code: targetId } : { id_chi_tiet: detailId }, {
          vtf_itemcode: code, quy_cach: ordered, lam_ten_mac_dinh: offerDefault && makeDefault,
          // Chỉ gửi tên khi người dùng sửa: không sửa thì BE tự lấy tên đã lưu / tên mặc định MỚI NHẤT (danh mục ở trình duyệt có thể cũ).
          ...(nameChanged ? { ten_thu_y: trimmedName } : {}),
        });
        wrote = true;
        invalidateProductCatalog();
      }
      notify(t("icdSaved", { no: lineNo }), "success");
      onClose();
      await onSaved();
    } catch (error) {
      notify(error instanceof Error ? error.message : t("productCodeSaveError"), "error");
      // Đã ghi một phần (vd item code xong, chọn mã lỗi): tải lại để bảng khớp DB.
      if (wrote) await Promise.resolve(onSaved()).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-99999 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-gray-900/40" onClick={() => { if (!busy) onClose(); }} />
      <div role="dialog" aria-modal="true" aria-label={t("icdTitle", { no: lineNo, name: lineName })} className="relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl dark:bg-gray-900 sm:mx-4 sm:max-w-xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <div className="min-w-0">
            <h3 className="break-words text-base font-semibold text-gray-900 dark:text-white">{t("icdTitle", { no: lineNo, name: lineName || "—" })}</h3>
            <p className="mt-0.5 text-xs text-gray-500">{t("icdSubtitle")}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label={t("close")} className="h-9 w-9 shrink-0 rounded-lg text-xl leading-none text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">×</button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5">
          <div className="flex flex-col gap-3">
            <label className="flex min-w-0 flex-col gap-1.5 sm:max-w-[14rem]">
              <span className={LABEL}>{t("itemCode")}</span>
              <input value={itemCode} disabled={busy} onChange={(event) => setItemCode(event.target.value)} placeholder="Item code" className={INPUT} />
            </label>
            {/* Ô nhà máy dùng lại FactoryPicker của bảng (một hàng Nhà máy | Mã | Quốc gia, gõ lọc, + Nhà máy mới). */}
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={LABEL}>{t("icdFactory")}</span>
              <FactoryPicker id={`icd-factory-${detailId}`} factories={factories} suppliers={suppliers} supplier={supplier} value={choice} disabled={busy} onChange={setChoice} />
            </div>
          </div>

          <div className="h-px bg-gray-100 dark:bg-gray-800" />

          {mode === "local" ? (
            <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600 dark:bg-white/[0.03] dark:text-gray-300">{t("icdSaveRowFirst")}</p>
          ) : (
            <>
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className={LABEL}>{t("productCodeLabel")}</span>
                {!searching && code ? (
                  <div className="flex min-w-0 items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700">
                    <span className="min-w-0 flex-1 break-words text-sm text-gray-800 dark:text-gray-200">
                      <span className="font-mono text-[13px] font-semibold text-gray-900 dark:text-white">{code}</span>
                      <span> · {savedName || t("productQuarantineMissing")}</span>
                    </span>
                    <button type="button" disabled={busy} onClick={() => setSearching(true)} className={LINK}>{t("icdChange")}</button>
                  </div>
                ) : (
                  <>
                    <input value={query} autoFocus disabled={busy} onChange={(event) => setQuery(event.target.value)} placeholder={t("productCodeSearch")} aria-label={t("productCodeSearch")} className={INPUT} />
                    <div className="max-h-60 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700">
                      {options.length ? options.map(({ product: option, suggested }) => (
                        <button
                          key={option.vtf_itemcode}
                          type="button"
                          disabled={busy}
                          onClick={() => pick(option.vtf_itemcode)}
                          className={`flex w-full min-w-0 items-start gap-3 border-b border-gray-100 px-3 py-2.5 text-left last:border-b-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-white/[0.03] ${option.vtf_itemcode === code ? "bg-brand-50 dark:bg-brand-500/10" : ""}`}
                        >
                          <span className="w-24 shrink-0 font-mono text-[13px] font-semibold text-gray-900 dark:text-white">{option.vtf_itemcode}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm text-gray-800 dark:text-gray-200">
                              {(option.vtf_itemcode === item?.vtf_itemcode ? lineVetName(item, option) : quarantineName(option)) || <span className="text-gray-400">{t("productQuarantineMissing")}</span>}
                              {suggested && <span className="ml-1 text-[11px] font-semibold text-brand-600 dark:text-brand-300">· {t("icdSuggested")}</span>}
                            </span>
                            <span className="block break-words text-xs text-gray-500">{option.name_en}</span>
                          </span>
                        </button>
                      )) : <p className="px-3 py-3 text-xs text-gray-400">{query.trim() ? t("productCodeSearchEmpty") : t("productCodeNone")}</p>}
                    </div>
                    {code && <button type="button" disabled={busy} onClick={() => { setSearching(false); setQuery(""); }} className={`${LINK} self-start`}>{t("cancel")}</button>}
                  </>
                )}
              </div>

              {code && (
                <div className="flex min-w-0 flex-col gap-2">
                  <span className={LABEL}>{t("productAttributes")}</span>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    {specOptions.length === 0 && <span className="text-xs text-gray-500">{t("icdNoSpecs")}</span>}
                    {specOptions.map((value) => (
                      <label key={value} className="flex min-h-9 items-center gap-2 text-sm text-gray-800 dark:text-gray-200">
                        <input type="checkbox" disabled={busy} checked={specs.some((spec) => specKey(spec) === specKey(value))} onChange={() => toggleSpec(value)} className="h-4 w-4 accent-brand-500" />
                        <span className="break-all">{value}</span>
                      </label>
                    ))}
                    {!addingSpec && <button type="button" disabled={busy} onClick={() => setAddingSpec(true)} className={LINK}>+ {t("productCodeAddSpec")}</button>}
                  </div>
                  {addingSpec && (
                    <div className="flex min-w-0 gap-2">
                      <input
                        value={newSpec}
                        autoFocus
                        maxLength={60}
                        disabled={busy}
                        onChange={(event) => setNewSpec(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") { event.preventDefault(); addSpec(); }
                          if (event.key === "Escape") { event.preventDefault(); setAddingSpec(false); setNewSpec(""); }
                        }}
                        placeholder={t("productCodeNewSpecPlaceholder")}
                        aria-label={t("productCodeNewSpecPlaceholder")}
                        className={INPUT}
                      />
                      <button type="button" disabled={busy || !typedSpec} onClick={addSpec} className="h-10 shrink-0 rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-700 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200">{t("icdAdd")}</button>
                    </div>
                  )}
                </div>
              )}

              {code && (
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor={`icd-vet-name-${detailId}`} className={LABEL}>{t("productNameVnOriginal")}{nameMissing && <span className="text-error-500"> *</span>}</label>
                  <input
                    id={`icd-vet-name-${detailId}`}
                    value={nameValue}
                    disabled={busy}
                    maxLength={255}
                    onChange={(event) => setNameDraft(event.target.value)}
                    placeholder={t("productQuarantinePlaceholder")}
                    className={`${INPUT} ${nameMissing ? "border-error-500" : ""}`}
                  />
                  {nameMissing
                    ? <span className="text-xs text-error-600 dark:text-error-400">{t("icdQuarantineRequired")}</span>
                    : <span className="text-xs text-gray-500">{t("icdNameHint")}</span>}
                  {offerDefault && (
                    <label className="flex min-h-9 items-center gap-2 text-sm text-gray-800 dark:text-gray-200">
                      <input type="checkbox" disabled={busy} checked={makeDefault} onChange={(event) => setDefaultChoice(event.target.checked)} className="h-4 w-4 shrink-0 accent-brand-500" />
                      <span className="min-w-0">{t("icdMakeDefault")}</span>
                    </label>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800 sm:flex-row sm:justify-end sm:px-5">
          <button type="button" onClick={onClose} disabled={busy} className="h-10 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-700 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
          <button type="button" onClick={() => void save()} disabled={busy} className="h-10 rounded-lg bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50">
            {busy ? t("saving") : t("save")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
