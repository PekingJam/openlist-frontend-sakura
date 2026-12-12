import {
  Box,
  Button,
  HStack,
  IconButton,
  Input,
  Text,
  VStack,
} from "@hope-ui/solid"
import type * as monacoType from "monaco-editor/esm/vs/editor/editor.api.js"
import {
  TbArrowDown,
  TbArrowUp,
  TbChevronDown,
  TbChevronUp,
  TbX,
} from "solid-icons/tb"
import {
  createEffect,
  createSignal,
  on,
  onCleanup,
  onMount,
  Show,
} from "solid-js"
import { useT } from "~/hooks"

export interface FindReplaceProps {
  editor: monacoType.editor.IStandaloneCodeEditor
  onClose: () => void
}

/**
 * 自带一套查找/替换面板：
 * monaco 内置的查找控件面向桌面（依赖 Ctrl+F、控件窄小），
 * 这里做成整行工具条，触屏上可以直接用拇指操作。
 */
export const FindReplace = (props: FindReplaceProps) => {
  const t = useT()
  const [query, setQuery] = createSignal("")
  const [replacement, setReplacement] = createSignal("")
  const [matchCase, setMatchCase] = createSignal(false)
  const [useRegex, setUseRegex] = createSignal(false)
  const [showReplace, setShowReplace] = createSignal(false)
  const [matches, setMatches] = createSignal<monacoType.editor.FindMatch[]>([])
  const [current, setCurrent] = createSignal(-1)
  const [invalidRegex, setInvalidRegex] = createSignal(false)

  let findInput: HTMLInputElement | undefined
  let replaceInput: HTMLInputElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const model = () => props.editor.getModel()

  const refresh = (jump: boolean) => {
    const m = model()
    const q = query()
    if (!m || !q) {
      setMatches([])
      setCurrent(-1)
      setInvalidRegex(false)
      return
    }
    let found: monacoType.editor.FindMatch[] = []
    try {
      found = m.findMatches(
        q,
        false,
        useRegex(),
        matchCase(),
        null,
        false,
        9999,
      )
      setInvalidRegex(false)
    } catch {
      setInvalidRegex(true)
    }
    setMatches(found)
    if (found.length === 0) {
      setCurrent(-1)
      return
    }
    // 保持当前命中项；否则从光标位置往后找
    const previous = matches()[current()]?.range
    let index = previous
      ? found.findIndex((f) => f.range.equalsRange(previous))
      : -1
    if (index < 0) {
      const pos = props.editor.getPosition()
      index = found.findIndex(
        (f) =>
          f.range.startLineNumber > (pos?.lineNumber ?? 0) ||
          (f.range.startLineNumber === (pos?.lineNumber ?? 0) &&
            f.range.startColumn >= (pos?.column ?? 0)),
      )
    }
    if (index < 0) index = 0
    setCurrent(index)
    if (jump) focusMatch(index)
  }

  const scheduleRefresh = (jump: boolean) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => refresh(jump), 180)
  }

  const focusMatch = (index: number) => {
    const match = matches()[index]
    if (!match) return
    props.editor.setSelection(match.range)
    props.editor.revealRangeInCenter(match.range)
    setCurrent(index)
  }

  const step = (delta: number) => {
    const total = matches().length
    if (!total) return
    const next = (current() + delta + total) % total
    focusMatch(next)
  }

  const replaceOne = () => {
    const match = matches()[current()]
    if (!match) return
    props.editor.executeEdits("find-replace", [
      { range: match.range, text: replacement(), forceMoveMarkers: true },
    ])
    scheduleRefresh(true)
  }

  const replaceAll = () => {
    const all = matches()
    if (!all.length) return
    props.editor.executeEdits(
      "find-replace-all",
      all
        .slice()
        .reverse()
        .map((m) => ({
          range: m.range,
          text: replacement(),
          forceMoveMarkers: true,
        })),
    )
    scheduleRefresh(false)
  }

  onMount(() => {
    // 打开面板时，如果选中了单行文本，直接带入查找框
    const selection = props.editor.getSelection()
    const m = model()
    if (selection && m && !selection.isEmpty()) {
      const selected = m.getValueInRange(selection)
      if (selected && !selected.includes("\n")) setQuery(selected)
    }
    setShowReplace(!props.editor.getSelection()?.isEmpty())
    findInput?.focus()
    findInput?.select()
  })

  createEffect(
    on([query, matchCase, useRegex], () => scheduleRefresh(true), {
      defer: true,
    }),
  )

  onCleanup(() => {
    if (timer) clearTimeout(timer)
  })

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault()
      props.onClose()
    } else if (e.key === "Enter") {
      e.preventDefault()
      step(e.shiftKey ? -1 : 1)
    }
  }

  return (
    <Box
      class="editor-find"
      px="$2"
      py="$1_5"
      borderBottom="1px solid"
      borderColor="$neutral4"
      bg="$neutral1"
      flexShrink={0}
    >
      <HStack spacing="$1">
        <Input
          ref={findInput}
          size="sm"
          flex={1}
          minW={0}
          placeholder={t("home.editor.find_placeholder")}
          value={query()}
          autofocus
          inputMode="text"
          borderColor={invalidRegex() ? "$danger7" : undefined}
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={onKeyDown}
        />
        <Text
          fontSize="$xs"
          color={invalidRegex() ? "$danger11" : "$neutral11"}
          style={{ "white-space": "nowrap", "min-width": "44px" }}
          textAlign="center"
        >
          {invalidRegex()
            ? t("home.editor.invalid_regex")
            : matches().length
              ? `${current() + 1}/${matches().length}`
              : "0/0"}
        </Text>
        <IconButton
          aria-label={t("home.editor.prev_match")}
          size="sm"
          variant="ghost"
          icon={<TbArrowUp />}
          disabled={!matches().length}
          onClick={() => step(-1)}
        />
        <IconButton
          aria-label={t("home.editor.next_match")}
          size="sm"
          variant="ghost"
          icon={<TbArrowDown />}
          disabled={!matches().length}
          onClick={() => step(1)}
        />
        <IconButton
          aria-label={t("home.editor.replace")}
          size="sm"
          variant="ghost"
          color={showReplace() ? "$info11" : undefined}
          icon={showReplace() ? <TbChevronUp /> : <TbChevronDown />}
          onClick={() => {
            setShowReplace((v) => !v)
            setTimeout(() => replaceInput?.focus())
          }}
        />
        <IconButton
          aria-label={t("global.close")}
          size="sm"
          variant="ghost"
          icon={<TbX />}
          onClick={() => props.onClose()}
        />
      </HStack>

      <Show when={showReplace()}>
        <VStack spacing="$1_5" mt="$1_5" alignItems="stretch">
          <Input
            ref={replaceInput!}
            size="sm"
            w="$full"
            placeholder={t("home.editor.replace_placeholder")}
            value={replacement()}
            onInput={(e) => setReplacement(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault()
                props.onClose()
              } else if (e.key === "Enter") {
                e.preventDefault()
                replaceOne()
              }
            }}
          />
          <HStack spacing="$1" justifyContent="space-between">
            <HStack spacing="$1">
              <Button
                size="sm"
                variant="subtle"
                disabled={!matches().length}
                onClick={replaceOne}
              >
                {t("home.editor.replace_one")}
              </Button>
              <Button
                size="sm"
                variant="subtle"
                disabled={!matches().length}
                onClick={replaceAll}
              >
                {t("home.editor.replace_all")}
              </Button>
            </HStack>
            <HStack spacing="$1">
              <Button
                size="sm"
                variant={matchCase() ? "solid" : "ghost"}
                aria-label={t("home.editor.match_case")}
                onClick={() => setMatchCase((v) => !v)}
              >
                Aa
              </Button>
              <Button
                size="sm"
                variant={useRegex() ? "solid" : "ghost"}
                aria-label={t("home.editor.regex")}
                onClick={() => setUseRegex((v) => !v)}
              >
                .*
              </Button>
            </HStack>
          </HStack>
        </VStack>
      </Show>
    </Box>
  )
}
