#!/usr/bin/env bash
set -euo pipefail
[[ ${CODESPACES:-} == true ]] || exit 0
umask 077

root=$(cd "$(dirname "$0")/.." && pwd -P)
state="$HOME/.local/share/lingora-orca"
export PATH="$state/bin:$PATH"
version=1.4.311
install="$state/$version"
cli="$install/bin/orca-ide"
export ORCA_USER_DATA_PATH="$state/profile"
data=${LINGORA_WORKSPACES_ROOT:-/workspaces}/.lingora-orca

# Never attach the worker's terminal or network waits to the lifecycle hook.
if [[ ${1:-start} == background ]]; then
  if mkdir -p "$state" && nohup setsid -f bash "$root/.devcontainer/orca.sh" start \
      </dev/null >>"$state/startup.log" 2>&1; then
    echo "Orca startup queued. Check $state/startup.log"
  else
    echo "Cannot launch Orca. Run bash .devcontainer/orca.sh doctor" >&2
  fi
  exit 0
fi

if [[ ${1:-start} == doctor ]]; then
  failed=0
  check() {
    local label=$1
    shift
    printf '%s: ' "$label"
    if timeout -k 1s 5s "$@"; then echo "OK"; else echo "FAILED ($?)"; failed=1; fi
  }
  check Node node --version
  check Bun "$state/bin/bun" --version
  check Codex "$state/bin/codex" --version
  check Docker docker version --format '{{.Server.Version}}'
  check Compose docker compose version
  check unzip which unzip
  check "Project Supabase CLI" test -x "$root/node_modules/.bin/supabase"
  check "Persistent profile" test "$state/profile" -ef "$data/profile"
  check Orca "$cli" status
  printf 'Logs: %s/{startup,server}.log\n' "$state"
  exit "$failed"
fi

stage() { phase=$1; printf '[%s] %s\n' "$(date -u +%FT%TZ)" "$phase" >&2; }
stage "startup lock"
trap 'rc=$?; echo "Orca failed during $phase (exit $rc)" >&2' ERR
mkdir -p "$state"
exec 9>"$state/start.lock"
flock -w 15 9
stage "Node, Bun and Codex"
timeout -k 5s 150s bash "$root/.devcontainer/tools.sh" "$state" "$root"

if [[ ! -x $cli ]]; then
  stage "Orca download"
  case $(uname -m) in
    x86_64) arch=x64; digest=ce90bcc8638ec9df5c893055f3dbdca7601729678ba033140a1a98db8f275b9b ;;
    aarch64) arch=arm64; digest=a49f6ea0ef63560e40ee955d44c14db5b3fbd0af0c9f6b782c47d610664a88a1 ;;
    *) echo "Unsupported Orca server architecture" >&2; exit 1 ;;
  esac
  tmp=$(mktemp -d "$state/install.XXXXXX")
  trap 'rm -rf -- "$tmp"' EXIT
  timeout -k 5s 180s curl -fsSL --retry 2 --connect-timeout 10 --max-time 90 \
    "https://github.com/stablyai/orca/releases/download/v$version/orca-server-linux-$arch.tar.gz" \
    -o "$tmp/server.tgz"
  echo "$digest  $tmp/server.tgz" | sha256sum -c -
  mkdir "$tmp/server"
  stage "Orca extraction"
  timeout -k 5s 60s tar -xzf "$tmp/server.tgz" --strip-components=1 -C "$tmp/server"
  test -x "$tmp/server/bin/orca-ide"
  mv "$tmp/server" "$install"
  rm -rf -- "$tmp"
  trap - EXIT
fi

# Only exit 1 means unavailable. Never migrate or spawn on a timed-out probe.
probe() {
  local rc=0
  timeout -k 1s 5s "$cli" "$@" >/dev/null 2>&1 || rc=$?
  if ((rc > 1)); then
    echo "Orca $1 probe failed (exit $rc). Aborting $phase." >&2
    exit "$rc"
  fi
  return "$rc"
}
ready() { probe status; }
stage "profile check"
# Keep user data outside the checkout and the disposable container home.
if [[ -L $data || ( -e $data && ! -O $data ) ]]; then
  echo "Unexpected profile directory owner or symlink: $data" >&2
  exit 1
fi
mkdir -p "$data"
chmod 700 "$data"
# Keep the original path visible to Orca and any stored absolute paths.
persistent="$data/profile"
fresh_home=false
if [[ -L $persistent || ( -e $persistent && ! -O $persistent ) ]]; then
  echo "Unexpected persistent profile: $persistent" >&2
  exit 1
fi
if [[ -L $state/profile ]]; then
  [[ $(readlink "$state/profile") == "$persistent" && -d $persistent ]] || {
    echo "Invalid profile link: $state/profile" >&2
    exit 1
  }
elif [[ ! -e $state/profile ]]; then
  fresh_home=true
  mkdir -p "$persistent"
  ln -s "$persistent" "$state/profile"
elif ready; then
  echo "Legacy Orca is running. Stop and reopen this Codespace, then run bash .devcontainer/orca.sh before rebuilding." >&2
elif [[ -e $persistent || -e $state/profile.before-migration ]]; then
  echo "Two Orca profiles found. Refusing to overwrite either profile." >&2
  exit 1
else
  # Migrate only the stopped profile of this Codespace, never a live database.
  staging=$(mktemp -d "$data/migrate.XXXXXX")
  trap 'rm -rf -- "$staging"' EXIT
  stage "profile migration"
  timeout -k 5s 120s cp -a "$state/profile" "$staging/profile"
  mv -T "$staging/profile" "$persistent"
  rmdir "$staging"
  trap - EXIT
  mv -T "$state/profile" "$state/profile.before-migration"
  ln -s "$persistent" "$state/profile"
fi
stage "server readiness"
if ! ready; then
  if [[ ${1:-} == recover ]]; then
    bash "$root/.devcontainer/profile-lock.sh" "$@"
  elif $fresh_home; then
    bash "$root/.devcontainer/profile-lock.sh" rebuilt
  fi
  nohup "$cli" serve --bind 127.0.0.1 --port 6768 --refuse-public \
    --no-pairing --project-root "$root" 9>&- </dev/null >"$state/server.log" 2>&1 &
  pid=$!
  deadline=$((SECONDS + 30))
  while ((SECONDS < deadline)); do
    ready && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if ! ready; then
    echo "Orca failed to start. Check $state/server.log" >&2
    exit 1
  fi
fi
bash "$root/.devcontainer/profile-lock.sh" remember
stage "repository registration"
if ! probe repo show --repo "path:$root"; then
  timeout -k 2s 30s "$cli" repo add --path "$root" >/dev/null
fi
if [[ ${1:-start} == start || ${1:-start} == recover ]] &&
   [[ -f $root/bun.lock && ! -x $root/node_modules/.bin/supabase ]]; then
  stage "workspace dependencies (Orca already running)"
  (cd "$root" && timeout -k 10s 300s bun install --frozen-lockfile)
fi
exec 9>&-
trap - ERR

case ${1:-start} in
  start|recover) echo "Orca ready. First connection: bash .devcontainer/orca.sh pair" ;;
  pair)
    "$cli" auth login
    "$cli" pair --mobile --relay
    ;;
  *) "$cli" "$@" ;;
esac
