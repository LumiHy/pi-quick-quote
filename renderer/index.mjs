/**
 * io.github.lumihy.quick-quote — 渲染端入口。
 *
 * 交互只有一步：在对话里选中一段文字 → 选区上方浮出「引用」按钮 → 点一下，
 * 输入框里就多出一个显示着原文预览的引用 chip（发送时展开成 Markdown 引用块），
 * 光标紧贴 chip 后面，可以直接接着写回复。
 *
 * 只用宿主提供的 pi.ui / pi.dispatch / pi.plugin，以及三个公开的 DOM 契约：
 *   - `.message-row[data-message-id]`   一条消息
 *   - `.composer-input[contenteditable="true"]`   输入框编辑器
 *   - `.composer-chip`   宿主画出来的 chip
 */
import {
  MAX_EXCERPT_CHARS,
  MAX_MARKS,
  chipCount,
  isQuotable,
  planAppendQuote,
  unwrapResult,
} from "./quote.mjs";

const ROW_SELECTOR = ".message-row";
const EDITOR_SELECTOR = ".composer-input[contenteditable='true']";
/** 选区落在这些区域里不算“对话内容”。 */
const CHROME_SELECTOR =
  ".composer, .composer-input, textarea, input, [contenteditable='true'], [role='dialog'], .pi-plugin-slot";

const STYLE_ID = "pi-quick-quote-style";
const STYLES = `
.qq-pick {
  position: fixed;
  display: none;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 0;
  border-radius: 999px;
  font-size: 12px;
  line-height: 18px;
  font-family: inherit;
  color: #fff;
  background: var(--pi-accent, #4096ff);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.24);
  cursor: pointer;
  pointer-events: auto;
  user-select: none;
  z-index: 2147483000;
  transition: transform 0.08s ease, filter 0.08s ease;
}
.qq-pick:hover { filter: brightness(1.08); }
.qq-pick:active { transform: translateY(1px); }
.qq-toast {
  position: fixed;
  left: 50%;
  bottom: 96px;
  transform: translateX(-50%);
  max-width: min(420px, 80vw);
  padding: 8px 14px;
  border-radius: 10px;
  font-size: 12px;
  line-height: 18px;
  color: #fff;
  background: rgba(28, 31, 36, 0.94);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.28);
  z-index: 2147483000;
  pointer-events: none;
}
/* 我们的引用 chip：标签里就是被引用的原文，这里给它 DSH 那种蓝色引用条的外观。
   属性选择器只命中自己写的 chip（标签以 ❝ 开头），不碰别的插件。 */
.composer-input .composer-chip[aria-label^="❝"] {
  display: inline-block;
  max-width: 100%;
  vertical-align: bottom;
  margin: 1px 0;
  padding: 1px 10px 1px 8px;
  border-radius: 6px;
  border-left: 3px solid var(--pi-accent, #4096ff);
  background: color-mix(in srgb, var(--pi-accent, #4096ff) 11%, transparent);
  color: #2f6fb0;
  font-size: 0.94em;
  line-height: 1.5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
`;

const ELEMENT_NODE = 1;

let api = null;
let layer = null;
let button = null;
let toast = null;
let toastTimer = 0;
let frame = 0;
let disposed = false;
let pending = null;
let listeners = [];

/** 去掉所有监听与自建节点。 */
function teardown() {
  for (const [target, type, handler, capture] of listeners) {
    try {
      target.removeEventListener(type, handler, capture);
    } catch (error) {}
  }
  listeners = [];
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = 0;
  }
  if (button) button.remove();
  if (toast) toast.remove();
  button = null;
  toast = null;
  layer = null;
  pending = null;
}

const listen = (target, type, handler, capture = false) => {
  if (!target || typeof target.addEventListener !== "function") return;
  target.addEventListener(type, handler, capture);
  listeners.push([target, type, handler, capture]);
};

