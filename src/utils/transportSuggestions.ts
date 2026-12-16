// Gợi ý nhập liệu cho vận chuyển container (tab Nhập kho của đơn — người dùng chốt 05/12/2026): nơi lấy cont / nơi trả rỗng lấy từ các giá trị đã nhập
// trước đây (bảng van_chuyen_container), dùng nhiều đứng trước. Hàm thuần (test tests/transportSuggestions.test.mjs, không import "@/").

/** Giá trị khác nhau của `key` (bỏ trống, gộp khác hoa / thường + khoảng trắng — giữ cách viết gặp nhiều nhất), xếp theo số lần dùng giảm dần rồi theo chữ. */
export function distinctSuggestions<T extends object>(rows: T[], key: keyof T, limit = 100): string[] {
  const groups = new Map<string, { count: number; spellings: Map<string, number> }>();
  for (const row of rows) {
    const text = String(row[key] ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const id = text.toLocaleLowerCase("vi");
    const group = groups.get(id) || { count: 0, spellings: new Map<string, number>() };
    group.count += 1;
    group.spellings.set(text, (group.spellings.get(text) || 0) + 1);
    groups.set(id, group);
  }
  return [...groups.values()]
    .map((group) => ({ count: group.count, text: [...group.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))[0][0] }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "vi"))
    .slice(0, limit)
    .map((item) => item.text);
}
