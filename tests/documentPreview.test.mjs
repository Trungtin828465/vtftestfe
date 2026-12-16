import test from "node:test";
import assert from "node:assert/strict";
import { isImageFileName, previewKeysToMount, quickImageFileId } from "../src/utils/documentPreview.ts";

test("file ảnh có link Drive thì xem nhanh bằng ảnh; PDF / video / file trên máy xem bằng trình xem Drive", () => {
  assert.equal(isImageFileName("UNC_01.JPG"), true);
  assert.equal(isImageFileName("IMG_2001.heic"), true);
  assert.equal(isImageFileName("hoa-don.pdf"), false);
  assert.equal(isImageFileName("video.mp4"), false);
  assert.equal(quickImageFileId("https://drive.google.com/file/d/1AbCdEfGh123/preview", "a.png"), "1AbCdEfGh123");
  assert.equal(quickImageFileId("https://drive.google.com/file/d/1AbCdEfGh123/view?usp=drivesdk", "a.jpeg"), "1AbCdEfGh123");
  assert.equal(quickImageFileId("https://drive.google.com/file/d/1AbCdEfGh123/preview", "a.pdf"), "");
  assert.equal(quickImageFileId("blob:https://xnk.example.com/123", "a.png"), "");
});

test("giữ sẵn file đang xem + file đã mở gần đây; file trước / sau chỉ tải sau khi file đang xem đã xong", () => {
  const keys = ["a", "b", "c", "d", "e", "f"];
  assert.deepEqual(previewKeysToMount(keys, 2, []), ["c"]);
  assert.deepEqual(previewKeysToMount(keys, 2, [], { currentLoaded: true }), ["c", "d", "b"]);
  assert.deepEqual(previewKeysToMount(keys, 3, ["d", "c", "a", "f", "e"], { keep: 4 }), ["d", "c", "a", "f"]);
  assert.deepEqual(previewKeysToMount(keys, 0, ["x", "b"], { currentLoaded: true }), ["a", "b"], "khoá không còn trong danh sách bị bỏ, không trùng");
  assert.deepEqual(previewKeysToMount([], 0, ["a"]), []);
});
