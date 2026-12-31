/**
 * 纯逻辑单元测试：node --test test/quote.test.mjs test/anchor.test.mjs
 *
 * 只测 quote.mjs 里不碰 DOM 的部分：选中文本 → 引用块、草稿规划、chip 标签。
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  DRAFT_MARK,
  LABEL_PREFIX,
  MAX_LABEL_CHARS,
  MAX_MARKS,
  clampExcerpt,
  draftSlots,
  isQuotable,
  planAppendQuote,
  quoteAttribution,
  quoteLabel,
  quoteLines,
  quoteSend,
  unwrapResult,
} from "../renderer/quote.mjs";

const OWN = { kind: "plugin", id: "m1", pluginId: "io.github.lumihy.quick-quote", label: `${LABEL_PREFIX}a`, send: "> a\n\n" };

test("clampExcerpt 去掉首尾空白并保留原文", () => {
  assert.equal(clampExcerpt("  你好\n世界  "), "你好\n世界");
  assert.equal(clampExcerpt("   "), "");
  assert.equal(clampExcerpt("abcdef", 3), "abc…");
});

test("isQuotable 只拒绝空白", () => {
  assert.equal(isQuotable("  \n\t "), false);
  assert.equal(isQuotable("x"), true);
});

test("quoteLines 逐行加 >，空行写成 >，去掉尾部空行", () => {
  assert.equal(quoteLines("第一行\n\n第二行\n"), "> 第一行\n>\n> 第二行");
  assert.equal(quoteLines("a"), "> a");
});

test("quoteSend 以空行结尾，空内容返回空串", () => {
  assert.equal(quoteSend("a\nb"), "> a\n> b\n\n");
  assert.equal(quoteSend("   "), "");
});

test("quoteAttribution 认出角色才写出处，认不出返回空串", () => {
  assert.equal(quoteAttribution({ role: "assistant" }), "—— 引用自上文助手的回复");
  assert.equal(quoteAttribution({ role: "user" }), "—— 引用自上文用户的消息");
  assert.equal(quoteAttribution({ role: "" }), "");
  assert.equal(quoteAttribution(null), "");
});

test("quoteSend 带出处时把出处放进引用块末尾", () => {
  assert.equal(quoteSend("a", { role: "assistant" }), "> a\n>\n> —— 引用自上文助手的回复\n\n");
  assert.equal(quoteSend("a", { role: "" }), "> a\n\n");
});

test("planAppendQuote 把出处带进 send", () => {
  const snapshot = { generation: 1, text: "", marks: [] };
  const plan = planAppendQuote(snapshot, "原文", "io.github.lumihy.quick-quote", { role: "user" });
  assert.equal(plan.marks[0].send, "> 原文\n>\n> —— 引用自上文用户的消息\n\n");
  assert.equal(plan.label, "❝ 原文");
});

test("quoteLabel 折成一行、带 ❝ 前缀、过长截断", () => {
  assert.equal(quoteLabel("  第一行\n第二行  "), "❝ 第一行 第二行");
  assert.equal(quoteLabel("   "), "");
  assert.equal(quoteLabel("abcdef", 3), "❝ abc…");
  assert.equal(quoteLabel("字".repeat(MAX_LABEL_CHARS)).length, LABEL_PREFIX.length + MAX_LABEL_CHARS);
});

test("draftSlots 找出每个占位符", () => {
  const text = `前${DRAFT_MARK}中${DRAFT_MARK}后`;
  assert.deepEqual(draftSlots(text), [
    { start: 1, end: 2 },
    { start: 3, end: 4 },
  ]);
  assert.deepEqual(draftSlots("没有占位符"), []);
});

test("planAppendQuote 在空草稿末尾只加 chip，不加换行", () => {
  const snapshot = { generation: 1, text: "", marks: [] };
  const plan = planAppendQuote(snapshot, "你好\n世界", "io.github.lumihy.quick-quote");
  assert.equal(plan.label, "❝ 你好 世界");
  assert.equal(plan.text, DRAFT_MARK);
  assert.deepEqual(plan.marks, [{ label: "❝ 你好 世界", send: "> 你好\n> 世界\n\n" }]);
});

test("planAppendQuote 保留用户已写的文字与已有 mark 的 id", () => {
  const snapshot = { generation: 7, text: `先看这个${DRAFT_MARK}`, marks: [OWN] };
  const plan = planAppendQuote(snapshot, "第二段", "io.github.lumihy.quick-quote");
  assert.equal(plan.text, `先看这个${DRAFT_MARK}${DRAFT_MARK}`);
  assert.deepEqual(plan.marks, [{ id: "m1" }, { label: "❝ 第二段", send: "> 第二段\n\n" }]);
});

test("外来 mark 同样按 id 原样带过", () => {
  const foreign = { kind: "plugin", id: "f9", pluginId: "other.plugin", label: "文件", send: "at a.ts" };
  const snapshot = { generation: 3, text: `${DRAFT_MARK}`, marks: [foreign] };
  const plan = planAppendQuote(snapshot, "x", "io.github.lumihy.quick-quote");
  assert.deepEqual(plan.marks[0], { id: "f9" });
  assert.equal(plan.label, "❝ x");
});

test("planAppendQuote 拒绝：空选中 / 满额 / 快照不一致 / mark 缺 id", () => {
  const empty = { generation: 1, text: "", marks: [] };
  assert.equal(planAppendQuote(empty, "   ", "p"), null);
  assert.equal(planAppendQuote(null, "x", "p"), null);
  assert.equal(planAppendQuote({ generation: 1, text: "x", marks: "bad" }, "y", "p"), null);

  const full = { generation: 1, text: DRAFT_MARK.repeat(MAX_MARKS), marks: Array.from({ length: MAX_MARKS }, (_, i) => ({ id: `m${i}` })) };
  assert.equal(planAppendQuote(full, "x", "p"), null);

  const mismatched = { generation: 1, text: "没有占位符", marks: [OWN] };
  assert.equal(planAppendQuote(mismatched, "x", "p"), null);

  const noId = { generation: 1, text: DRAFT_MARK, marks: [{ label: `${LABEL_PREFIX}a`, send: "> a\n\n" }] };
  assert.equal(planAppendQuote(noId, "x", "p"), null);
});

test("planAppendQuote 对超长选中做截断（标签与发送内容都截）", () => {
  const snapshot = { generation: 1, text: "", marks: [] };
  const plan = planAppendQuote(snapshot, "字".repeat(2500), "p");
  assert.ok(plan.marks[0].send.startsWith("> 字"));
  assert.ok(plan.marks[0].send.endsWith("…\n\n"));
  assert.ok(plan.label.endsWith("…"));
  assert.ok(Array.from(plan.label).length <= LABEL_PREFIX.length + MAX_LABEL_CHARS + 1);
});

test("unwrapResult 拆掉 { data } 包装，裸值原样返回", () => {
  assert.deepEqual(unwrapResult({ data: { generation: 2 } }), { generation: 2 });
  assert.deepEqual(unwrapResult({ generation: 2 }), { generation: 2 });
  assert.equal(unwrapResult(null), null);
});
