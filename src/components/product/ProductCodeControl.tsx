"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/context/LanguageContext";
import { useSystemNotification } from "@/context/SystemNotificationContext";
import { useProductCatalog } from "@/hooks/useProductCatalog";
import { suggestProductCode, type ProductCodeChoice, type ProductCodeResult } from "@/services/productApi";
import type { ProductCodeFields, ProductCodeSuggestion, ProductRecord } from "@/types/product";
import QuarantineNameEditor from "@/components/product/QuarantineNameEditor";
import { useAuth } from "@/context/AuthContext";
import { buildVtfCode, hasProductName, missingSpec, normalizeItemCodeKey, orderSpecs, productNameOf, searchProducts, specKey, specList, specValues, variantLabel, type ProductNameKind } from "@/utils/productCode";

const LINK = "text-[11px] font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-50 dark:text-brand-300";
const CHIP = "max-w-full break-all rounded-md border border-brand-200 px-2 py-0.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/40 dark:text-brand-300";
/** Quy cách đang gán cho dòng. */
const CHIP_ACTIVE = "max-w-full break-all rounded-md border border-brand-500 bg-brand-500 px-2 py-0.5 text-[11px] font-semibold text-white";
const CHIP_ADD = "rounded-md border border-dashed border-gray-300 px-2 py-0.5 text-[11px] font-semibold text-gray-500 hover:border-brand-300 hover:text-brand-600 disabled:opacity-50 dark:border-gray-600 dark:text-gray-400";

// Gợi ý dùng chung trong trang (nhiều dòng cùng tên / item code chỉ gọi BE một lần).
const suggestionCache = new Map<string, Promise<ProductCodeSuggestion>>();
function cachedSuggestion(name: string, factoryName: string, itemCode: string): Promise<ProductCodeSuggestion> {
  const key = `${name.trim().toLowerCase()}|${factoryName.trim().toUpperCase()}|${normalizeItemCodeKey(itemCode)}`;
  let request = suggestionCache.get(key);
  if (!request) {
    request = suggestProductCode({ name, factoryName, itemCode });
    suggestionCache.set(key, request);
    request.catch(() => suggestionCache.delete(key));
  }
  return request;
}

/**
 * Mã sản phẩm công ty + quy cách của một dòng hàng (đơn quốc tế: dòng item code; đơn trong nước: dòng hàng): VTF code (mã + quy cách) và
 * "tên tiếng Việt – quy cách". BE tự điền khi lưu dòng. Trên ô:
 * - dòng có mã: hiện mọi quy cách của mã, quy cách của dòng có ✓. Một dòng có thể mang NHIỀU quy cách: bấm một quy cách để bật / tắt (lưu
 *   ngay; bỏ hết được — dòng không có quy cách); "+ Quy cách mới" mở ô gõ → thêm vào các quy cách của dòng và vào danh mục của mã (kể cả mã
 *   chưa có quy cách nào);
 * - gợi ý nhận ra mã nhưng chưa rõ quy cách: nút từng quy cách của mã gợi ý (bấm = gán mã + quy cách);
 * - dòng trống (vd đơn cũ chưa lưu lại): BE đoán được → hiện mã gợi ý, bấm vào mã là chọn luôn; không khớp → "Chưa có mã hàng công ty phù hợp".
 * Chọn mã / Đổi mã mở hộp thoại chỉ để chọn MÃ (gợi ý + tìm danh mục); quy cách chọn ở ô bên ngoài (người dùng chốt). Giữ mã cũ thì giữ quy
 * cách; đổi sang mã khác thì quy cách của dòng bỏ trống (quy cách thuộc từng mã). Chọn xong BE tự ghi nhớ
 * tên hàng NCC (+ item code nhà máy) vào mã để lần sau tự điền.
 * Tên hiện (người dùng chốt 16/12/2026): phần XNK (đơn quốc tế) truyền nameKind="quarantine" → chỉ hiện Tên kiểm dịch (name_vn_goc) + nút Sửa tên kiểm dịch;
 * chỗ khác (mua trong nước, kho) mặc định Tên bán hàng (name_vn). Mã chưa có tên kiểm dịch không chọn được (BE PRODUCT_NAME_MISSING) → nút nhập tên
 * kiểm dịch ngay tại chỗ (QuarantineNameEditor, cần quyền sửa Danh mục sản phẩm).
 */
