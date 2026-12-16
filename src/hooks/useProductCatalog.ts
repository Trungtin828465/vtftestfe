"use client";

import { useEffect, useMemo, useState } from "react";
import { databaseEndpoints, invalidateCatalog, listCatalogRows } from "@/services/postgresShipmentApi";
import type { ProductRecord } from "@/types/product";

// Phiên bản danh mục dùng chung: một ô mã tải lại (vd vừa thêm quy cách mới) thì mọi ô khác trên trang cũng đọc lại.
let catalogVersion = 0;
const listeners = new Set<(version: number) => void>();

/** Bỏ cache danh mục sản phẩm (sau khi chọn mã / sửa danh mục: BE có thể đã thêm quy cách mới / ghi nhớ) và báo mọi ô đang mở đọc lại. */
export function invalidateProductCatalog() {
  invalidateCatalog(databaseEndpoints.products);
  catalogVersion += 1;
  listeners.forEach((listener) => listener(catalogVersion));
}

/**
 * Danh mục sản phẩm (kèm quy cách + ghi nhớ) cho ô mã của dòng hàng (cache 5 phút ở listCatalogRows, dùng chung mọi dòng trên trang).
 * reload() tải lại sau khi chọn mã — mọi ô dùng hook này trên trang cùng đọc lại. Lỗi tải: danh sách rỗng + error (ô vẫn hiện mã, chỉ thiếu tên).
 */
export function useProductCatalog() {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(catalogVersion);
  useEffect(() => {
    listeners.add(setVersion);
    return () => { listeners.delete(setVersion); };
  }, []);
  useEffect(() => {
    let active = true;
    listCatalogRows<ProductRecord>(databaseEndpoints.products)
      .then((rows) => { if (active) { setProducts(rows); setError(""); } })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : String(loadError)); });
    return () => { active = false; };
  }, [version]);
  const byCode = useMemo(() => new Map(products.map((product) => [product.vtf_itemcode, product])), [products]);
  const reload = () => invalidateProductCatalog();
  return { products, byCode, error, reload };
}
