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
cp .devcontainer/profile-lock.sh "$sandbox/.devcontainer/"
cp package.json "$sandbox/"
cp .devcontainer/devcontainer.json "$sandbox/.devcontainer/"
cp .devcontainer/orca.sh "$sandbox/.devcontainer/"
cd "$sandbox"
bootstrap() { bash .devcontainer/orca.sh; }
fixture() {
  mkdir -p "$state/bin" "$state/1.4.311/bin"
  printf '#!/bin/bash\nif [[ $1 == --version ]]; then echo v26.15.0; else exec %s "$@"; fi\n' "$(command -v node)" > "$state/bin/node"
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

export CODESPACE_NAME=fixture ORCA_USER_DATA_PATH="$state/profile"
lock="$data/profile/orcad.lock"
printf '{"role":"orcad","pid":99999999,"acquiredAt":"2020-01-01T00:00:00.000Z"}' > "$lock"
mkdir -p "$sandbox/mock"
printf '#!/bin/bash\necho -n "$LISTENER"\n' > "$sandbox/mock/ss"
chmod +x "$sandbox/mock/ss"
export PATH="$sandbox/mock:$PATH"
guard() { bash .devcontainer/profile-lock.sh "$@"; }
guard rebuilt
test -f "$lock"
guard remember
CODESPACE_NAME=another guard rebuilt
test -f "$lock"
if LISTENER=busy guard rebuilt; then exit 1; fi
test -f "$lock"
echo ' ' >> "$lock"
guard rebuilt
test -f "$lock"
if guard recover 123 2020-01-01T00:00:00.000Z; then exit 1; fi
test -f "$lock"
guard remember
guard rebuilt
test ! -e "$lock"
test -f "$data"/lock-backup.*/orcad.lock
cp "$data"/lock-backup.*/orcad.lock "$lock"
guard recover 99999999 2020-01-01T00:00:00.000Z
test ! -e "$lock"
printf '{"role":"orcad","pid":1,"acquiredAt":"2020-01-01T00:00:00.000Z"}' > "$lock"
if guard recover 1 2020-01-01T00:00:00.000Z; then exit 1; fi
test -f "$lock"
echo "Orca lock checks passed"