export default function ProductCodeControl({
  value, lineName, source, canEdit, onConfirm, onSaved, inline = false, nameKind = "sales",
}: {
  value: ProductCodeFields | null;
  lineName: string;
  /** Nhà máy + item code của dòng (đơn quốc tế) — giúp gợi ý và được ghi nhớ khi chọn mã. */
  source?: { factoryName?: string | null; itemCode?: string | null };
  canEdit: boolean;
  onConfirm: (choice: ProductCodeChoice) => Promise<ProductCodeResult>;
  onSaved?: () => void | Promise<void>;
  /** Một hàng (nhãn · mã · tên · quy cách · Đổi mã, thiếu chỗ thì xuống dòng) — bảng Chi tiết đơn hàng, cùng kiểu hàng nhà máy bên trên. */
  inline?: boolean;
  /** Tên tiếng Việt hiện trên ô: "quarantine" = Tên kiểm dịch (phần XNK), "sales" = Tên bán hàng (mặc định). */
  nameKind?: ProductNameKind;
}) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const canEditName = can("catalogProducts", "edit");
  const { notify } = useSystemNotification();
  const { products, byCode, reload } = useProductCatalog();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<ProductCodeSuggestion | null>(null);
  const [adding, setAdding] = useState(false);
  const [newSpec, setNewSpec] = useState("");
  const code = value?.vtf_itemcode || "";
  const spec = specValues(value?.quy_cach);
  const product = code ? byCode.get(code) : undefined;
  const factoryName = String(source?.factoryName || "");
  const itemCode = String(source?.itemCode || "");
  const needsSpec = Boolean(product && missingSpec(product.thuoc_tinh_kha_dung, spec));
  // Quy cách của mã + quy cách dòng đang mang mà danh mục không còn (vd dữ liệu cũ) — vẫn hiện để bỏ chọn được.
  const specs = [...specList(product?.thuoc_tinh_kha_dung), ...spec.filter((value) => !specList(product?.thuoc_tinh_kha_dung).some((item) => specKey(item) === specKey(value)))];

  useEffect(() => {
    if (code || !lineName.trim()) return;
    let active = true;
    cachedSuggestion(lineName, factoryName, itemCode)
      .then((result) => { if (active) setHint(result); })
      .catch(() => { if (active) setHint(null); });
    return () => { active = false; };
  }, [code, lineName, factoryName, itemCode]);

  const save = async (choice: ProductCodeChoice) => {
    setBusy(true);
    try {
      const result = await onConfirm(choice);
      suggestionCache.clear();
      reload();
      const shown = buildVtfCode(choice.vtf_itemcode, orderSpecs(byCode.get(choice.vtf_itemcode)?.thuoc_tinh_kha_dung, choice.quy_cach));
      const added = specValues(result?.added);
      notify(added.length ? t("productCodeSavedNewSpec", { code: shown, spec: added.join(", ") }) : t("productCodeSaved", { code: shown }), "success");
      setOpen(false);
      setAdding(false);
      setNewSpec("");
      await onSaved?.();
    } catch (error) {
      notify(error instanceof Error ? error.message : t("productCodeSaveError"), "error");
    } finally {
      setBusy(false);
    }
  };

  const typedSpec = newSpec.replace(/\s+/g, " ").trim();
  const saveNewSpec = () => { if (code && typedSpec) void save({ vtf_itemcode: code, quy_cach: [...spec, typedSpec] }); };
  /** Bật / tắt một quy cách của dòng (lưu ngay). */
  const toggleSpec = (item: string) => {
    const on = spec.some((value) => specKey(value) === specKey(item));
    const next = on ? spec.filter((value) => specKey(value) !== specKey(item)) : [...spec, item];
    void save({ vtf_itemcode: code, quy_cach: next.length ? next : null });
  };
  const hintProduct = !code && hint?.vtf_itemcode ? byCode.get(hint.vtf_itemcode) : undefined;
  const hintReady = Boolean(hintProduct && hint?.du_quy_cach);
  // Mã gợi ý chưa có Tên sản phẩm: không bấm chọn được (tem phụ sẽ thiếu tên) — nhắc bổ sung ở danh mục.
  const hintNamed = hasProductName(hintProduct);

  return (
    <div className={inline ? "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" : "min-w-0 space-y-1"}>
      <p className={`text-[10px] font-semibold uppercase tracking-wide text-gray-400 ${inline ? "shrink-0" : ""}`}>{t("productCodeLabel")}</p>
      {code ? (
        <>
          <span className="inline-block max-w-full break-all rounded-md bg-gray-900 px-2 py-0.5 font-mono text-xs font-semibold text-white dark:bg-white/10">
            {buildVtfCode(code, spec)}
          </span>
          <p className="break-words text-xs text-gray-700 dark:text-gray-300">{product ? variantLabel(product, spec, nameKind) || "—" : "—"}</p>
          {nameKind === "quarantine" && product && !hasProductName(product) && <p className="text-[11px] text-warning-700 dark:text-warning-300">{t("productQuarantineMissing")}</p>}
          {nameKind === "quarantine" && product && canEdit && <QuarantineNameEditor key={`${product.vtf_itemcode}|${product.name_vn_goc ?? ""}`} product={product} />}
          {needsSpec && <p className="text-[11px] text-warning-700 dark:text-warning-300">{t("productCodePickSpec")}</p>}
          {canEdit && (
            // Mọi quy cách của mã: quy cách của dòng tô đậm (một dòng có thể nhiều); bấm để bật / tắt; "+ Mới" gõ quy cách chưa có.
            <div className="flex flex-wrap gap-1">
              {specs.map((item) => {
                const current = spec.some((value) => specKey(value) === specKey(item));
                return (
                  <button
                    key={item}
                    type="button"
                    disabled={busy}
                    aria-pressed={current}
                    onClick={() => toggleSpec(item)}
                    className={current ? CHIP_ACTIVE : CHIP}
                  >
                    {current ? "✓ " : ""}{item}
                  </button>
                );
              })}
              {!adding && <button type="button" disabled={busy} onClick={() => setAdding(true)} className={CHIP_ADD}>+ {t("productCodeAddSpec")}</button>}
            </div>
          )}
          {canEdit && adding && (
            <div className={`flex min-w-0 gap-1.5 ${inline ? "basis-full" : ""}`}>
              <input
                value={newSpec}
                autoFocus
                disabled={busy}
                maxLength={60}
                onChange={(event) => setNewSpec(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") { event.preventDefault(); saveNewSpec(); }
                  if (event.key === "Escape") { event.preventDefault(); setAdding(false); setNewSpec(""); }
                }}
                placeholder={t("productCodeNewSpecPlaceholder")}
                aria-label={t("productCodeNewSpecPlaceholder")}
                className="h-8 min-w-0 flex-1 rounded-md border border-gray-200 bg-white px-2 text-xs text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              />
              <button type="button" disabled={busy || !typedSpec} onClick={saveNewSpec} className="h-8 shrink-0 rounded-md bg-brand-500 px-2.5 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50">{t("save")}</button>
              <button type="button" disabled={busy} onClick={() => { setAdding(false); setNewSpec(""); }} className="h-8 shrink-0 rounded-md border border-gray-200 px-2 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
            </div>
          )}
        </>
      ) : hintProduct ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit && hintNamed ? (
              // Bấm vào mã gợi ý là chọn luôn (người dùng chốt 20/11/2026: bỏ nút "Dùng mã này").
              <button
                type="button"
                disabled={busy}
                onClick={() => void save({ vtf_itemcode: hintProduct.vtf_itemcode, quy_cach: hint?.quy_cach || null })}
                title={t("productCodeSuggestedClick")}
                className="max-w-full break-all rounded-md border border-dashed border-brand-400 px-2 py-0.5 text-left font-mono text-xs font-semibold text-brand-700 hover:border-solid hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/50 dark:text-brand-300 dark:hover:bg-brand-500/10"
              >
                {buildVtfCode(hintProduct.vtf_itemcode, hint?.quy_cach)}
              </button>
            ) : (
              <span className="break-all rounded-md border border-dashed border-brand-300 px-2 py-0.5 font-mono text-xs font-semibold text-brand-700 dark:border-brand-500/50 dark:text-brand-300">
                {buildVtfCode(hintProduct.vtf_itemcode, hint?.quy_cach)}
              </span>
            )}
            <span className="text-[10px] font-semibold text-brand-600 dark:text-brand-300">{t(canEdit && hintNamed ? "productCodeSuggestedClick" : "productCodeSuggested")}</span>
          </div>
          {!hintNamed && <p className="text-[11px] text-warning-700 dark:text-warning-300">{t(canEdit && canEditName ? "productCodeNoName" : "productCodeNoNameAsk")}</p>}
          {!hintNamed && canEdit && <QuarantineNameEditor key={hintProduct.vtf_itemcode} product={hintProduct} />}
          <p className="break-words text-xs text-gray-700 dark:text-gray-300">{variantLabel(hintProduct, hint?.quy_cach, nameKind) || "—"}</p>
          {!hintReady && <p className="text-[11px] text-warning-700 dark:text-warning-300">{t("productCodePickSpec")}</p>}
          {canEdit && hintNamed && !hintReady && (
            // Gợi ý nhận ra mã nhưng chưa rõ quy cách: bấm một quy cách có sẵn là gán luôn mã + quy cách.
            <div className="flex flex-wrap gap-1">
              {specList(hintProduct.thuoc_tinh_kha_dung).map((item) => (
                <button key={item} type="button" disabled={busy} onClick={() => void save({ vtf_itemcode: hintProduct.vtf_itemcode, quy_cach: [item] })} className={CHIP}>{item}</button>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-gray-400">{t("productCodeNone")}</p>
      )}
      {canEdit && (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <button type="button" disabled={busy} onClick={() => setOpen(true)} className={LINK}>
            {t(code ? "productCodeChange" : hintProduct ? "productCodeChooseOther" : "productCodeChoose")}
          </button>
        </div>
      )}
      {open && typeof document !== "undefined" && createPortal(
        <ProductCodePicker
          products={products}
          lineName={lineName}
          initialProduct={code || hint?.vtf_itemcode || ""}
          hint={hint}
          nameKind={nameKind}
          busy={busy}
          onClose={() => setOpen(false)}
          // Giữ mã đang có → giữ quy cách của dòng; chọn đúng mã gợi ý → quy cách gợi ý; mã khác → chưa có quy cách (chọn ở ô bên ngoài).
          onConfirm={(picked) => save({
            vtf_itemcode: picked,
            quy_cach: picked === code ? (spec.length ? spec : null) : !code && picked === hint?.vtf_itemcode ? hint?.quy_cach || null : null,
          })}
        />,
        document.body,
      )}
    </div>
  );
}

/** Hộp chọn MÃ sản phẩm công ty cho một dòng: gợi ý theo tên + tìm trong danh mục. Không chọn quy cách ở đây (ô bên ngoài đã có). */
function ProductCodePicker({
  products, lineName, initialProduct, hint, nameKind, busy, onClose, onConfirm,
}: {
  products: ProductRecord[];
  lineName: string;
  initialProduct: string;
  hint: ProductCodeSuggestion | null;
  nameKind: ProductNameKind;
  busy: boolean;
  onClose: () => void;
  onConfirm: (vtfItemcode: string) => Promise<void>;
}) {
  const { t } = useLanguage();
  const { can } = useAuth();
  const canEditName = can("catalogProducts", "edit");
  const byCode = useMemo(() => new Map(products.map((product) => [product.vtf_itemcode, product])), [products]);
  const [query, setQuery] = useState("");
  const [productCode, setProductCode] = useState(initialProduct);
  // Mã chưa có Tên sản phẩm hiện mờ, không chọn được (người dùng chốt 07/12/2026).
  const product = hasProductName(byCode.get(productCode)) ? byCode.get(productCode) : undefined;
  const results = useMemo(() => searchProducts(products, query), [products, query]);
  const suggestions = (hint?.products || []).filter((item) => byCode.has(item.vtf_itemcode));

  useEffect(() => {
    // preventDefault: bảng trượt bên dưới (phiếu kho) bỏ qua Esc đã xử lý — Esc chỉ đóng hộp này.
    // Esc đã được ô nhập tên kiểm dịch xử lý (defaultPrevented) thì không đóng hộp.
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy && !event.defaultPrevented) { event.preventDefault(); onClose(); } };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [busy, onClose]);

  const row = (code: string, extra?: string) => {
    const item = byCode.get(code);
    const named = hasProductName(item);
    const active = named && code === productCode;
    const noNameText = t(canEditName ? "productCodeNoName" : "productCodeNoNameAsk");
    return (
      <div key={code} className="space-y-1">
        <button
          type="button"
          disabled={!named}
          onClick={() => setProductCode(code)}
          title={named ? undefined : noNameText}
          className={`flex w-full min-w-0 items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-60 ${active ? "border-brand-400 bg-brand-50 dark:border-brand-500/60 dark:bg-brand-500/10" : "border-gray-200 hover:bg-gray-50 disabled:hover:bg-transparent dark:border-gray-700 dark:hover:bg-white/[0.03]"}`}
        >
          <span className="shrink-0 font-mono text-xs font-semibold text-gray-900 dark:text-white">{code}</span>
          <span className="min-w-0 flex-1">
            <span className="block break-words text-gray-800 dark:text-gray-200">{productNameOf(item, nameKind) || "—"}</span>
            <span className="block break-words text-xs text-gray-400">{item?.name_en}{extra ? ` · ${extra}` : ""}</span>
            {!named && <span className="block text-[11px] font-semibold text-warning-700 dark:text-warning-300">{noNameText}</span>}
          </span>
        </button>
        {/* Mã chưa có tên kiểm dịch: nhập ngay tại đây (người dùng chốt 16/12/2026) — lưu xong danh mục tải lại, mã chọn được. */}
        {!named && item && <div className="pl-3"><QuarantineNameEditor product={item} onSaved={() => setProductCode(code)} /></div>}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-99999 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-gray-900/40" onClick={() => { if (!busy) onClose(); }} />
      <div role="dialog" aria-modal="true" aria-label={t("productCodePickerTitle")} className="relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl dark:bg-gray-900 sm:mx-4 sm:max-w-xl sm:rounded-2xl">
        <div className="border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">{t("productCodePickerTitle")}</h3>
          <p className="mt-0.5 break-words text-xs text-gray-500">{lineName || "—"}</p>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 sm:px-5">
          {suggestions.length > 0 && (
            <section className="space-y-2">
              <p className="text-xs font-semibold text-gray-500">{t("productCodeSuggestions")}</p>
              {suggestions.map((item) => row(item.vtf_itemcode, t("productCodeMatch", { score: item.score })))}
            </section>
          )}
          <section className="space-y-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("productCodeSearch")}
              aria-label={t("productCodeSearch")}
              className="h-10 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {results.length ? results.map((item) => row(item.vtf_itemcode)) : <p className="text-xs text-gray-400">{t("productCodeSearchEmpty")}</p>}
            </div>
          </section>
          {product && (
            <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-700 dark:bg-white/[0.03] dark:text-gray-200">
              <span className="font-mono font-semibold">{product.vtf_itemcode}</span> · {productNameOf(product, nameKind)}
              <span className="mt-1 block text-gray-500">{t("productCodeWillRemember")}</span>
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 px-4 py-3 dark:border-gray-800 sm:flex-row sm:justify-end sm:px-5">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 dark:border-gray-700 dark:text-gray-300">{t("cancel")}</button>
          <button
            type="button"
            disabled={busy || !product}
            onClick={() => { if (product) void onConfirm(product.vtf_itemcode); }}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
          >
            {busy ? t("productCodeSaving") : product ? t("productCodeSave", { code: product.vtf_itemcode }) : t("productCodeSelectFirst")}
          </button>
        </div>
      </div>
    </div>
  );
}
