#!/usr/bin/env bash
# Peep Shared: the read-only guest entrance (shared.mjs). Independent of Hosted,
# whose library, certificate and daily backups it reads.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
unit=peep-shared
case ${1:-start} in
  stop) systemctl --user stop $unit.service; echo "Peep Shared stopped."; exit ;;
  start) ;;
  *) echo "Usage: bash tools/hosted/launch-shared.sh [start|stop]" >&2; exit 1 ;;
esac
config="${XDG_CONFIG_HOME:-$HOME/.config}/peep-hosted"
port="${PEEP_SHARED_PORT:-9339}" user="${PEEP_SHARED_USER:-guest}"
if systemctl --user is-active --quiet $unit.service; then echo "Peep Shared is already running."; exit; fi
for file in root tls.key tls.crt backup-root; do
  [[ -s $config/$file ]] || { echo "Peep Shared needs Hosted set up, with daily backups on: $config/$file is missing." >&2; exit 1; }
done
root=$(realpath -e -- "$(<"$config/root")")
# The folder backup.mjs keeps this library's copies in.
backups="${PEEP_SHARED_BACKUPS:-}"
if [[ -z $backups ]]; then
  shopt -s nullglob
  found=("$(<"$config/backup-root")/$(basename "$root")"-????????/)
  [[ ${#found[@]} == 1 ]] || { echo "Set PEEP_SHARED_BACKUPS to the library's backup folder (${#found[@]} found)." >&2; exit 1; }
  backups=${found[0]%/}
fi
[[ -s $config/shared-password ]] || openssl rand -hex 12 > "$config/shared-password"
systemd-run --user --unit=$unit --collect --property=Restart=on-failure --property=NoNewPrivileges=yes --property=PrivateUsers=yes --property=ProtectSystem=strict \
  --setenv="PEEP_CONFIG=$config" --setenv="PEEP_SHARED_PORT=$port" --setenv="PEEP_SHARED_BIND=${PEEP_SHARED_BIND:-0.0.0.0}" \
  --setenv="PEEP_SHARED_USER=$user" --setenv="PEEP_SHARED_BACKUPS=$backups" --setenv="PEEP_SHARED_NAME=${PEEP_SHARED_NAME:-Peep Shared}" \
  "$(command -v node)" "$(realpath shared.mjs)"
sleep 1
if ! systemctl --user is-active --quiet $unit.service; then
  journalctl --user -u $unit.service -n 15 --no-pager >&2; exit 1
fi
echo "Open https://$(hostname -I | awk '{print $1}'):$port/"
echo "User: $user   Password: read $config/shared-password"