/** 元素是否在对话消息内，且不在输入框/弹层等界面部件里。 */
function rowOf(node) {
  if (!node) return null;
  const element = node.nodeType === ELEMENT_NODE ? node : node.parentElement;
  if (!element || typeof element.closest !== "function") return null;
  if (element.closest(CHROME_SELECTOR)) return null;
  return element.closest(ROW_SELECTOR);
}

/**
 * 这条消息是谁说的：读行上的角色线索（属性/类名），认不出就返回 ""。
 * 只读属性，不改 DOM；认不出就不写出处，绝不瞎猜。
 */
export function roleOfRow(row) {
  if (!row || typeof row.getAttribute !== "function") return "";
  const parts = [];
  const push = (value) => {
    if (typeof value === "string" && value) parts.push(value);
  };
  for (const name of ["data-role", "data-message-role", "data-sender", "data-author", "data-message-author"]) {
    push(row.getAttribute(name));
  }
  push(row.className);
  const parent = row.parentElement;
  if (parent) {
    for (const name of ["data-role", "data-message-role"]) push(parent.getAttribute(name));
  }
  const hint = parts.join(" ").toLowerCase();
  if (/(^|[^a-z])(assistant|ai|bot|model|agent)([^a-z]|$)/.test(hint)) return "assistant";
  if (/(^|[^a-z])(user|human|me|mine|self)([^a-z]|$)/.test(hint)) return "user";
  return "";
}

/** 选区描述：同一行消息内的非空选中，附带选区矩形；否则 null。 */
export function describeSelection() {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (range.collapsed) return null;
  const row = rowOf(range.commonAncestorContainer);
  if (!row) return null;
  const text = selection.toString();
  if (!isQuotable(text)) return null;
  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) return null;
  return {
    text,
    ranged: text.length > MAX_EXCERPT_CHARS,
    rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
    rowId: row.getAttribute("data-message-id") || "",
    source: { role: roleOfRow(row) },
  };
}

/** 按钮落在哪：选区上方居中，越界时夹回视口内。 */
export function anchorFor(rect) {
  const width = 72;
  const height = 32;
  const gap = 8;
  const viewWidth = typeof window !== "undefined" ? window.innerWidth : 1024;
  const viewHeight = typeof window !== "undefined" ? window.innerHeight : 768;
  const centre = (rect.left + rect.right) / 2;
  let left = centre - width / 2;
  left = Math.max(8, Math.min(left, viewWidth - width - 8));
  let top = rect.top - height - gap;
  let below = false;
  if (top < 8) {
    top = Math.min(rect.bottom + gap, viewHeight - height - 8);
    below = true;
  }
  return { left: Math.round(left), top: Math.round(top), below };
}

const hideButton = () => {
  if (!button) return;
  button.style.display = "none";
  button.dataset.ready = "";
};

const showButton = (description) => {
  if (!button) return;
  const anchor = anchorFor(description.rect);
  button.style.left = `${anchor.left}px`;
  button.style.top = `${anchor.top}px`;
  button.style.display = "inline-flex";
  button.dataset.ready = "1";
  button.title = description.ranged
    ? `引用选中的文字（最多 ${MAX_EXCERPT_CHARS} 字）`
    : "引用选中的文字";
};

/** 重新量一次选区并摆放按钮。 */
function measure() {
  frame = 0;
  if (disposed) return;
  const description = describeSelection();
  if (!description) {
    pending = null;
    hideButton();
    return;
  }
  pending = description;
  showButton(description);
}

const schedule = () => {
  if (disposed || frame) return;
  frame = requestAnimationFrame(measure);
};

function say(message) {
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "qq-toast";
    toast.setAttribute("role", "status");
    (layer || document.body).appendChild(toast);
  }
  toast.textContent = message;
  toast.style.display = "block";
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => hideToast(), 2600);
}

function hideToast() {
  if (toast) toast.style.display = "none";
  toastTimer = 0;
}

const dispatch = async (action, payload) => unwrapResult(await api.dispatch(action, payload));

