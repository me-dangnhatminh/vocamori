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
cp .devcontainer/devcontainer.json "$sandbox/.devcontainer/"
cp .devcontainer/orca.sh "$sandbox/.devcontainer/"
cd "$sandbox"
bootstrap() { bash .devcontainer/orca.sh; }
fixture() {
  mkdir -p "$state/bin" "$state/1.4.311/bin"
  printf '#!/bin/bash\necho %s\n' "$(node -p 'require("./package.json").packageManager.split("@")[1]')" > "$state/bin/bun"
  printf '#!/bin/bash\necho codex-cli 0.178.0\n' > "$state/bin/codex"
  cat > "$state/1.4.311/bin/orca-ide" <<'MOCK'
#!/usr/bin/env bash
if [[ $1 == "${HANG:-}" ]]; then sleep 60; fi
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
# Call the actual lifecycle command with captured pipes. Neither a hung probe
# nor the detached worker may hold the caller open.
hook() {
  node -e '
    const args = require("./.devcontainer/devcontainer.json").postStartCommand;
    require("child_process").execFileSync(args[0], args.slice(1), {timeout: 2000});
  '
}
wait_log() {
  for ((i=0; i<100; i++)); do
    if grep -q "$1" "$state/startup.log" 2>/dev/null; then return; fi
    sleep 0.1
  done
  cat "$state/startup.log" >&2
  return 1
}
for probe in status repo; do
  HANG=$probe hook
  wait_log "$probe probe failed (exit 124)"
  test "$(wc -l < "$HOME/starts")" = 1
done
hook
wait_log "Orca ready"
mv "$state/bin/bun" "$state/bin/bun.off"
if bash .devcontainer/orca.sh doctor >doctor.log 2>&1; then exit 1; fi
grep -q 'Bun:' doctor.log
grep -q 'Persistent profile: OK' doctor.log
test ! -e "$state/bin/bun"
test "$(wc -l < "$HOME/starts")" = 1
echo "Orca lifecycle checks passed"
