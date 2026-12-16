import assert from "node:assert/strict";
import test from "node:test";
import { distinctSuggestions } from "../src/utils/transportSuggestions.ts";

// Gợi ý nơi lấy cont / nơi trả rỗng từ dữ liệu đã nhập.

test("distinctSuggestions: bỏ trống, gộp khác hoa thường / khoảng trắng (giữ cách viết nhiều nhất), dùng nhiều đứng trước", () => {
  const rows = [
    { noi_di: "Cát Lái" }, { noi_di: " cát  lái " }, { noi_di: "Cát Lái" }, { noi_di: "ICD Phước Long" }, { noi_di: "" }, { noi_di: null }, { noi_di: "Bãi A" },
  ];
  assert.deepEqual(distinctSuggestions(rows, "noi_di"), ["Cát Lái", "Bãi A", "ICD Phước Long"]);
  assert.deepEqual(distinctSuggestions(rows, "noi_di", 1), ["Cát Lái"]);
});