const readDraft = () => dispatch("composer.readDraft", {});

const editorElement = () => document.querySelector(EDITOR_SELECTOR) || null;

/** 写回草稿；宿主在输入框有焦点时会拒绝写入，这里让输入框失焦后再试一次。 */
async function replaceDraft(before, plan, excerpt, source) {
  try {
    return await dispatch("composer.replaceDraft", {
      expectedGeneration: before.generation,
      text: plan.text,
      marks: plan.marks,
    });
  } catch (error) {
    const editor = editorElement();
    if (editor && typeof editor.blur === "function") {
      editor.blur();
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    const again = await readDraft();
    const retry = planAppendQuote(again, excerpt, api.plugin.id, source);
    if (!retry) throw error;
    return await dispatch("composer.replaceDraft", {
      expectedGeneration: again.generation,
      text: retry.text,
      marks: retry.marks,
    });
  }
}

/** 把光标放到输入框内容末尾（= 刚写入的 chip 后面），用户可以直接写字。 */
function caretToEnd(attempt = 0) {
  const editor = editorElement();
  if (!editor) {
    if (attempt < 10) requestAnimationFrame(() => caretToEnd(attempt + 1));
    return;
  }
  const doc = editor.ownerDocument || document;
  const selection = doc.getSelection ? doc.getSelection() : null;
  if (!selection || typeof doc.createRange !== "function") return;
  try {
    if (typeof editor.focus === "function") editor.focus();
    const range = doc.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    if (typeof selection.setBaseAndExtent === "function") {
      selection.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
    } else {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  } catch (error) {}
}

/** 点击按钮：把当前选中的一段写成草稿里的一个引用 chip。 */
async function quoteSelection() {
  const description = pending || describeSelection();
  if (!description) return;
  const excerpt = description.text;
  const selection = document.getSelection();
  hideButton();
  if (selection && typeof selection.removeAllRanges === "function") selection.removeAllRanges();
  pending = null;

  try {
    const before = await readDraft();
    if (chipCount(before) >= MAX_MARKS) {
      say(`输入框最多放 ${MAX_MARKS} 个引用，先删掉一个再试`);
      return;
    }
    const plan = planAppendQuote(before, excerpt, api.plugin.id, description.source);
    if (!plan) {
      say("没读到现在这份草稿，再点一次试试");
      return;
    }
    await replaceDraft(before, plan, excerpt, description.source);
    requestAnimationFrame(() => requestAnimationFrame(() => caretToEnd()));
  } catch (error) {
    say("写入输入框失败，再试一次");
  }
}

function buildUi() {
  button = document.createElement("button");
  button.type = "button";
  button.className = "qq-pick";
  button.textContent = "引用";
  button.tabIndex = -1;
  // 内联兜底：即使注入的样式被限制，按钮也能定位在选区旁。
  button.style.position = "fixed";
  button.style.display = "none";
  button.style.pointerEvents = "auto";
  button.style.zIndex = "2147483000";
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void quoteSelection();
  });
  (layer || document.body).appendChild(button);
}

export function onLoad(pi) {
  api = pi;
  disposed = false;
  if (typeof pi?.ui?.injectStyle === "function") pi.ui.injectStyle(STYLES);
  else if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLES;
    document.head.appendChild(style);
  }
  try {
    layer = typeof pi?.ui?.openLayer === "function" ? pi.ui.openLayer()?.element || null : null;
  } catch (error) {
    layer = null;
  }
  buildUi();

  listen(document, "selectionchange", schedule);
  listen(document, "pointerup", schedule, true);
  listen(document, "keyup", schedule, true);
  listen(document, "input", schedule, true);
  listen(document, "scroll", schedule, true);
  listen(window, "resize", schedule);
  listen(document, "pointerdown", (event) => {
    // 点在按钮上不算“点了别处”
    if (button && event.target === button) return;
    hideButton();
  }, true);
}

export function onUnload() {
  disposed = true;
  teardown();
}
