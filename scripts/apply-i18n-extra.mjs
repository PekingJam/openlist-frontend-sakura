#!/usr/bin/env node
/**
 * 把本 fork 新增的编辑器文案合入 src/lang 下已下载的语言包。
 *
 * 官方前端仓库的 src/lang 被 .gitignore 掉，构建前用 release 里的 i18n.tar.gz 还原：
 *   curl -fL -o /tmp/i18n.tar.gz \
 *     https://github.com/OpenListTeam/OpenList-Frontend/releases/download/v<ver>/i18n.tar.gz
 *   tar xzf /tmp/i18n.tar.gz -C src/lang
 *   node scripts/apply-i18n-extra.mjs
 *
 * 脚本是幂等的：已有 key 会被覆盖成本文件的文案。
 */
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const langDir = path.join(root, "src", "lang")

const homeEditor = {
  "en": {
    find: "Find / Replace",
    find_placeholder: "Find",
    replace: "Replace",
    replace_placeholder: "Replace with",
    replace_one: "Replace",
    replace_all: "All",
    match_case: "Match case",
    regex: "Regular expression",
    invalid_regex: "Bad regex",
    prev_match: "Previous match",
    next_match: "Next match",
    problems: "Problems",
    no_problems: "No syntax problems",
    format: "Format",
    format_done: "Formatted",
    format_failed: "Format failed",
    format_no_change: "Already formatted",
    format_unsupported: "This language cannot be formatted",
    format_on_save: "Format on save",
    settings: "Editor settings",
  },
  "zh-CN": {
    find: "查找 / 替换",
    find_placeholder: "查找内容",
    replace: "替换",
    replace_placeholder: "替换为",
    replace_one: "替换",
    replace_all: "全部替换",
    match_case: "区分大小写",
    regex: "正则表达式",
    invalid_regex: "正则无效",
    prev_match: "上一个",
    next_match: "下一个",
    problems: "问题",
    no_problems: "没有语法问题",
    format: "格式化",
    format_done: "格式化完成",
    format_failed: "格式化失败",
    format_no_change: "已经是格式化后的内容",
    format_unsupported: "该语言暂不支持格式化",
    format_on_save: "保存时格式化",
    settings: "编辑器设置",
  },
  "zh-TW": {
    find: "尋找 / 取代",
    find_placeholder: "尋找內容",
    replace: "取代",
    replace_placeholder: "取代為",
    replace_one: "取代",
    replace_all: "全部取代",
    match_case: "大小寫相符",
    regex: "正規表示式",
    invalid_regex: "正規表示式無效",
    prev_match: "上一個",
    next_match: "下一個",
    problems: "問題",
    no_problems: "沒有語法問題",
    format: "格式化",
    format_done: "格式化完成",
    format_failed: "格式化失敗",
    format_no_change: "已是格式化後的內容",
    format_unsupported: "此語言暫不支援格式化",
    format_on_save: "儲存時格式化",
    settings: "編輯器設定",
  },
}

const globalExtra = {
  en: { on: "On", off: "Off", encoding: "Encoding" },
  "zh-CN": { on: "开", off: "关", encoding: "编码" },
  "zh-TW": { on: "開", off: "關", encoding: "編碼" },
}

const readJson = (file) =>
  JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""))
const writeJson = (file, data) =>
  // 官方语言包带 BOM，这里保持一致，避免 diff 噪音
  fs.writeFileSync(file, "\uFEFF" + JSON.stringify(data, null, 2) + "\n")

let changed = 0
for (const [locale, keys] of Object.entries(homeEditor)) {
  const file = path.join(langDir, locale, "home.json")
  if (!fs.existsSync(file)) continue
  const dict = readJson(file)
  dict.editor = { ...(dict.editor ?? {}), ...keys }
  writeJson(file, dict)
  changed++
}

for (const [locale, keys] of Object.entries(globalExtra)) {
  const file = path.join(langDir, locale, "global.json")
  if (!fs.existsSync(file)) continue
  const dict = readJson(file)
  Object.assign(dict, keys)
  writeJson(file, dict)
  changed++
}

console.log(`i18n extra keys applied to ${changed} files`)
