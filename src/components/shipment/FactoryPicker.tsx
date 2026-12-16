"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/context/LanguageContext";
import type { FactoryRecord, SupplierRecord } from "@/types/postgresShipment";
import SupplierPicker from "./SupplierPicker";
import {
  countryForFactoryOwner, describeFactoryChoice, factoryKey, factoryLabel, factoryNameMatches, isFactoryChoiceEmpty, isTraderSupplier, rankFactoriesForSupplier,
  singleSupplierFactory, type FactoryChoice,
} from "@/utils/factoryCatalog";

// Ô chọn nhà máy cho một dòng item code (bảng hàng ở tab Chi tiết đơn, màn tạo đơn). Nhà máy (bảng nha_may) mỗi dòng một cơ sở:
// tên + một mã + quốc gia, thuộc tối đa một nhà cung cấp (trống = nhà máy độc lập, vd chỉ mua qua trader).
// - Nhà cung cấp thật: chỉ hiện nhà máy của họ; có đúng một nhà máy thì tự điền (autoFill). Gõ chữ thì hiện thêm nhà máy khác đã
//   có để chọn lại thay vì tạo trùng.
// - Trader: hiện mọi nhà máy (kể cả nhà máy độc lập).
// - Gõ tên: "+ Nhà máy mới" → nhập mã, quốc gia (mặc định nước nhà cung cấp thật, sửa được), chọn nhà cung cấp của nhà máy (mặc
//   định nhà cung cấp của đơn; trader thì để độc lập). BE tạo khi lưu dòng; trùng (tên, mã) thì dùng lại nhà máy đã có.
// Danh sách thả xuống gắn vào body (bảng hàng có vùng cuộn ngang sẽ cắt mất danh sách nằm trong ô).

interface Props {
  id: string;
  factories: FactoryRecord[];
  /** Danh mục nhà cung cấp: tên nhà cung cấp sở hữu nhà máy + ô chọn nhà cung cấp cho nhà máy mới. */
  suppliers: SupplierRecord[];
  /** Nhà cung cấp của đơn. */
  supplier: Pick<SupplierRecord, "id_ncc" | "ten_ncc" | "quoc_gia" | "loai_ncc"> | null;
  value: FactoryChoice;
  disabled?: boolean;
  /** Nhà cung cấp thật có đúng một nhà máy và dòng chưa có nhà máy: tự chọn nhà máy đó. */
  autoFill?: boolean;
  inputClassName?: string;
  onChange: (next: FactoryChoice) => void;
}

const MAX_RESULTS = 80;
const DEFAULT_INPUT_CLASS = "min-h-10 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 pr-9 text-sm text-gray-800 outline-none focus:border-brand-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

type Option = { kind: "factory"; factory: FactoryRecord; group: "own" | "others" } | { kind: "create"; name: string; sameName: boolean };

