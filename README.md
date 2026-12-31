# 快捷引用 · Quick Quote

PI-Desktop 插件（id：`io.github.lumihy.quick-quote`）。

给 PI-Desktop 加的一步引用：**在对话里选中一段文字，点一下浮出的「引用」按钮，输入框里就多出一个引用 chip**，光标紧跟在 chip 后面，直接写你的回复就行。

对比「引用回复」那类老插件：不用在弹窗里填内容，也不用再点一次「插入到输入框」——从选中到进输入框只要一次点击。

---

## 安装

装完都要**授权 `renderer.extension`**，否则选区旁的按钮不会出现。

### 方式一：从插件中心安装（推荐）

1. 在 PI-Desktop 里：**Extensions → Marketplace**，搜索「快捷引用」或「Quick Quote」。
   （也可以直接打开插件页：<https://plugins.aiuo.net/plugins/io.github.lumihy.quick-quote>）
2. 点 **Install**。
3. 回到 **Extensions → Installed**，确认「快捷引用」已启用；首次启用时允许 **`renderer.extension`** 权限。
4. 重启 PI-Desktop（或在 Extensions 里点一下 **Reload plugin**）后生效。

### 方式二：安装 `.piplug` 安装包

1. 打开 [Releases](https://github.com/LumiHy/pi-quick-quote/releases/latest)，下载 `io.github.lumihy.quick-quote-0.1.2.piplug`
   （直达链接：[io.github.lumihy.quick-quote-0.1.2.piplug](https://github.com/LumiHy/pi-quick-quote/releases/download/v0.1.2/io.github.lumihy.quick-quote-0.1.2.piplug)）。
2. PI-Desktop → **Extensions → Installed → Install package**，选中这个 `.piplug` 文件。
3. 启用插件，允许 `renderer.extension`。
4. 重启 PI-Desktop（或 **Reload plugin**）。

### 方式三：加载本地源码目录（开发用）

1. 把本仓库克隆/下载到本地任意目录。
2. PI-Desktop → **Extensions → Installed → Load local plugin**，选择**含 `manifest.json` 的那一层目录**。
3. 启用插件，允许 `renderer.extension`。
4. 改代码后在 Extensions 里点 **Reload plugin**（或停用再启用）即可重载。

### 卸载

在 **Extensions → Installed** 里停用或删除「快捷引用」即可：按钮、注入的样式和事件监听会一起移除，不留下任何东西。

### 装好后的自检

1. **Extensions → Installed** 里「快捷引用」状态是已启用，权限列表里能看到 `renderer.extension`（没有未授权提示）。
2. 随便哪个对话，用鼠标选中助手回复里的一句话 → 选区上方出现 `引用` 小按钮。
3. 点它 → 输入框出现一个 `❝ 原文…` 的引用条，光标就在它后面，可以直接打字；不发消息也可以删掉 chip。

三条都过就是装好了。任意一条不过，看下面「排错」；还不行就带上你的 PI-Desktop 版本号来问。

> 早期版本（0.1.0 / 0.1.1）的 id 是 `pi.quick-quote`（`pi.` 是插件中心保留前缀），现已改名为 `io.github.lumihy.quick-quote`。若你装过旧版，先在 Extensions 里把它删掉再装 0.1.2，避免两份同时启用。

---

## 用法

1. 在任意一条消息里选中文字（同一条消息内，别跨消息）。
2. 选区上方浮出一个 `引用` 小按钮（顶边放不下时翻到选区下方）。
3. 点它：输入框里追加一个引用 chip，chip 上直接显示被引用的原文（单行预览，`❝ 原文…`，最多 48 字）。
4. 光标就落在 chip 后面（不插换行），接着写回复，按发送。

发送时 chip 展开成 Markdown 引用块，你的回复在它下面，中间隔一个空行：

```text
> 选中的第一行
> 选中的第二行
>
> —— 引用自上文助手的回复

你的回复
```

引用块末尾的出处行只在能认出消息角色时才写（助手 / 用户）；认不出就只留原文引用，绝不瞎猜。模型因此知道这段话引自谁，而不是只看到一段悬空的引用。

> 注意：chip 上那 48 字只是**显示**上限；发出去的 `send` 是完整选中原文（最多 2000 字）。

## 边界与行为

- chip 追加在草稿**末尾**，不改你已经写的字；已有 chip（含其他插件的 mark）按 id 原样保留。
- chip 标签就是原文预览（折成一行、超长截断），所以输入框里能直接看出引用了哪段；删除 chip 即可取消引用。
- 一次引用最多 2000 字（超出以 `…` 结尾），草稿最多 8 个 chip（宿主上限），超了会提示。
- 选区落在输入框、弹层等界面部件里时不显示按钮。
- 不发送、不改会话、不联网、不读写文件；禁用/卸载插件时按钮、样式与监听全部移除。

## 权限

| 权限 | 用途 |
| --- | --- |
| `renderer.extension` | 在聊天窗口里画按钮、读你的文字选中、把引用 chip 写进输入框草稿 |

插件只做上面这一件事：不调用智能体、不发请求、不落盘、不会自动发送。

## 文件

| 路径 | 作用 |
| --- | --- |
| `manifest.json` | 插件身份、渲染端入口、`composer.readDraft` / `composer.replaceDraft` 两个白名单动作 |
| `main.js` | 宿主端空入口（全部逻辑在渲染端） |
| `renderer/index.mjs` | 选区观察、浮动按钮、写入 chip、光标复位 |
| `renderer/quote.mjs` | 纯逻辑：引用块与出处行生成、草稿规划、chip 标签（可在 node 里测） |
| `test/` | 纯逻辑单元测试 |

## 用到的宿主契约

- `.message-row[data-message-id]`：一条消息
- `.composer-input[contenteditable="true"]`：输入框编辑器
- `composer.readDraft` → `{ generation, text, marks }`，`text` 里每个 chip 是一个 U+FFFC
- `composer.replaceDraft` → `{ expectedGeneration, text, marks }`；已有 mark 写 `{ id }`，新 mark 写 `{ label, send }`
- 宿主在输入框有焦点时会拒绝写草稿：插件会先让输入框失焦，重读草稿后重试一次

## 排错

| 现象 | 处理 |
| --- | --- |
| 选中文字后没有出现「引用」按钮 | Extensions 里确认已启用并已授权 `renderer.extension`；重启 PI-Desktop |
| 点了没反应 / 提示读不到草稿 | 先让输入框失焦（点一下空白处）再点一次「引用」 |
| 输入框里 chip 长得不像预览条 | 宿主对 chip 的样式优先级更高；内容不受影响，仍会按引用块发送 |
| 发出了引用块但没有出处行 | 当前 PI-Desktop 版本的消息行上没有角色属性；到仓库提 issue 并附上该消息行的 outerHTML 即可接上 |

## 开发与验证

在仓库根目录运行：

```bash
node --check main.js
node --check renderer/quote.mjs
node --check renderer/index.mjs
node --test test/quote.test.mjs test/anchor.test.mjs
```

打包 `.piplug`：在 PI-Desktop 里对插件目录运行插件校验与打包（生成到 `dist/`）。

## License

MIT
