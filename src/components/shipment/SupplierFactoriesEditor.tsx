"use client";

import React, { useMemo, useState } from "react";
import { useLanguage } from "@/context/LanguageContext";
import type { FactoryRecord, SupplierRecord } from "@/types/postgresShipment";
import { factoryLabel, factoryMatchesQuery, type SupplierFactoryDraft } from "@/utils/factoryCatalog";

// Mục "Nhà máy" trong form nhà cung cấp (Danh mục › Nhà cung cấp). Mỗi nhà máy một cơ sở: tên + một mã + quốc gia, thuộc tối đa một
// nhà cung cấp (1 NCC : N nhà máy). Ở đây: thêm nhà máy mới, sửa tên / mã / quốc gia, gắn nhà máy độc lập hoặc chuyển nhà máy của NCC
// khác về NCC này, bỏ ra (nhà máy thành độc lập — không xoá). Chỉ sửa trên form; trang cha ghi khi bấm Lưu (planSupplierFactoryChanges).
// Bố cục: mỗi nhà máy một hàng 3 ô (Tên · Mã · Quốc gia) + nút bỏ; hàng cuối nhập đủ 3 ô rồi bấm Thêm. Khung hẹp (form ở cột phải
// màn lớn, điện thoại) thì đo theo bề rộng khung (@container): tên một hàng, mã + quốc gia một hàng.

interface Props {
  label: string;
  drafts: SupplierFactoryDraft[];
  factories: FactoryRecord[];
  suppliers: SupplierRecord[];
  /** id nhà cung cấp đang sửa ("" = đang thêm mới). */
  supplierId: string;
  /** Quốc gia mặc định cho nhà máy mới (nước của nhà cung cấp; nhà máy có thể ở nước khác — sửa được). */
  defaultCountry: string;
  disabled?: boolean;
  onChange: (drafts: SupplierFactoryDraft[]) => void;
}

const INPUT = "h-10 w-full min-w-0 rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm outline-none focus:border-brand-400 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white";
// Tên | Mã | Quốc gia | nút. Khung hẹp: tên chiếm cả hàng, mã + quốc gia + nút một hàng.
const ROW = "grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_auto] gap-2 @md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto]";
const NAME_CELL = "col-span-3 @md:col-span-1";

const EMPTY_NEW = { ten_nha_may: "", ma_nha_may: "", quoc_gia: "" };

