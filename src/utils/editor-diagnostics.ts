import type * as monacoType from "monaco-editor/esm/vs/editor/editor.api.js"

export type ProblemSeverity = "error" | "warning" | "info"

export interface EditorProblem {
  line: number
  column: number
  endLine: number
  endColumn: number
  message: string
  severity: ProblemSeverity
  source?: string
}

const LINT_OWNER = "openlist-lint"
const MAX_LINT_SIZE = 2 * 1024 * 1024

const severityFromMonaco = (severity: number): ProblemSeverity => {
  if (severity >= 8) return "error"
  if (severity >= 4) return "warning"
  return "info"
}

const severityToMonaco = (severity: ProblemSeverity) =>
  severity === "error" ? 8 : severity === "warning" ? 4 : 2

const cleanMessage = (message: string) =>
  message.replace(/\s+/g, " ").trim().slice(0, 300)

/**
 * 用 yaml 解析器给 model 打上语法错误标记。
 * yaml 不在 monaco 自带校验范围内，这里补上；json 由 monaco 内置 worker 负责。
 */
export async function lintYamlModel(
  monaco: typeof monacoType,
  model: monacoType.editor.ITextModel,
): Promise<EditorProblem[]> {
  const version = model.getVersionId()
  const text = model.getValue()
  if (!text.trim() || text.length > MAX_LINT_SIZE) {
    monaco.editor.setModelMarkers(model, LINT_OWNER, [])
    return []
  }

  let YAML: typeof import("yaml")
  try {
    YAML = await import("yaml")
  } catch {
    return []
  }
  // 解析期间内容被改过，交给下一次防抖处理
  if (model.isDisposed() || model.getVersionId() !== version) return []

  const document = YAML.parseDocument(text, { prettyErrors: true })
  const problems: EditorProblem[] = []

  const collect = (err: any, severity: ProblemSeverity) => {
    const first = err?.linePos?.[0]
    const last = err?.linePos?.[1] ?? first
    const line = Math.max(1, first?.line ?? 1)
    const column = Math.max(1, first?.col ?? 1)
    const endLine = Math.max(line, last?.line ?? line)
    const endColumn = Math.max(
      1,
      endLine === line
        ? Math.max(column + 1, last?.col ?? column + 1)
        : (last?.col ?? 1),
    )
    problems.push({
      line,
      column,
      endLine,
      endColumn,
      message: cleanMessage(String(err?.message ?? "YAML 语法错误")),
      severity,
      source: "yaml",
    })
  }

  document.errors.forEach((e: any) => collect(e, "error"))
  document.warnings.forEach((e: any) => collect(e, "warning"))

  monaco.editor.setModelMarkers(
    model,
    LINT_OWNER,
    problems.map((p) => ({
      startLineNumber: p.line,
      startColumn: p.column,
      endLineNumber: p.endLine,
      endColumn: p.endColumn,
      message: p.message,
      severity: severityToMonaco(p.severity) as any,
      source: p.source,
    })),
  )
  return problems
}

/** 读取 model 上所有来源的标记（monaco 内置 json 校验 + 我们的 yaml 校验） */
export function readProblems(
  monaco: typeof monacoType,
  model: monacoType.editor.ITextModel,
): EditorProblem[] {
  const markers = monaco.editor.getModelMarkers({ resource: model.uri })
  return markers
    .filter((m: any) => (m.severity as number) >= 4)
    .map((m: any) => ({
      line: m.startLineNumber,
      column: m.startColumn,
      endLine: m.endLineNumber,
      endColumn: m.endColumn,
      message: cleanMessage(m.message),
      severity: severityFromMonaco(m.severity as number),
      source: m.source,
    }))
    .sort(
      (a: EditorProblem, b: EditorProblem) =>
        a.line - b.line || a.column - b.column,
    )
}

export const yamlLanguages = new Set(["yaml", "yml"])
