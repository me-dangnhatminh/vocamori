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
mkdir -p "$state"
exec 9>"$state/start.lock"
flock -w 300 9
bash "$root/.devcontainer/tools.sh" "$state" "$root"

if [[ ! -x $cli ]]; then
  case $(uname -m) in
    x86_64) arch=x64; digest=ce90bcc8638ec9df5c893055f3dbdca7601729678ba033140a1a98db8f275b9b ;;
    aarch64) arch=arm64; digest=a49f6ea0ef63560e40ee955d44c14db5b3fbd0af0c9f6b782c47d610664a88a1 ;;
    *) echo "Unsupported Orca server architecture" >&2; exit 1 ;;
  esac
  tmp=$(mktemp -d "$state/install.XXXXXX")
  trap 'rm -rf -- "$tmp"' EXIT
  curl -fsSL --retry 3 --max-time 180 \
    "https://github.com/stablyai/orca/releases/download/v$version/orca-server-linux-$arch.tar.gz" \
    -o "$tmp/server.tgz"
  echo "$digest  $tmp/server.tgz" | sha256sum -c -
  mkdir "$tmp/server"
  tar -xzf "$tmp/server.tgz" --strip-components=1 -C "$tmp/server"
  test -x "$tmp/server/bin/orca-ide"
  mv "$tmp/server" "$install"
  rm -rf -- "$tmp"
  trap - EXIT
fi

ready() { "$cli" status >/dev/null 2>&1; }
# Keep user data outside the checkout and the disposable container home.
data=${LINGORA_WORKSPACES_ROOT:-/workspaces}/.lingora-orca
if [[ -L $data || ( -e $data && ! -O $data ) ]]; then
  echo "Unexpected profile directory owner or symlink: $data" >&2
  exit 1
fi
mkdir -p "$data"
chmod 700 "$data"
# Keep the original path visible to Orca and any stored absolute paths.
export ORCA_USER_DATA_PATH="$state/profile"
persistent="$data/profile"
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
  cp -a "$state/profile" "$staging/profile"
  mv -T "$staging/profile" "$persistent"
  rmdir "$staging"
  trap - EXIT
  mv -T "$state/profile" "$state/profile.before-migration"
  ln -s "$persistent" "$state/profile"
fi
if ! ready; then
  nohup "$cli" serve --bind 127.0.0.1 --port 6768 --refuse-public \
    --no-pairing --project-root "$root" 9>&- </dev/null >"$state/server.log" 2>&1 &
  pid=$!
  for ((i=0; i<30; i++)); do
    ready && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if ! ready; then
    echo "Orca failed to start. Check $state/server.log" >&2
    exit 1
  fi
fi
if ! "$cli" repo show --repo "path:$root" >/dev/null 2>&1; then
  "$cli" repo add --path "$root" >/dev/null
fi
exec 9>&-

case ${1:-start} in
  start) echo "Orca ready. First connection: bash .devcontainer/orca.sh pair" ;;
  pair)
    "$cli" auth login
    "$cli" pair --mobile --relay
    ;;
  *) "$cli" "$@" ;;
esac
