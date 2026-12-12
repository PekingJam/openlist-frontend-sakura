import {
  Box,
  HStack,
  IconButton,
  Text,
  VStack,
  useColorMode,
} from "@hope-ui/solid"
import { For, Show } from "solid-js"
import { TbX } from "solid-icons/tb"
import type { EditorProblem } from "~/utils/editor-diagnostics"
import { useT } from "~/hooks"

export interface EditorProblemsProps {
  problems: EditorProblem[]
  onSelect: (problem: EditorProblem) => void
  onClose: () => void
}

/** 底部弹出的问题列表：点击某一条直接跳到对应位置 */
export const EditorProblems = (props: EditorProblemsProps) => {
  const t = useT()
  const { colorMode } = useColorMode()
  return (
    <Box
      class="editor-problems"
      pos="absolute"
      left={0}
      right={0}
      bottom={0}
      zIndex={20}
      maxH="45%"
      bg={colorMode() === "light" ? "$neutral1" : "$neutral2"}
      borderTop="1px solid"
      borderColor="$neutral4"
      shadow="0 -8px 24px -12px rgba(0,0,0,0.35)"
      borderTopLeftRadius="$lg"
      borderTopRightRadius="$lg"
      overflow="hidden"
      display="flex"
      flexDirection="column"
    >
      <HStack
        px="$3"
        py="$2"
        justifyContent="space-between"
        borderBottom="1px solid"
        borderColor="$neutral4"
        flexShrink={0}
      >
        <Text fontWeight="$semibold" fontSize="$sm">
          {t("home.editor.problems")} ({props.problems.length})
        </Text>
        <IconButton
          aria-label={t("global.close")}
          size="sm"
          variant="ghost"
          icon={<TbX />}
          onClick={props.onClose}
        />
      </HStack>
      <VStack spacing={0} overflowY="auto" alignItems="stretch">
        <Show
          when={props.problems.length}
          fallback={
            <Text p="$3" fontSize="$sm" color="$neutral11">
              {t("home.editor.no_problems")}
            </Text>
          }
        >
          <For each={props.problems}>
            {(problem) => (
              <HStack
                px="$3"
                py="$2"
                spacing="$2"
                alignItems="flex-start"
                cursor="pointer"
                _hover={{ bg: "$neutral3" }}
                onClick={() => props.onSelect(problem)}
              >
                <Box
                  mt="6px"
                  boxSize="8px"
                  flexShrink={0}
                  borderRadius="$full"
                  bg={problem.severity === "error" ? "$danger9" : "$warning9"}
                />
                <Box flex={1} minW={0}>
                  <Text fontSize="$xs" color="$neutral11">
                    {problem.line}:{problem.column}
                    <Show when={problem.source}> · {problem.source}</Show>
                  </Text>
                  <Text fontSize="$sm" css={{ wordBreak: "break-word" }}>
                    {problem.message}
                  </Text>
                </Box>
              </HStack>
            )}
          </For>
        </Show>
      </VStack>
    </Box>
  )
}
