#!/usr/bin/env bash
# Called under orca.sh's startup lock, for the private Codespace profile only.
set -euo pipefail
umask 077
action=$1
data=${LINGORA_WORKSPACES_ROOT:-/workspaces}/.lingora-orca
lock="$data/profile/orcad.lock"
receipt="$data/last-orcad"
[[ ${CODESPACES:-} == true && -n ${CODESPACE_NAME:-} ]] || exit 0
[[ $(realpath -e "$ORCA_USER_DATA_PATH") == "$data/profile" ]] || exit 0
[[ -f $lock && ! -L $lock && -O $lock ]] || exit 0
digest=$(sha256sum "$lock" | cut -d' ' -f1)
if [[ $action == remember ]]; then
  temp=$(mktemp "$data/.receipt.XXXXXX")
  printf '%s %s\n' "$CODESPACE_NAME" "$digest" > "$temp"
  mv -T "$temp" "$receipt"
  exit 0
fi

# A fresh container has just recreated its home symlink. Never infer ownership
# merely from a PID missing on this machine.
if [[ $action == rebuilt ]]; then
  [[ -f $receipt && ! -L $receipt && -O $receipt ]] || exit 0
  [[ $(cat "$receipt") == "$CODESPACE_NAME $digest" ]] || exit 0
elif [[ $action == recover ]]; then
  [[ $# == 3 && -n $2 && -n $3 ]] || { echo "Specify previous PID and ISO acquisition time" >&2; exit 1; }
else
  exit 1
fi
node - "$lock" "${2:-}" "${3:-}" <<'JS'
const fs = require('node:fs')
const [file, pid, time] = process.argv.slice(2)
const record = JSON.parse(fs.readFileSync(file, 'utf8'))
const age = Date.now() - Date.parse(record.acquiredAt)
if (record.role !== 'orcad' || !Number.isSafeInteger(record.pid) || record.pid <= 0 ||
    !Number.isFinite(age) || age < 300000 || fs.existsSync('/proc/' + record.pid) ||
    (pid && (String(record.pid) !== pid || record.acquiredAt !== time))) {
  throw new Error('Lock is recent, changed, invalid or its PID exists. Leaving it alone.')
}
JS
listeners=$(ss -H -ltn 'sport = :6768')
[[ -z $listeners ]] || { echo "Port 6768 in use. Keeping lock." >&2; exit 1; }
backup=$(mktemp -d "$data/lock-backup.XXXXXX")
[[ ! -L $lock && $(sha256sum "$lock" | cut -d' ' -f1) == "$digest" ]] || exit 1
mv -T "$lock" "$backup/orcad.lock"
echo "Archived previous container lock in $backup" >&2
