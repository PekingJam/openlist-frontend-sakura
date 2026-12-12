import {
  Box,
  Button,
  ButtonGroup,
  HStack,
  IconButton,
  Input,
  Popover,
  PopoverBody,
  PopoverContent,
  PopoverTrigger,
  Text,
  Tooltip,
  useColorMode,
  VStack,
} from "@hope-ui/solid"
import { createShortcut } from "@solid-primitives/keyboard"
import { useBeforeLeave } from "@solidjs/router"
import type * as monacoType from "monaco-editor/esm/vs/editor/editor.api.js"
import { BiRegularRedo, BiRegularUndo } from "solid-icons/bi"
import { FaSolidMinus, FaSolidPlus } from "solid-icons/fa"
import {
  TbAdjustmentsHorizontal,
  TbAlertTriangle,
  TbBraces,
  TbClipboardText,
  TbCopy,
  TbDeviceFloppy,
  TbMap,
  TbMapOff,
  TbSearch,
  TbTextWrap,
  TbTextWrapDisabled,
  TbWand,
} from "solid-icons/tb"
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  on,
  onCleanup,
  onMount,
  Show,
} from "solid-js"
import { BoxWithFullScreen, EncodingSelect, MaybeLoading } from "~/components"
import { monaco, MonacoEditorLoader } from "~/components/MonacoEditor"
import { useFetchText, useParseText, useRouter, useT, useUtil } from "~/hooks"
import { StreamUpload } from "~/pages/home/uploads/stream"
import { local, objStore, setLocal, userCan } from "~/store"
import { notify } from "~/utils"
import { isMobile } from "~/utils/compatibility"
import {
  EditorProblem,
  lintYamlModel,
  readProblems,
  yamlLanguages,
} from "~/utils/editor-diagnostics"
import { canFormatLanguage, formatCode } from "~/utils/editor-tools"
import { FindReplace } from "./editor-find-replace"
import { EditorProblems } from "./editor-problems"

interface LanguageOption {
  id: string
  aliases?: string[]
}

