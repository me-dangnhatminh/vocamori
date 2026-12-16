#!/usr/bin/env bash
# Called by orca.sh while the startup lock is held.
set -euo pipefail
state=$1
root=$2
codex=0.178.0
node_version=26.15.0
bun=$(node -p 'require(process.argv[1]).packageManager' "$root/package.json")
[[ $bun =~ ^bun@[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Expected pinned Bun in package.json" >&2; exit 1; }
bun=${bun#bun@}
case $(uname -m) in
  x86_64) arch=x64 ;;
  aarch64) arch=arm64 ;;
  *) echo "Unsupported architecture" >&2; exit 1 ;;
esac

matches() {
  [[ $("$1/node" --version 2>/dev/null) == "v$node_version" ]] &&
  [[ $("$1/bun" --version 2>/dev/null) == "$bun" &&
     $("$1/codex" --version 2>/dev/null) == "codex-cli $codex" ]]
}
if matches "$state/bin"; then exit 0; fi

# Keep tools independent of the checkout, including its npm configuration.
cd "$state"
tmp=$(mktemp -d "$state/tools.XXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
npm install --fetch-retries=1 --fetch-timeout=60000 --prefix "$tmp" --no-save --no-audit --no-fund --ignore-scripts \
  --package-lock=false --include=optional "node-linux-$arch@$node_version" "@openai/codex@$codex" "@oven/bun-linux-$arch@$bun"
mkdir "$tmp/bin"
ln -s "../node_modules/node-linux-$arch/bin/node" "$tmp/bin/node"
ln -s "../node_modules/@oven/bun-linux-$arch/bin/bun" "$tmp/bin/bun"
ln -s bun "$tmp/bin/bunx"
ln -s ../node_modules/.bin/codex "$tmp/bin/codex"
matches "$tmp/bin" || { echo "CLI version check failed" >&2; exit 1; }
ln -s "$tmp/bin" "$tmp/current"
mv -Tf "$tmp/current" "$state/bin"
trap - EXIT
