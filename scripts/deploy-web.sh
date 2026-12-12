#!/usr/bin/env bash
# 把 dist/ 发布到 alisz 的 OpenList（dist_dir 覆盖内置前端），然后重启服务。
#
#   pnpm build && ./scripts/deploy-web.sh
#
# 可用环境变量覆盖：HOST（默认 alisz）、REMOTE_DIR（默认 /opt/openlist/dist-web）
set -euo pipefail

HOST="${HOST:-alisz}"
REMOTE_DIR="${REMOTE_DIR:-/opt/openlist/dist-web}"

cd "$(dirname "$0")/.."

if [ ! -f dist/index.html ]; then
  echo "dist/index.html 不存在，先执行 pnpm build" >&2
  exit 1
fi

# alisz 是 Alpine，没有 rsync，用 tar 走 ssh
tar czf - -C dist . |
  ssh "$HOST" "mkdir -p '$REMOTE_DIR' && rm -rf '$REMOTE_DIR'/* && tar xzf - -C '$REMOTE_DIR'"

ssh "$HOST" "grep -q '\"dist_dir\": \"$REMOTE_DIR\"' /opt/openlist/data/config.json || \
  sed -i 's|\"dist_dir\": \"[^\"]*\"|\"dist_dir\": \"$REMOTE_DIR\"|' /opt/openlist/data/config.json; \
  rc-service openlist restart >/dev/null && sleep 2 && rc-service openlist status"

ASSET=$(ssh "$HOST" "curl -s http://127.0.0.1:5244/ | grep -o 'assets/index-[A-Za-z0-9_-]*\\.js' | tail -1")
echo "已上线，index 资源：$ASSET"
ssh "$HOST" "curl -s -o /dev/null -w 'asset:%{http_code}\\n' http://127.0.0.1:5244/$ASSET; \
  curl -s -o /dev/null -w 'monaco:%{http_code}\\n' http://127.0.0.1:5244/static/monaco-editor/vs/loader.js"