export default function FactoryPicker({ id, factories, suppliers, supplier, value, disabled = false, autoFill = false, inputClassName = DEFAULT_INPUT_CLASS, onChange }: Props) {
  const { t } = useLanguage();
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = value.id_nha_may ? factories.find((factory) => factory.id_nha_may === value.id_nha_may) || null : null;
  const created = value.nha_may_moi;
  const shownName = selected?.ten_nha_may || created?.ten_nha_may.trim().toUpperCase() || "";
  const [text, setText] = useState(shownName);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);
  const supplierName = (supplierId: string | null | undefined) => suppliers.find((item) => item.id_ncc === supplierId)?.ten_ncc || supplierId || "";

  useEffect(() => { setText(shownName); }, [shownName]);

  // Tự điền khi nhà cung cấp thật có một nhà máy. Người dùng bấm "Bỏ chọn" thì không tự điền lại cho tới khi đổi nhà cung cấp.
  const clearedForSupplier = useRef<string | null>(null);
  const supplierId = supplier?.id_ncc || "";
  const single = useMemo(() => singleSupplierFactory(factories, supplier), [factories, supplier]);
  useEffect(() => {
    if (!autoFill || disabled || !single || !isFactoryChoiceEmpty(value) || clearedForSupplier.current === supplierId) return;
    onChange({ id_nha_may: single.id_nha_may, nha_may_moi: null });
  }, [autoFill, disabled, onChange, single, supplierId, value]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = inputRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(rect.width, 300), window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const openUp = below < 220 && above > below;
      const maxHeight = Math.max(160, Math.min(320, openUp ? above : below));
      // Mở lên: neo theo đáy danh sách (bottom) để danh sách ngắn vẫn sát ô nhập.
      setPosition(openUp ? { bottom: window.innerHeight - rect.top + 4, left, width, maxHeight } : { top: rect.bottom + 4, left, width, maxHeight });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  const query = text === shownName ? "" : text;
  const ranked = useMemo(() => rankFactoriesForSupplier(factories, supplier, query), [factories, query, supplier]);
  const options = useMemo<Option[]>(() => {
    const list: Option[] = [
      ...ranked.own.map((factory) => ({ kind: "factory" as const, factory, group: "own" as const })),
      ...ranked.others.map((factory) => ({ kind: "factory" as const, factory, group: "others" as const })),
    ].slice(0, MAX_RESULTS);
    const typed = query.trim();
    if (typed) list.push({ kind: "create", name: typed, sameName: factories.some((factory) => factoryNameMatches(factory, typed)) });
    return list;
  }, [factories, query, ranked]);
  const hiddenCount = ranked.own.length + ranked.others.length - options.filter((option) => option.kind === "factory").length;

  const chooseFactory = (factory: FactoryRecord) => {
    onChange({ id_nha_may: factory.id_nha_may, nha_may_moi: null });
    setText(factory.ten_nha_may);
    setOpen(false);
  };

  const pick = (option: Option) => {
    if (option.kind === "factory") return chooseFactory(option.factory);
    const isTrader = isTraderSupplier(supplier);
    onChange({
      id_nha_may: null,
      nha_may_moi: {
        ten_nha_may: option.name.toUpperCase(),
        ma_nha_may: "",
        // Nước nhà cung cấp thật làm mặc định (nhà máy có thể ở nước khác — sửa được); trader thì để trống.
        quoc_gia: supplier && !isTrader ? String(supplier.quoc_gia || "").toUpperCase() : "",
        id_ncc: supplier && !isTrader ? supplier.id_ncc : "",
      },
    });
    setText(option.name.toUpperCase());
    setOpen(false);
  };

  const clear = () => {
    clearedForSupplier.current = supplierId;
    onChange({ id_nha_may: null, nha_may_moi: null });
    setText("");
  };

  const handleBlur = () => {
    setOpen(false);
    // Chỉ tự chọn khi đang gõ dở và tên khớp đúng một nhà máy; đã chọn "nhà máy mới" thì giữ nguyên.
    const exact = text.trim() && text !== shownName ? factories.filter((factory) => factoryNameMatches(factory, text)) : [];
    if (exact.length === 1 && exact[0].id_nha_may !== value.id_nha_may) chooseFactory(exact[0]);
    else setText(shownName);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      setText(shownName);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const next = Math.max(0, Math.min(options.length - 1, highlight + (event.key === "ArrowDown" ? 1 : -1)));
      setHighlight(next);
      listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (event.key === "Enter" && open && options[highlight]) {
      event.preventDefault();
      pick(options[highlight]);
    }
  };

  const updateCreated = (patch: Partial<NonNullable<FactoryChoice["nha_may_moi"]>>) => {
    if (created) onChange({ id_nha_may: null, nha_may_moi: { ...created, ...patch } });
  };

  // Chế độ xem (không sửa).
  if (disabled) {
    const info = describeFactoryChoice(value, factories);
    return (
      <div className="flex min-h-10 min-w-0 items-center rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm opacity-90 dark:border-gray-700 dark:bg-gray-900">
        {info.label ? <span className="min-w-0 break-words text-gray-800 dark:text-white/90">{info.label}</span> : <span className="text-gray-400">{t("factoryNotChosen")}</span>}
      </div>
    );
  }

  // Nhà máy mới trùng (tên, mã) với nhà máy đã có: BE sẽ dùng lại nhà máy đó — báo trước.
  const reuse = created ? factories.find((factory) => factoryKey(factory.ten_nha_may, factory.ma_nha_may) === factoryKey(created.ten_nha_may, created.ma_nha_may)) : null;
  const ownLabel = supplier ? t(isTraderSupplier(supplier) ? "factoryGroupTrader" : "factoryGroupSupplier", { supplier: supplier.ten_ncc }) : "";
  const readOnlyClass = `${inputClassName} cursor-default bg-gray-50 text-gray-600 dark:bg-white/[0.03] dark:text-gray-300`;

  // Một hàng: Nhà máy | Mã | Quốc gia [| Nhà cung cấp của nhà máy — chỉ khi nhà máy mới] [| ×]; thiếu chỗ thì tự xuống dòng.
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex min-w-0 flex-wrap items-start gap-1.5">
        <div className="relative min-w-0 flex-[1.6_1_8rem]">
          <input
            ref={inputRef}
            id={id}
            value={text}
            autoComplete="off"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-label={t("factoryName")}
            placeholder={t(supplier && !isTraderSupplier(supplier) && ranked.own.length === 0 && !query ? "factoryPlaceholderNone" : "factorySearchPlaceholder")}
            onFocus={(event) => { event.target.select(); setOpen(true); setHighlight(0); }}
            onBlur={handleBlur}
            onChange={(event) => { setText(event.target.value); setOpen(true); setHighlight(0); }}
            onKeyDown={onKeyDown}
            className={inputClassName}
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400" aria-hidden="true">▾</span>
        </div>
        {created ? (
          <>
            <input value={created.ma_nha_may} onChange={(event) => updateCreated({ ma_nha_may: event.target.value.toUpperCase() })} placeholder={t("factoryCode")} aria-label={t("factoryCode")} className={`${inputClassName} min-w-0 flex-[1_1_5rem]`} />
            <input value={created.quoc_gia} onChange={(event) => updateCreated({ quoc_gia: event.target.value.toUpperCase() })} placeholder={t("factoryCountryLabel")} aria-label={t("factoryCountryLabel")} className={`${inputClassName} min-w-0 flex-[1_1_5rem]`} />
            <div className="min-w-0 flex-[1.4_1_10rem]">
                <SupplierPicker
                  id={`${id}-owner`}
                  suppliers={suppliers}
                  selectedId={created.id_ncc}
                  placeholder={t("factoryOwnerNone")}
                  floating
                  inputClassName={inputClassName}
                  // Chọn nhà cung cấp của nhà máy → quốc gia đổi theo nước NCC đó (ô trống / vẫn là nước NCC trước); đã sửa tay thì giữ.
                  onSelect={(owner) => updateCreated({
                    id_ncc: owner.id_ncc,
                    quoc_gia: countryForFactoryOwner(created.quoc_gia, suppliers.find((item) => item.id_ncc === created.id_ncc)?.quoc_gia, owner.quoc_gia),
                  })}
                  onClear={() => updateCreated({ id_ncc: "" })}
                />
            </div>
          </>
        ) : (
          <>
            <input readOnly tabIndex={-1} value={selected?.ma_nha_may || ""} placeholder={t("factoryCode")} aria-label={t("factoryCode")} className={`${readOnlyClass} min-w-0 flex-[1_1_5rem]`} />
            <input readOnly tabIndex={-1} value={selected?.quoc_gia || ""} placeholder={t("factoryCountryLabel")} aria-label={t("factoryCountryLabel")} title={selected ? (selected.id_ncc ? supplierName(selected.id_ncc) : t("factoryIndependent")) : undefined} className={`${readOnlyClass} min-w-0 flex-[1_1_5rem]`} />
          </>
        )}
        {(selected || created) && (
          <button type="button" onClick={clear} title={t("factoryClear")} aria-label={t("factoryClear")} className="flex min-h-7 w-7 shrink-0 self-stretch items-center justify-center rounded-md text-gray-400 hover:bg-error-50 hover:text-error-600 dark:hover:bg-error-500/10">×</button>
        )}
      </div>
      {created && <p className="text-[11px] text-warning-700 dark:text-warning-400">{reuse ? t("factoryWillReuse", { label: factoryLabel(reuse) }) : t("factoryNewBadge")}</p>}
      {open && position && typeof document !== "undefined" && createPortal(
        <ul id={`${id}-list`} ref={listRef} role="listbox"
          style={{ top: position.top, bottom: position.bottom, left: position.left, width: position.width, maxHeight: position.maxHeight }}
          className="fixed z-[100002] overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg custom-scrollbar dark:border-gray-700 dark:bg-gray-900">
          {options.length === 0 && (
            <li className="px-3 py-2 text-sm text-gray-500">{supplier && !isTraderSupplier(supplier) ? t("factorySupplierEmpty") : t("factoryNoResult")}</li>
          )}
          {options.map((option, index) => {
            const previous = options[index - 1];
            const groupStart = option.kind === "factory" && (index === 0 || previous?.kind !== "factory" || previous.group !== option.group);
            const header = groupStart && option.kind === "factory" ? (option.group === "own" ? ownLabel : t("factoryGroupOthers")) : "";
            return (
              <React.Fragment key={option.kind === "factory" ? option.factory.id_nha_may : `create-${option.name}`}>
                {header && <li role="presentation" className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wide text-gray-400">{header}</li>}
                {option.kind === "factory" ? (
                  <li role="option" data-index={index} aria-selected={option.factory.id_nha_may === value.id_nha_may}
                    onMouseDown={(event) => { event.preventDefault(); pick(option); }}
                    onMouseEnter={() => setHighlight(index)}
                    className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-sm ${index === highlight ? "bg-gray-100 dark:bg-gray-800" : ""} ${option.factory.id_nha_may === value.id_nha_may ? "font-semibold text-brand-700 dark:text-brand-300" : "text-gray-800 dark:text-white/90"}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate" title={option.factory.ten_nha_may}>{option.factory.ten_nha_may}</span>
                      <span className="block truncate text-[11px] font-normal text-gray-400">{option.factory.ma_nha_may || t("factoryCodesNone")}</span>
                    </span>
                    <span className="flex max-w-[45%] shrink-0 flex-col items-end text-right text-[11px] font-normal">
                      {option.factory.quoc_gia && <span className="truncate text-gray-500">{option.factory.quoc_gia}</span>}
                      <span className="truncate text-gray-400">{option.factory.id_ncc ? supplierName(option.factory.id_ncc) : t("factoryIndependent")}</span>
                    </span>
                  </li>
                ) : (
                  <li role="option" data-index={index} aria-selected={false}
                    onMouseDown={(event) => { event.preventDefault(); pick(option); }}
                    onMouseEnter={() => setHighlight(index)}
                    className={`mt-1 flex min-h-9 cursor-pointer items-center rounded-md border-t border-gray-100 px-3 py-2 text-sm font-semibold text-brand-600 dark:border-gray-800 dark:text-brand-300 ${index === highlight ? "bg-brand-50 dark:bg-brand-500/10" : ""}`}>
                    <span className="min-w-0 truncate">{t(option.sameName ? "factoryCreateSameName" : "factoryCreateOption", { name: option.name.toUpperCase() })}</span>
                  </li>
                )}
              </React.Fragment>
            );
          })}
          {hiddenCount > 0 && <li className="px-3 py-2 text-xs text-gray-500">{t("factoryMoreResults", { count: hiddenCount })}</li>}
        </ul>,
        document.body,
      )}
    </div>
  );
}
