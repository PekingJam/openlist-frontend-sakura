# 本分支的定制内容

基于 [OpenListTeam/OpenList-Frontend](https://github.com/OpenListTeam/OpenList-Frontend) `v4.2.10`（MIT）的定制分支，目标是让 OpenList 的 Web 界面在手机上顺手，同时不改动桌面端既有行为。

配套后端：OpenList v4.2.10（`WebVersion` 需与此处 tag 一致），通过 `dist_dir` 指向本仓库的构建产物即可替换内置前端，无需重编 Go。

## 功能

### 文本编辑器

- **查找 / 替换面板**：命中计数、上一个/下一个、区分大小写、正则、替换、全部替换。没有用 monaco 自带 `actions.find`（无 Ctrl+F 可用的触屏设备上几乎不可用），而是自建移动优先的面板。
- **格式化**：按语言懒加载 prettier（json / yaml / markdown / js / ts / css / html / vue），结果进撤销栈；解析失败时弹出 prettier 的具体报错。设置项 `editor_format_on_save` 可开启保存时格式化。
- **语法检查**：json 用 monaco 内置 worker；`.yaml/.yml` 用 `yaml` 包自己解析并打 marker。状态栏显示问题数，点开底部问题列表可直接跳到出错行。
- **移动端工具条**：窄屏下保存按钮只留图标，编码选择不再与图标重叠，换行/小地图/字号/编码收进设置浮层；手机默认自动换行开、小地图关。
- 非 markdown 文本文件默认进入文本编辑器，而不是先渲染成 Markdown。

### 触屏交互

- 文件列表（列表/网格/图片）支持**长按**打开右键菜单，长按后不会误触发打开文件。
- 长按菜单条目在窄屏下加高，过长时可滚动。
- 面包屑单行横向滚动，切换目录自动滚到当前层级。

## 相关文件

| 文件                                                    | 说明                                         |
| ------------------------------------------------------- | -------------------------------------------- |
| `src/pages/home/previews/text-editor.tsx`               | 编辑器主体（查找替换、格式化、诊断、工具条） |
| `src/pages/home/previews/editor-find-replace.tsx`       | 查找替换面板                                 |
| `src/utils/editor-tools.ts`                             | prettier 懒加载与按语言格式化                |
| `src/utils/editor-diagnostics.ts`                       | YAML 语法检查与问题汇总                      |
| `src/utils/longPress.ts`                                | 长按打开右键菜单的事件委托                   |
| `src/pages/home/folder/{List,Grid,Images,ListItem}.tsx` | 挂载长按、拦截长按后的合成点击               |
| `src/store/local_settings.ts`                           | 移动端默认值                                 |
| `src/app/index.css`                                     | 窄屏样式                                     |
| `scripts/apply-i18n-extra.mjs`                          | 合并新增文案到语言包                         |
| `scripts/deploy-web.sh`                                 | 构建产物发布到服务器的 `dist_dir`            |

## 构建

`src/lang/*` 与上游一致被 `.gitignore` 排除（上游由 Crowdin 同步），本地构建前必须还原语言包：

```bash
VERSION=v4.2.10
curl -fL -o /tmp/i18n.tar.gz \
  "https://github.com/OpenListTeam/OpenList-Frontend/releases/download/$VERSION/i18n.tar.gz"
tar xzf /tmp/i18n.tar.gz -C src/lang
node scripts/apply-i18n-extra.mjs   # 合并本分支新增文案，可重复执行
pnpm install
pnpm build
```

## 发布

后端 `data/config.json` 里设置：

```json
{ "dist_dir": "/opt/openlist/dist-web" }
```

```bash
cd <repo>
pnpm build && ./scripts/deploy-web.sh   # HOST / REMOTE_DIR 可用环境变量覆盖
```

脚本会打包上传、写入 `dist_dir`、重启服务，并回读 index 资源与 monaco loader 的状态码。

回滚（改回内置前端）：

```bash
ssh <host> 'sed -i "s|\"dist_dir\": \"[^\"]*\"|\"dist_dir\": \"\"|" /opt/openlist/data/config.json && rc-service openlist restart'
```

## 同步上游

```bash
git fetch upstream --tags
git rebase v<新版本>
node scripts/apply-i18n-extra.mjs
pnpm build
```

升级后请确认后端 `version` 的 `WebVersion` 与新 tag 一致，避免 API 不匹配。

## 许可

沿用上游 MIT 许可，见 [LICENSE](./LICENSE)。
