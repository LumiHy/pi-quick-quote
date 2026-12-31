'use strict'
/**
 * io.github.lumihy.quick-quote — 宿主端入口。
 *
 * 这个插件的全部工作都在渲染端（renderer/index.mjs）完成：观察文字选中、
 * 画出「引用」按钮、往输入框草稿里写一个引用 chip。宿主端不需要任何工具、
 * 不需要文件或网络权限，所以这里只有空的生命周期钩子。
 */

async function onLoad() {}

async function onUnload() {}

module.exports = { onLoad, onUnload }
