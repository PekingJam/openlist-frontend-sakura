import { isMobile } from "./compatibility"

/** 长按触发后的一小段时间内忽略 click，避免“长按打开菜单”顺带打开文件 */
let suppressClickUntil = 0
export const longPressSuppressed = (slack = 300) =>
  Date.now() < suppressClickUntil + slack

export interface LongPressAttachOptions {
  /** 触发的元素选择器，默认文件列表项 */
  itemSelector?: string
  /** 长按时间，默认 500ms */
  duration?: number
}

/**
 * 在容器上挂一个委托式长按：命中 `.viselect-item` 后，
 * 派发一个合成的 contextmenu 事件，复用桌面端已有的右键菜单逻辑。
 *
 * 之所以用委托而不是给每个 item 挂监听：列表可能上千项，
 * 委托只挂一次，也不会随虚拟滚动反复解绑。
 */
export function attachLongPressMenu(
  container: HTMLElement,
  options: LongPressAttachOptions = {},
) {
  if (!isMobile) return () => {}
  const selector = options.itemSelector ?? ".viselect-item"
  const duration = options.duration ?? 500

  let timer: ReturnType<typeof setTimeout> | undefined
  let startX = 0
  let startY = 0
  let startTarget: Element | null = null
  let fired = false

  const clear = () => {
    if (timer) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) {
      clear()
      return
    }
    const touch = e.touches[0]
    startX = touch.clientX
    startY = touch.clientY
    fired = false
    startTarget = (e.target as Element | null)?.closest?.(selector) ?? null
    if (!startTarget) return
    clear()
    timer = setTimeout(() => {
      timer = undefined
      const el = startTarget
      if (!el) return
      fired = true
      suppressClickUntil = Date.now()
      try {
        navigator.vibrate?.(12)
      } catch {
        /* 部分浏览器不支持震动 */
      }
      el.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          composed: true,
          button: 2,
          clientX: startX,
          clientY: startY,
        }),
      )
    }, duration)
  }

  const onTouchMove = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (!touch) return
    if (
      Math.abs(touch.clientX - startX) > 10 ||
      Math.abs(touch.clientY - startY) > 10
    ) {
      clear()
    }
  }

  const onTouchEnd = (e: TouchEvent) => {
    clear()
    if (fired) {
      fired = false
      // 阻止长按后浏览器补发的 click / 打开链接
      e.preventDefault()
    }
  }

  const onTouchCancel = () => {
    clear()
    fired = false
  }

  container.addEventListener("touchstart", onTouchStart, { passive: true })
  container.addEventListener("touchmove", onTouchMove, { passive: true })
  container.addEventListener("touchend", onTouchEnd)
  container.addEventListener("touchcancel", onTouchCancel)

  return () => {
    clear()
    container.removeEventListener("touchstart", onTouchStart)
    container.removeEventListener("touchmove", onTouchMove)
    container.removeEventListener("touchend", onTouchEnd)
    container.removeEventListener("touchcancel", onTouchCancel)
  }
}
