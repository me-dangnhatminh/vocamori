#!/usr/bin/env bash
# Offline lifecycle test. Stand in for Codespaces storage and the three CLIs.
set -euo pipefail
cd "$(dirname "$0")/.."
sandbox=$(mktemp -d)
trap 'rm -rf -- "$sandbox"' EXIT
export HOME="$sandbox/home" CODESPACES=true
state="$HOME/.local/share/lingora-orca"
export LINGORA_WORKSPACES_ROOT="$sandbox"
data="$sandbox/.lingora-orca"
mkdir -p "$sandbox/.devcontainer"
cp .devcontainer/tools.sh "$sandbox/.devcontainer/"
cp package.json "$sandbox/"
cp .devcontainer/orca.sh "$sandbox/.devcontainer/"
cd "$sandbox"
bootstrap() { bash .devcontainer/orca.sh; }
fixture() {
  mkdir -p "$state/bin" "$state/1.4.311/bin"
  printf '#!/bin/bash\necho %s\n' "$(node -p 'require("./package.json").packageManager.split("@")[1]')" > "$state/bin/bun"
  printf '#!/bin/bash\necho codex-cli 0.178.0\n' > "$state/bin/codex"
  cat > "$state/1.4.311/bin/orca-ide" <<'MOCK'
#!/usr/bin/env bash
case "$1" in
  status) test -e "$HOME/running" ;;
  serve) echo start >> "$HOME/starts"; touch "$HOME/running"; sleep 1 ;;
  repo) exit 0 ;;
esac
MOCK
  chmod +x "$state/bin/"* "$state/1.4.311/bin/orca-ide"
}
export npm_config_offline=true
CODESPACES=false bootstrap
test ! -e "$state"
fixture
mkdir "$state/profile"
touch "$state/profile/marker" "$HOME/running"
bootstrap
test ! -L "$state/profile"
rm "$HOME/running"
bootstrap
bootstrap
test "$(wc -l < "$HOME/starts")" = 1
test -L "$state/profile" && test -f "$data/profile/marker" || exit 1
test "$(stat -c %a "$data")" = 700
mv "$HOME" "$sandbox/old-home"
fixture
bootstrap
test -f "$state/profile/marker"
test -L "$state/profile"
mv "$HOME" "$sandbox/second-home"
mv "$data" "$sandbox/retained"
fixture
bootstrap
test -d "$data/profile"
test -L "$state/profile"
echo "Orca lifecycle checks passed"
