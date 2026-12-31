/**
 * quick-quote 的纯逻辑：不碰 DOM、不碰宿主，方便 node 直接测。
 *
 * 一个引用 chip 在草稿快照里是：
 *   - text 里一个 U+FFFC 占位符（一个 mark 一个）
 *   - marks 数组里一项 { kind: "plugin", id, pluginId, label, send }
 * 其中 label 是 chip 上显示的字（引用原文的单行预览），send 是发送时
 * 替换进正文的内容（一段 Markdown 引用块）。写回草稿时，已有 mark 用
 * `{ id }` 原样带过，新 mark 用 `{ label, send }` 声明，由宿主补上 id 与归属。
 */

/** 草稿 text 里代表一个 chip 的占位符。 */
export const DRAFT_MARK = "\uFFFC";

/** 宿主一个草稿最多容纳的 plugin mark 数。 */
export const MAX_MARKS = 8;

/** 一次引用最多带多少个字符（发送内容的上限）。 */
export const MAX_EXCERPT_CHARS = 2000;

/** chip 标签里原文预览的最大字符数（单行）。 */
export const MAX_LABEL_CHARS = 48;

/** chip 标签前的引用符号；也是样式用来认出自己 chip 的前缀。 */
export const LABEL_PREFIX = "❝ ";

/** 去掉首尾空白并按码点截断，超出时补省略号。 */
export function clampExcerpt(text, max = MAX_EXCERPT_CHARS) {
  const value = String(text ?? "").trim();
  const chars = Array.from(value);
  if (chars.length <= max) return value;
  return `${chars.slice(0, max).join("")}…`;
}

/**
 * chip 上显示的标签：把选中内容折成一行（换行与连续空白变一个空格），
 * 过长就截断。这样用户一眼就能看出这个 chip 引用了哪段话。
 */
export function quoteLabel(excerpt, max = MAX_LABEL_CHARS) {
  const oneLine = String(excerpt ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!oneLine) return "";
  const chars = Array.from(oneLine);
  const preview = chars.length <= max ? oneLine : `${chars.slice(0, max).join("")}…`;
  return `${LABEL_PREFIX}${preview}`;
}

/** 把选中的文字转成 Markdown 引用块：每行加 `> `，空行写成 `>`。 */
export function quoteLines(excerpt) {
  const lines = String(excerpt ?? "").replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && lines.at(-1).trim() === "") lines.pop();
  return lines.map((line) => (line.trim() === "" ? ">" : `> ${line}`)).join("\n");
}

/**
 * 引用出处那一行：告诉模型这段话引自谁，免得它把“上文”当成别人说的。
 * 认不出角色时返回空串（不写这行，绝不瞎猜）。
 */
export function quoteAttribution(source) {
  if (!source || typeof source !== "object") return "";
  const who =
    source.role === "assistant" ? "上文助手的回复" : source.role === "user" ? "上文用户的消息" : "";
  return who ? `—— 引用自${who}` : "";
}

/**
 * 一个引用 chip 发送时展开成什么。
 * 以空行结尾：引用块之后单独起一段，用户接着写的正文不会因为 Markdown
 * 懒续行被并进引用块里。认出出处时，在引用块末尾补一行 `—— 引用自上文…`。
 */
export function quoteSend(excerpt, source) {
  const quote = clampExcerpt(excerpt);
  if (!quote) return "";
  const attribution = quoteAttribution(source);
  const body = attribution ? `${quoteLines(quote)}\n>\n> ${attribution}` : quoteLines(quote);
  return `${body}\n\n`;
}

/** 草稿 text 里每个占位符的 [start, end)。 */
export function draftSlots(text) {
  const slots = [];
  const source = String(text ?? "");
  for (let at = source.indexOf(DRAFT_MARK); at >= 0; at = source.indexOf(DRAFT_MARK, at + 1)) {
    slots.push({ start: at, end: at + 1 });
  }
  return slots;
}

/** 草稿里已有的 chip 数。 */
export function chipCount(snapshot) {
  return Array.isArray(snapshot?.marks) ? snapshot.marks.length : 0;
}

/**
 * 在草稿末尾追加一个引用 chip。
 *
 * 返回 `{ text, marks, label }`；草稿无法被原样重述（没有快照、占位符与
 * marks 数量对不上、有 mark 缺 id）、草稿已满、选中内容为空时返回 `null`。
 * 不在末尾加任何换行：光标就能紧贴 chip、直接接着写正文。
 */
export function planAppendQuote(snapshot, excerpt, pluginId, source) {
  if (!snapshot || typeof snapshot.text !== "string") return null;
  const stated = snapshot.marks;
  if (stated !== undefined && stated !== null && !Array.isArray(stated)) return null;
  const marks = Array.isArray(stated) ? stated : [];
  const text = snapshot.text;
  if (draftSlots(text).length !== marks.length) return null;
  if (marks.length >= MAX_MARKS) return null;

  const send = quoteSend(excerpt, source);
  if (!send) return null;
  const label = quoteLabel(excerpt);
  if (!label) return null;

  const next = [];
  for (const mark of marks) {
    // 已有 chip 一律按 id 原样带过：宿主从快照里取回它的 label 与 send，
    // 这样别名、外来 mark、被折叠的 mark 都不会被我们改坏。
    if (typeof mark?.id !== "string" || mark.id === "") return null;
    next.push({ id: mark.id });
  }

  next.push({ label, send });

  return { text: `${text}${DRAFT_MARK}`, marks: next, label };
}

/** 宿主结果可能是裸值，也可能包了一层 `{ data }`。 */
export function unwrapResult(result) {
  if (result && typeof result === "object" && !Array.isArray(result) && "data" in result) return result.data;
  return result;
}

/** 选中文字能否引用：非空、不是纯空白。 */
export function isQuotable(text) {
  return clampExcerpt(text) !== "";
}
