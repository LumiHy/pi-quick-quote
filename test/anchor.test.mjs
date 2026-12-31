/**
 * 入口模块能在没有 DOM 的环境里被加载，且按钮定位算得合规。
 */
import test from "node:test";
import assert from "node:assert/strict";

import { anchorFor, roleOfRow } from "../renderer/index.mjs";

test("anchorFor 把按钮放在选区上方居中", () => {
  const anchor = anchorFor({ left: 400, right: 500, top: 300, bottom: 320 });
  assert.equal(anchor.below, false);
  assert.equal(anchor.top, 300 - 32 - 8);
  assert.equal(anchor.left, 450 - 36);
});

test("anchorFor 顶部放不下就翻到选区下方，并夹回视口内", () => {
  const anchor = anchorFor({ left: 2, right: 6, top: 4, bottom: 20 });
  assert.equal(anchor.below, true);
  assert.equal(anchor.top, 28);
  assert.ok(anchor.left >= 8);
});

const fakeRow = (attrs = {}, className = "") => ({
  className,
  parentElement: null,
  getAttribute: (name) => (name in attrs ? attrs[name] : null),
});

test("roleOfRow 从属性/类名认出助手与用户，认不出返回空串", () => {
  assert.equal(roleOfRow(fakeRow({ "data-role": "assistant" })), "assistant");
  assert.equal(roleOfRow(fakeRow({}, "message-row message-row--user")), "user");
  assert.equal(roleOfRow(fakeRow({ "data-sender": "USER" })), "user");
  assert.equal(roleOfRow(fakeRow({}, "message-row")), "");
  assert.equal(roleOfRow(null), "");
});
