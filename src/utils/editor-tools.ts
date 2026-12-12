/**
 * 编辑器辅助工具：格式化（prettier 按需加载）与语法检查（yaml）。
 * 这两个模块体积较大，全部使用动态 import，保证不影响首屏。
 */

type PluginKey =
  "babel" | "estree" | "typescript" | "postcss" | "html" | "markdown" | "yaml"

const pluginLoaders: Record<PluginKey, () => Promise<any>> = {
  babel: () => import("prettier/plugins/babel"),
  estree: () => import("prettier/plugins/estree"),
  typescript: () => import("prettier/plugins/typescript"),
  postcss: () => import("prettier/plugins/postcss"),
  html: () => import("prettier/plugins/html"),
  markdown: () => import("prettier/plugins/markdown"),
  yaml: () => import("prettier/plugins/yaml"),
}

interface ParserConfig {
  parser: string
  plugins: PluginKey[]
}

/** monaco language id -> prettier parser */
const languageParsers: Record<string, ParserConfig> = {
  json: { parser: "json", plugins: ["babel", "estree"] },
  jsonc: { parser: "json", plugins: ["babel", "estree"] },
  json5: { parser: "json5", plugins: ["babel", "estree"] },
  yaml: { parser: "yaml", plugins: ["yaml"] },
  markdown: { parser: "markdown", plugins: ["markdown"] },
  javascript: { parser: "babel", plugins: ["babel", "estree"] },
  typescript: { parser: "typescript", plugins: ["typescript", "estree"] },
  css: { parser: "css", plugins: ["postcss"] },
  scss: { parser: "scss", plugins: ["postcss"] },
  less: { parser: "less", plugins: ["postcss"] },
  html: { parser: "html", plugins: ["html"] },
  vue: { parser: "vue", plugins: ["html"] },
}

export const canFormatLanguage = (languageId?: string) =>
  !!languageId && !!languageParsers[languageId]

export interface FormatOutcome {
  ok: boolean
  text?: string
  error?: string
}

/** 取出 prettier 报错的头部，避免把整段 code frame 塞进 toast */
const shortError = (e: any) => {
  const raw = String(e?.message ?? e ?? "格式化失败")
  return raw.split("\n").slice(0, 4).join("\n").trim() || "格式化失败"
}

export async function formatCode(
  code: string,
  languageId: string,
): Promise<FormatOutcome> {
  const config = languageParsers[languageId]
  if (!config) return { ok: false, error: `不支持格式化 ${languageId}` }
  try {
    const prettier = await import("prettier/standalone")
    const plugins = await Promise.all(
      config.plugins.map((key) => pluginLoaders[key]()),
    )
    const text = await prettier.format(code, {
      parser: config.parser,
      plugins: plugins as any[],
      tabWidth: 2,
      useTabs: false,
      endOfLine: "lf",
    })
    return { ok: true, text }
  } catch (e: any) {
    return { ok: false, error: shortError(e) }
  }
}
