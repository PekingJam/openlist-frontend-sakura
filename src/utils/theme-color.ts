/**
 * 让浏览器/手机状态栏跟着页面配色走。
 *
 * index.html 里的 <meta name="theme-color"> 是静态值，Android Chrome 会一直用它给
 * 地址栏和系统状态栏上色 —— 切到深色后还是白的（或反过来）。这里在运行时读取实际
 * 生效的页面背景色（--hope-colors-background，跟随明暗模式、自定义主色和媒体库主色）
 * 回写 meta。
 */
export function syncThemeColor() {
  apply()
  // 配色变量可能在本轮 effect 之后才写入，补一帧；后台标签页里 rAF 不触发，再加个兜底
  requestAnimationFrame(apply)
  setTimeout(apply, 300)
}

function apply() {
  const styles = getComputedStyle(document.documentElement)
  // 优先取 body 实际生效的背景色：hope-ui 的 --hope-colors-background 在深色下不会变，
  // 而 body 的 background 已经跟着色板走（浅 rgb(247,248,250) / 深 rgb(21,23,24)）。
  const bodyBg = getComputedStyle(document.body).backgroundColor
  const opaque =
    bodyBg &&
    !/^rgba?\(.*,\s*0(\.\d+)?\)$/.test(bodyBg) &&
    bodyBg !== "transparent"
  const raw = opaque
    ? bodyBg
    : styles.getPropertyValue("--hope-colors-background").trim() ||
      styles.getPropertyValue("--hope-colors-neutral1").trim() ||
      "#ffffff"
  // 变量可能是 white / rgb() / #hex，统一成 rgb() 再写进 meta（部分浏览器不认颜色名）
  const rgb = toRgb(raw)

  upsertMeta("theme-color", rgb)
  // iOS 独立模式：浅色背景配黑字，深色背景配白字
  upsertMeta(
    "apple-mobile-web-app-status-bar-style",
    isDark(rgb) ? "black-translucent" : "default",
  )
}

function upsertMeta(name: string, content: string) {
  let meta = document.head.querySelector<HTMLMetaElement>(
    `meta[name="${name}"]`,
  )
  if (!meta) {
    meta = document.createElement("meta")
    meta.name = name
    document.head.appendChild(meta)
  }
  meta.content = content
}

/** 用探针元素把任意 CSS 颜色解析成 rgb()/rgba() */
function toRgb(color: string) {
  const probe = document.createElement("span")
  probe.style.color = color
  probe.style.display = "none"
  document.documentElement.appendChild(probe)
  const resolved = getComputedStyle(probe).color
  probe.remove()
  return resolved
}

/** 相对亮度判断深浅，阈值 0.5 */
function isDark(color: string) {
  const m = color.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/)
  if (!m) return false
  const [r, g, b] = [+m[1], +m[2], +m[3]]
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5
}
