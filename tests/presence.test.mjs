import assert from "node:assert/strict";
import test from "node:test";
import { normalizeOnlineUser, normalizeOnlineUsers, othersOnline } from "../src/utils/presence.ts";

test("người khác online: bỏ mình, xếp theo tên", () => {
  const users = [
    { id: 1, name: "Bình", email: null, isMe: false },
    { id: 2, name: "An", email: null, isMe: false },
    { id: 3, name: "Cường", email: null, isMe: true },
  ];
  assert.deepEqual(othersOnline(users).map((item) => item.id), [2, 1]);
});

test("chuẩn hoá dòng BE: bỏ dòng sai id, thiếu tên thì dùng #id, bỏ trường thừa", () => {
  assert.equal(normalizeOnlineUser({ id: "x" }), null);
  assert.equal(normalizeOnlineUser(null), null);
  const row = normalizeOnlineUser({ id: 7, name: " ", email: "", isMe: true, role: "admin" });
  assert.deepEqual(row, { id: 7, name: "#7", email: null, isMe: true });
});

test("danh sách từ /me: thiếu trường (BE bản cũ) hoặc sai dạng thì rỗng", () => {
  assert.deepEqual(normalizeOnlineUsers(undefined), []);
  assert.deepEqual(normalizeOnlineUsers({ id: 1 }), []);
  assert.deepEqual(normalizeOnlineUsers([{ id: 1, name: "An" }, { id: 0 }]).map((item) => item.id), [1]);
});