export default function SupplierFactoriesEditor({ label, drafts, factories, suppliers, supplierId, defaultCountry, disabled = false, onChange }: Props) {
  const { t } = useLanguage();
  // Hàng thêm mới; quốc gia trống thì khi thêm lấy nước của nhà cung cấp.
  const [draftNew, setDraftNew] = useState(EMPTY_NEW);
  const countries = useMemo(() => Array.from(new Set(factories.map((factory) => String(factory.quoc_gia || "").trim()).filter(Boolean))).sort(), [factories]);
  const supplierName = (id: string | null | undefined) => suppliers.find((supplier) => supplier.id_ncc === id)?.ten_ncc || id || "";
  const usedIds = new Set(drafts.map((draft) => draft.id_nha_may).filter(Boolean));
  // Nhà máy đã có (độc lập hoặc của NCC khác) khớp tên hoặc mã đang gõ: gắn / chuyển về NCC này thay vì tạo trùng.
  const queries = [draftNew.ten_nha_may, draftNew.ma_nha_may].map((value) => value.trim()).filter(Boolean);
  const matches = queries.length
    ? factories.filter((factory) => !usedIds.has(factory.id_nha_may) && factory.id_ncc !== supplierId && queries.some((query) => factoryMatchesQuery(factory, query))).slice(0, 8)
    : [];

  const update = (key: string, patch: Partial<SupplierFactoryDraft>) => onChange(drafts.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));
  const linkExisting = (factory: FactoryRecord) => {
    onChange([...drafts, { key: factory.id_nha_may, id_nha_may: factory.id_nha_may, ten_nha_may: factory.ten_nha_may, ma_nha_may: String(factory.ma_nha_may || ""), quoc_gia: String(factory.quoc_gia || "") }]);
    setDraftNew(EMPTY_NEW);
  };
  const addNew = () => {
    const name = draftNew.ten_nha_may.trim().replace(/\s+/g, " ").toUpperCase();
    if (!name) return;
    onChange([...drafts, {
      key: `new-${Date.now()}`,
      id_nha_may: null,
      ten_nha_may: name,
      ma_nha_may: draftNew.ma_nha_may.trim().toUpperCase(),
      quoc_gia: (draftNew.quoc_gia.trim() || defaultCountry.trim()).toUpperCase(),
    }]);
    setDraftNew(EMPTY_NEW);
  };
  const onNewKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addNew();
    }
  };

  return (
    <div role="group" aria-label={label} className="@container space-y-2">
      <div>
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
        <span className="mt-0.5 block text-xs text-gray-400">{t("supplierFactoriesHint")}</span>
      </div>
      <div className={`${ROW} hidden px-0.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400 @md:grid`} aria-hidden="true">
        <span>{t("factoryName")}</span>
        <span>{t("factoryCode")}</span>
        <span>{t("factoryCountryLabel")}</span>
        <span className="w-16" />
      </div>
      {drafts.length === 0 && <p className="rounded-xl border border-dashed border-gray-200 px-3 py-2.5 text-xs text-gray-400 dark:border-gray-700">{t("supplierFactoriesEmpty")}</p>}
      {drafts.map((draft, index) => {
        const original = draft.id_nha_may ? factories.find((factory) => factory.id_nha_may === draft.id_nha_may) : null;
        const movedFrom = original && original.id_ncc !== supplierId ? original.id_ncc : undefined;
        const number = index + 1;
        return (
          <div key={draft.key} className="space-y-1">
            <div className={ROW}>
              <div className={`relative ${NAME_CELL}`}>
                <input value={draft.ten_nha_may} disabled={disabled} onChange={(event) => update(draft.key, { ten_nha_may: event.target.value.toUpperCase() })} placeholder={t("factoryName")} aria-label={`${t("factoryName")} ${number}`} title={draft.ten_nha_may} className={`${INPUT} ${draft.id_nha_may ? "" : "pr-14"}`} />
                {!draft.id_nha_may && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded bg-warning-50 px-1.5 text-[10px] font-semibold text-warning-700 dark:bg-warning-500/10 dark:text-warning-400">{t("factoryCodeNew")}</span>}
              </div>
              <input value={draft.ma_nha_may} disabled={disabled} onChange={(event) => update(draft.key, { ma_nha_may: event.target.value.toUpperCase() })} placeholder={t("factoryCode")} aria-label={`${t("factoryCode")} ${number}`} className={INPUT} />
              <input value={draft.quoc_gia} disabled={disabled} list="supplier-factory-countries" onChange={(event) => update(draft.key, { quoc_gia: event.target.value.toUpperCase() })} placeholder={t("factoryCountryLabel")} aria-label={`${t("factoryCountryLabel")} ${number}`} className={INPUT} />
              <button type="button" disabled={disabled} onClick={() => onChange(drafts.filter((item) => item.key !== draft.key))} title={t("supplierFactoryRemove")} aria-label={`${t("supplierFactoryRemove")} ${number}`} className="h-10 w-16 rounded-xl px-2 text-xs font-semibold text-error-600 hover:bg-error-50 disabled:opacity-50 dark:hover:bg-error-500/10">{t("supplierFactoryRemove")}</button>
            </div>
            {movedFrom !== undefined && (
              <p className="break-words px-0.5 text-xs text-warning-700 dark:text-warning-400">
                {movedFrom ? t("supplierFactoryMoveNote", { supplier: supplierName(movedFrom) }) : t("supplierFactoryLinkNote")}
              </p>
            )}
          </div>
        );
      })}
      <datalist id="supplier-factory-countries">{countries.map((country) => <option key={country} value={country} />)}</datalist>
      <div className="space-y-2 border-t border-dashed border-gray-200 pt-2 dark:border-gray-700">
        <div className={ROW}>
          <input value={draftNew.ten_nha_may} disabled={disabled} onChange={(event) => setDraftNew((current) => ({ ...current, ten_nha_may: event.target.value.toUpperCase() }))} onKeyDown={onNewKeyDown} placeholder={t("supplierFactoryAddPlaceholder")} aria-label={t("supplierFactoryAddPlaceholder")} className={`${INPUT} ${NAME_CELL}`} />
          <input value={draftNew.ma_nha_may} disabled={disabled} onChange={(event) => setDraftNew((current) => ({ ...current, ma_nha_may: event.target.value.toUpperCase() }))} onKeyDown={onNewKeyDown} placeholder={t("factoryCode")} aria-label={`${t("factoryCode")} (${t("supplierFactoryAddNew")})`} className={INPUT} />
          <input value={draftNew.quoc_gia} disabled={disabled} list="supplier-factory-countries" onChange={(event) => setDraftNew((current) => ({ ...current, quoc_gia: event.target.value.toUpperCase() }))} onKeyDown={onNewKeyDown} placeholder={defaultCountry.trim().toUpperCase() || t("factoryCountryLabel")} aria-label={`${t("factoryCountryLabel")} (${t("supplierFactoryAddNew")})`} className={INPUT} />
          <button type="button" onClick={addNew} disabled={disabled || !draftNew.ten_nha_may.trim()} className="h-10 w-16 rounded-xl border border-brand-200 px-2 text-xs font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50 dark:border-brand-500/40 dark:hover:bg-brand-500/10">{t("supplierFactoryAddNew")}</button>
        </div>
        {matches.length > 0 && (
          <div className="space-y-1 rounded-xl border border-gray-200 p-1.5 dark:border-gray-700">
            <p className="px-2 pt-1 text-[11px] font-semibold text-gray-400">{t("supplierFactoryExisting")}</p>
            {matches.map((factory) => (
              <button key={factory.id_nha_may} type="button" disabled={disabled} onClick={() => linkExisting(factory)} className="flex min-h-9 w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-white/[0.03]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{factoryLabel(factory)}</span>
                  <span className="block truncate text-[11px] text-gray-400">{factory.id_ncc ? supplierName(factory.id_ncc) : t("factoryIndependent")}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-brand-600 dark:text-brand-300">{factory.id_ncc ? t("supplierFactoryMove") : t("supplierFactoryLink")}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