function Editor(props: { data?: string | ArrayBuffer; contentType?: string }) {
  const { colorMode } = useColorMode()
  const theme = createMemo(() => (colorMode() === "light" ? "vs" : "vs-dark"))
  const { pathname } = useRouter()
  const { isString, text } = useParseText(props.data)
  const [encoding, setEncoding] = createSignal("utf-8")
  const [value, setValue] = createSignal(text(encoding()))
  const t = useT()
  const { copy, paste } = useUtil()

  // Editor instance reference
  const [editor, setEditor] =
    createSignal<monacoType.editor.IStandaloneCodeEditor>()
  let savedVersionId = 0

  // Track modified state
  const [modified, setModified] = createSignal(false)
  const [cursorLine, setCursorLine] = createSignal(1)
  const [cursorColumn, setCursorColumn] = createSignal(1)
  const [wordCount, setWordCount] = createSignal(0)
  const [language, setLanguage] = createSignal("")
  const [languageOptions, setLanguageOptions] = createSignal<LanguageOption[]>(
    [],
  )

  const wordWrap = () => local.editor_word_wrap === "true"
  const minimap = () => local.editor_minimap !== "false"
  const formatOnSave = () => local.editor_format_on_save === "true"
  const [saving, setSaving] = createSignal(false)
  const [langSearch, setLangSearch] = createSignal("")
  const [showFind, setShowFind] = createSignal(false)
  const [problems, setProblems] = createSignal<EditorProblem[]>([])
  const [showProblems, setShowProblems] = createSignal(false)
  const [formatting, setFormatting] = createSignal(false)
  let lintTimer: ReturnType<typeof setTimeout> | undefined

  const filteredLanguages = createMemo(() => {
    const s = langSearch().toLowerCase()
    if (!s) return languageOptions()
    return languageOptions().filter(
      (l) =>
        l.id.toLowerCase().includes(s) ||
        l.aliases?.some((a) => a.toLowerCase().includes(s)),
    )
  })

  const languageDisplayName = createMemo(() => {
    const lang = languageOptions().find((l) => l.id === language())
    return lang?.aliases?.[0] || language()
  })

  const formatSupported = createMemo(() => canFormatLanguage(language()))

  const canWrite = createMemo(
    () =>
      // objStore.write is only set from folder listing (FsListResp),
      // not from file detail (FsGetResp). When directly entering a file,
      // write is undefined, so fall back to permission check only.
      (userCan("write_content") || objStore.write_content_bypass) &&
      objStore.write !== false,
  )

  // Warn on in-app navigation when there are unsaved changes
  useBeforeLeave((e) => {
    if (canWrite() && modified()) {
      if (!window.confirm(t("global.unsaved_changes_confirm"))) {
        e.preventDefault()
      }
    }
  })

  onMount(() => {
    if (canWrite()) {
      // Save on Ctrl+S / Cmd+S
      createShortcut(["Control", "S"], (e: KeyboardEvent | null) => {
        e?.preventDefault()
        onSave()
      })
      createShortcut(["Meta", "S"], (e: KeyboardEvent | null) => {
        e?.preventDefault()
        onSave()
      })

      // Warn on browser close/refresh when there are unsaved changes
      const beforeUnloadHandler = (e: BeforeUnloadEvent) => {
        if (modified()) {
          e.preventDefault()
        }
      }
      window.addEventListener("beforeunload", beforeUnloadHandler)

      onCleanup(() => {
        window.removeEventListener("beforeunload", beforeUnloadHandler)
      })
    }
  })

  createEffect(
    on(encoding, (v) => {
      setValue(text(v))
      setModified(false)
    }),
  )

  async function onSave() {
    const ed = editor()
    if (saving() || !ed) return

    // 可选：保存前自动格式化
    if (formatOnSave() && formatSupported()) {
      await runFormat(true)
    }

    const savedVersion = ed.getModel()?.getAlternativeVersionId() ?? 0
    setSaving(true)
    try {
      const file = new File([value()], objStore.obj.name, {
        type: props.contentType || "text/plain",
      })
      await StreamUpload(pathname(), file, () => {}, false, true, false)
      savedVersionId = savedVersion
      setModified(
        (ed.getModel()?.getAlternativeVersionId() ?? 0) !== savedVersionId,
      )
      notify.success(t("global.save_success"))
    } catch (e: any) {
      notify.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  function onEditorReady(ed: monacoType.editor.IStandaloneCodeEditor) {
    setEditor(ed)

    // Track cursor position
    ed.onDidChangeCursorPosition((e) => {
      setCursorLine(e.position.lineNumber)
      setCursorColumn(e.position.column)
    })

    // Track content changes for modified state
    savedVersionId = ed.getModel()?.getAlternativeVersionId() ?? 0
    ed.onDidChangeModelContent(() => {
      const currentVersionId = ed.getModel()?.getAlternativeVersionId() ?? 0
      setModified(currentVersionId !== savedVersionId)
      updateWordCount(ed)
      scheduleLint()
    })

    // Initial word count
    updateWordCount(ed)

    // Detect language from model
    const lang = ed.getModel()?.getLanguageId() ?? ""
    setLanguage(lang)

    // Populate language options from Monaco
    if (monaco?.languages?.getLanguages) {
      const langs = monaco.languages.getLanguages() as LanguageOption[]
      setLanguageOptions(langs.sort((a, b) => a.id.localeCompare(b.id)))
    }

    // 语法检查：yaml 由本地解析器负责，json 用 monaco 内置 worker
    if (monaco?.editor?.onDidChangeMarkers) {
      const listener = monaco.editor.onDidChangeMarkers((uris: any[]) => {
        const model = ed.getModel()
        if (!model) return
        if (uris.some((uri: any) => uri.toString() === model.uri.toString())) {
          setProblems(readProblems(monaco, model))
        }
      })
      onCleanup(() => listener.dispose())
    }
    scheduleLint()
  }

  function scheduleLint() {
    const ed = editor()
    const model = ed?.getModel()
    if (!ed || !model || !monaco) return
    if (!yamlLanguages.has(model.getLanguageId())) {
      setProblems(readProblems(monaco, model))
      return
    }
    if (lintTimer) clearTimeout(lintTimer)
    lintTimer = setTimeout(async () => {
      if (!monaco) return
      await lintYamlModel(monaco, model)
      if (!model.isDisposed()) setProblems(readProblems(monaco, model))
    }, 350)
  }

  function updateWordCount(ed: monacoType.editor.IStandaloneCodeEditor) {
    const content = ed.getValue()
    if (!content) {
      setWordCount(0)
      return
    }
    const trimmed = content.trim()
    setWordCount(trimmed ? trimmed.split(/\s+/).length : 0)
  }

  function undo() {
    editor()?.trigger("toolbar", "undo", null)
  }

  function redo() {
    editor()?.trigger("toolbar", "redo", null)
  }

  async function copyToClipboard() {
    const ed = editor()
    if (!ed) return
    const sel = ed.getSelection()
    const selection = sel ? (ed.getModel()?.getValueInRange(sel) ?? "") : ""
    const text = selection || ed.getValue()
    await copy(text)
  }

  async function pasteFromClipboard() {
    const ed = editor()
    if (!ed) return

    const text = await paste()
    if (!text) return
    const selection = ed.getSelection()
    if (selection) {
      ed.executeEdits("paste", [
        { range: selection, text, forceMoveMarkers: true },
      ])
    } else {
      ed.trigger("keyboard", "paste", { text })
    }
    ed.focus()
  }

  function toggleWordWrap() {
    setLocal("editor_word_wrap", String(!wordWrap()))
  }

  function changeFontSize(delta: number) {
    const current = parseInt(local.editor_font_size) || 14
    const next = Math.max(8, Math.min(40, current + delta))
    setLocal("editor_font_size", String(next))
  }

  async function runFormat(silent = false) {
    const ed = editor()
    const model = ed?.getModel()
    if (!ed || !model) return
    if (!canFormatLanguage(model.getLanguageId())) {
      if (!silent) notify.warning(t("home.editor.format_unsupported"))
      return
    }
    setFormatting(true)
    const outcome = await formatCode(model.getValue(), model.getLanguageId())
    setFormatting(false)
    if (!outcome.ok || outcome.text === undefined) {
      notify.error(outcome.error ?? t("home.editor.format_failed"))
      return
    }
    if (outcome.text === model.getValue()) {
      if (!silent) notify.info(t("home.editor.format_no_change"))
      return
    }
    const selection = ed.getSelection()
    ed.pushUndoStop()
    ed.executeEdits("format", [
      {
        range: model.getFullModelRange(),
        text: outcome.text,
        forceMoveMarkers: true,
      },
    ])
    ed.pushUndoStop()
    if (selection) ed.setSelection(selection)
    if (!silent) notify.success(t("home.editor.format_done"))
  }

  function goToProblem(problem: EditorProblem) {
    const ed = editor()
    if (!ed || !monaco) return
    const range = new monaco.Range(
      problem.line,
      problem.column,
      Math.max(problem.line, problem.endLine),
      Math.max(1, problem.endColumn),
    )
    ed.setSelection(range)
    ed.revealRangeInCenter(range)
    ed.focus()
    setShowProblems(false)
  }

  return (
    <VStack
      w="$full"
      h="$full"
      alignItems="stretch"
      spacing={0}
      top={0}
      left={0}
      pos="relative"
      bg={colorMode() === "light" ? "$neutral1" : "$neutral2"}
    >
      {/* Toolbar */}
      <HStack
        px={isMobile ? "$1_5" : "$3"}
        py="$1"
        spacing={isMobile ? "$0_5" : "$1"}
        borderBottom="1px solid"
        borderColor={colorMode() === "light" ? "$neutral4" : "$neutral3"}
        bg={colorMode() === "light" ? "$neutral2" : "$neutral1"}
        overflowX="auto"
        flexShrink={0}
        css={{ "&::-webkit-scrollbar": { display: "none" } }}
      >
        <Show when={canWrite()}>
          <Tooltip label={`${t("global.save")} (Ctrl+S)`} withArrow>
            <Button
              aria-label={t("global.save")}
              disabled={!modified() || saving()}
              leftIcon={<TbDeviceFloppy />}
              size="sm"
              variant="solid"
              loading={saving()}
              flexShrink={0}
              onClick={onSave}
            >
              {isMobile ? undefined : t("global.save")}
            </Button>
          </Tooltip>

          <Tooltip label={`${t("global.undo")} (Ctrl+Z)`} withArrow>
            <IconButton
              aria-label={t("global.undo")}
              icon={<BiRegularUndo />}
              size="sm"
              variant="ghost"
              onClick={undo}
            />
          </Tooltip>
          <Tooltip label={`${t("global.redo")} (Ctrl+Y)`} withArrow>
            <IconButton
              aria-label={t("global.redo")}
              icon={<BiRegularRedo />}
              size="sm"
              variant="ghost"
              onClick={redo}
            />
          </Tooltip>

          <Box w="1px" h="$5" bg="$neutral4" mx="$1" flexShrink={0} />
        </Show>

        <Tooltip label={t("global.copy")} withArrow>
          <IconButton
            aria-label={t("global.copy")}
            icon={<TbCopy />}
            size="sm"
            variant="ghost"
            onClick={copyToClipboard}
          />
        </Tooltip>
        <Show when={canWrite()}>
          <Tooltip label={t("global.paste")} withArrow>
            <IconButton
              aria-label={t("global.paste")}
              icon={<TbClipboardText />}
              size="sm"
              variant="ghost"
              onClick={pasteFromClipboard}
            />
          </Tooltip>
        </Show>

        <Box w="1px" h="$5" bg="$neutral4" mx="$1" flexShrink={0} />

        {/* 查找/替换：手机上没有 Ctrl+F，只能靠这个按钮 */}
        <Tooltip label={t("home.editor.find")} withArrow>
          <IconButton
            aria-label={t("home.editor.find")}
            icon={<TbSearch />}
            size="sm"
            variant="ghost"
            color={showFind() ? "$info11" : undefined}
            onClick={() => setShowFind((v) => !v)}
          />
        </Tooltip>

        <Show when={canWrite()}>
          <Tooltip label={t("home.editor.format")} withArrow>
            <IconButton
              aria-label={t("home.editor.format")}
              icon={<TbWand />}
              size="sm"
              variant="ghost"
              disabled={!formatSupported() || formatting()}
              loading={formatting()}
              onClick={() => runFormat()}
            />
          </Tooltip>
        </Show>

        {/* 桌面端：常用开关直接平铺；手机端收进设置浮层 */}
        <Show when={!isMobile}>
          <Tooltip label={t("home.local_settings.editor_word_wrap")} withArrow>
            <IconButton
              aria-label={t("home.local_settings.editor_word_wrap")}
              icon={wordWrap() ? <TbTextWrap /> : <TbTextWrapDisabled />}
              size="sm"
              variant="ghost"
              onClick={toggleWordWrap}
              color={wordWrap() ? "$info11" : undefined}
            />
          </Tooltip>

          <Tooltip label={t("home.local_settings.editor_minimap")} withArrow>
            <IconButton
              aria-label={t("home.local_settings.editor_minimap")}
              icon={minimap() ? <TbMap /> : <TbMapOff />}
              size="sm"
              variant="ghost"
              onClick={() => {
                setLocal("editor_minimap", String(!minimap()))
              }}
              color={minimap() ? "$info11" : undefined}
            />
          </Tooltip>

          <Box w="1px" h="$5" bg="$neutral4" mx="$1" flexShrink={0} />

          <ButtonGroup size="sm" variant="ghost" attached>
            <Tooltip
              label={`${t("global.decrease")} ${t("home.local_settings.editor_font_size")}`}
              withArrow
            >
              <IconButton
                aria-label={`${t("global.decrease")} ${t("home.local_settings.editor_font_size")}`}
                icon={<FaSolidMinus />}
                onClick={() => changeFontSize(-1)}
              />
            </Tooltip>
            <Button fontSize="$xs" color="$neutral11">
              {local.editor_font_size}
            </Button>
            <Tooltip
              label={`${t("global.increase")} ${t("home.local_settings.editor_font_size")}`}
              withArrow
            >
              <IconButton
                aria-label={`${t("global.increase")} ${t("home.local_settings.editor_font_size")}`}
                icon={<FaSolidPlus />}
                onClick={() => changeFontSize(1)}
              />
            </Tooltip>
          </ButtonGroup>

          <Show when={!isString}>
            <Box w="$28" flexShrink={0}>
              <EncodingSelect
                encoding={encoding()}
                setEncoding={setEncoding}
                referenceText={props.data}
              />
            </Box>
          </Show>
        </Show>

        <Show when={isMobile}>
          <Popover placement="bottom-end">
            <PopoverTrigger
              as={IconButton}
              aria-label={t("home.editor.settings")}
              icon={<TbAdjustmentsHorizontal />}
              size="sm"
              variant="ghost"
            />
            <PopoverContent w="264px" borderRadius="$lg">
              <PopoverBody p="$3">
                <VStack spacing="$3" alignItems="stretch">
                  <HStack justifyContent="space-between">
                    <Text fontSize="$sm">
                      {t("home.local_settings.editor_font_size")}
                    </Text>
                    <HStack spacing="$1">
                      <IconButton
                        aria-label={t("global.decrease")}
                        icon={<FaSolidMinus />}
                        size="xs"
                        variant="ghost"
                        onClick={() => changeFontSize(-1)}
                      />
                      <Text fontSize="$sm" minW="24px" textAlign="center">
                        {local.editor_font_size}
                      </Text>
                      <IconButton
                        aria-label={t("global.increase")}
                        icon={<FaSolidPlus />}
                        size="xs"
                        variant="ghost"
                        onClick={() => changeFontSize(1)}
                      />
                    </HStack>
                  </HStack>
                  <HStack justifyContent="space-between">
                    <Text fontSize="$sm">
                      {t("home.local_settings.editor_word_wrap")}
                    </Text>
                    <Button
                      size="xs"
                      variant={wordWrap() ? "solid" : "subtle"}
                      onClick={toggleWordWrap}
                    >
                      {wordWrap() ? t("global.on") : t("global.off")}
                    </Button>
                  </HStack>
                  <HStack justifyContent="space-between">
                    <Text fontSize="$sm">
                      {t("home.local_settings.editor_minimap")}
                    </Text>
                    <Button
                      size="xs"
                      variant={minimap() ? "solid" : "subtle"}
                      onClick={() =>
                        setLocal("editor_minimap", String(!minimap()))
                      }
                    >
                      {minimap() ? t("global.on") : t("global.off")}
                    </Button>
                  </HStack>
                  <Show when={canWrite()}>
                    <HStack justifyContent="space-between">
                      <Text fontSize="$sm">
                        {t("home.editor.format_on_save")}
                      </Text>
                      <Button
                        size="xs"
                        variant={formatOnSave() ? "solid" : "subtle"}
                        onClick={() =>
                          setLocal(
                            "editor_format_on_save",
                            String(!formatOnSave()),
                          )
                        }
                      >
                        {formatOnSave() ? t("global.on") : t("global.off")}
                      </Button>
                    </HStack>
                  </Show>
                  <Show when={!isString}>
                    <VStack alignItems="stretch" spacing="$1">
                      <Text fontSize="$sm">{t("global.encoding")}</Text>
                      <EncodingSelect
                        encoding={encoding()}
                        setEncoding={setEncoding}
                        referenceText={props.data}
                      />
                    </VStack>
                  </Show>
                </VStack>
              </PopoverBody>
            </PopoverContent>
          </Popover>
        </Show>
      </HStack>

      {/* 查找/替换条 */}
      <Show when={showFind() && editor()}>
        <FindReplace
          editor={editor()!}
          onClose={() => {
            setShowFind(false)
            editor()?.focus()
          }}
        />
      </Show>

      {/* Editor */}
      <Box pos="relative" flex={1} minH={0} display="flex">
        <MonacoEditorLoader
          value={text(encoding())}
          language={language()}
          path={objStore.obj.name}
          options={{
            theme: theme(),
            wordWrap: wordWrap() ? "on" : "off",
            minimap: { enabled: minimap() },
            readOnly: !canWrite(),
            padding: { top: 8, bottom: 8 },
            lineNumbersMinChars: isMobile ? 3 : 5,
            glyphMargin: !isMobile,
            folding: !isMobile,
            scrollBeyondLastLine: false,
            fontSize: parseInt(local.editor_font_size) || 14,
          }}
          onChange={(val) => setValue(val)}
          onEditorReady={onEditorReady}
        />
        <Show when={showProblems()}>
          <EditorProblems
            problems={problems()}
            onSelect={goToProblem}
            onClose={() => setShowProblems(false)}
          />
        </Show>
      </Box>

      {/* Status Bar */}
      <HStack
        px="$2"
        py="$1"
        spacing="$2"
        borderTop="1px solid"
        borderColor={colorMode() === "light" ? "$neutral4" : "$neutral3"}
        bg={colorMode() === "light" ? "$neutral2" : "$neutral1"}
        fontSize="$xs"
        color="$neutral11"
        flexShrink={0}
      >
        <Show when={language()}>
          <Popover placement="top" onClose={() => setLangSearch("")}>
            <PopoverTrigger
              as={Box}
              style={{ "white-space": "nowrap", cursor: "pointer" }}
              px="$1"
              borderRadius="$sm"
              _hover={{
                bg: "$neutral4",
              }}
            >
              <HStack spacing="$1">
                <TbBraces size={13} />
                <Box>{languageDisplayName()}</Box>
              </HStack>
            </PopoverTrigger>
            <PopoverContent w="280px" maxH="350px" borderRadius="$lg">
              <PopoverBody p="$2">
                <Input
                  size="xs"
                  placeholder="Search language..."
                  value={langSearch()}
                  onInput={(e) => setLangSearch(e.currentTarget.value)}
                  mb="$2"
                  autofocus
                />
                <VStack
                  spacing={0}
                  maxH="280px"
                  overflowY="auto"
                  alignItems="stretch"
                >
                  <For each={filteredLanguages()}>
                    {(lang) => (
                      <Box
                        px="$2"
                        py="$1_5"
                        fontSize="$xs"
                        borderRadius="$sm"
                        cursor="pointer"
                        bg={language() === lang.id ? "$info4" : "transparent"}
                        _hover={{
                          bg: "$neutral4",
                        }}
                        onClick={() => {
                          setLanguage(lang.id)
                          setLangSearch("")
                        }}
                      >
                        {lang.aliases?.[0] || lang.id}
                        <Show when={lang.aliases?.[0]}>
                          <Box
                            as="span"
                            color="$neutral9"
                            fontSize="$2xs"
                            ml="$1"
                          >
                            ({lang.id})
                          </Box>
                        </Show>
                      </Box>
                    )}
                  </For>
                </VStack>
              </PopoverBody>
            </PopoverContent>
          </Popover>
        </Show>

        {/* 问题计数：点开可跳转到具体行 */}
        <Show when={problems().length > 0}>
          <HStack
            spacing="$1"
            px="$1"
            borderRadius="$sm"
            cursor="pointer"
            color="$warning11"
            _hover={{ bg: "$neutral4" }}
            onClick={() => setShowProblems(true)}
          >
            <TbAlertTriangle size={13} />
            <Text>{problems().length}</Text>
          </HStack>
        </Show>

        <Box flex="1" />
        <Box style={{ "white-space": "nowrap" }}>
          Ln {cursorLine()}, Col {cursorColumn()}
        </Box>
        <Show when={!isMobile}>
          <Box style={{ "white-space": "nowrap" }}>{wordCount()} words</Box>
        </Show>
        <Show when={modified()}>
          <Box color="$warning11" style={{ "white-space": "nowrap" }}>
            ●
          </Box>
        </Show>
      </HStack>
    </VStack>
  )
}

const TextEditor = () => {
  const [content] = useFetchText()
  return (
    <BoxWithFullScreen w="$full" h="70vh">
      <MaybeLoading loading={content.loading}>
        <Editor
          data={content()?.content}
          contentType={content()?.contentType}
        />
      </MaybeLoading>
    </BoxWithFullScreen>
  )
}

export default TextEditor
