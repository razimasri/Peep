#!/usr/bin/env bash
# Native browser UI with server-backed library access; no remote desktop.
set -euo pipefail
cd "$(dirname "$0")"
if [[ $(uname -s) != Linux || $EUID == 0 ]]; then
  echo "Run Peep Hosted as your regular Ubuntu account, not root." >&2
  exit 1
fi
command -v node >/dev/null
umask 077
config="${XDG_CONFIG_HOME:-$HOME/.config}/peep-hosted"
mkdir -p "$config"
server=$(realpath server.mjs)
if systemctl --user is-active --quiet peep-web.service; then
  if [[ ${1:-start} == stop ]]; then systemctl --user stop peep-web.service; echo "Peep server stopped."; exit; fi
  echo "Peep is already running. Open https://$(hostname -I | awk '{print $1}'):${PEEP_PORT:-8000}/"
  exit
fi
case ${1:-start} in
  stop) echo "Peep server is not running."; exit ;;
  start) ;;
  *) echo "Usage: bash tools/hosted/launch.sh [start|stop]" >&2; exit 1 ;;
esac
writer=$(bash build-writer.sh)
docker info >/dev/null
docker image inspect lscr.io/linuxserver/chromium:latest >/dev/null 2>&1 ||
  docker pull lscr.io/linuxserver/chromium:latest
if [[ ! -s $config/root ]]; then
  mkdir -p "$HOME/peep-libraries"
  realpath "$HOME/peep-libraries" > "$config/root"
fi
root=$(realpath -e -- "$(<"$config/root")")
if [[ ! -d $root || ! -w $root || $root == / || $root == "$HOME" ]]; then
  echo "Configure a dedicated writable library folder in $config/root." >&2; exit 1
fi
if [[ ! -s $config/password ]]; then openssl rand -hex 24 > "$config/password"; fi
if [[ ! -s $config/tls.key || ! -s $config/tls.crt ]]; then
  # Trust this local certificate once in the browser. HTTPS enables workers,
  # Web Locks and Web Crypto when accessing the server over the LAN.
  san="DNS:localhost,IP:127.0.0.1"
  for address in $(hostname -I); do
    if [[ $address =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then san="$san,IP:$address"; fi
  done
  openssl req -x509 -newkey rsa:3072 -nodes -days 365 -subj '/CN=Peep' \
    -addext "subjectAltName=$san" -keyout "$config/tls.key" -out "$config/tls.crt" 2>/dev/null
fi
export PEEP_CONFIG="$config" PEEP_PORT="${PEEP_PORT:-8000}" PEEP_BIND="${PEEP_BIND:-0.0.0.0}" PEEP_USER="${PEEP_USER:-node}"
systemd-run --user --unit=peep-web --collect --property=Restart=on-failure \
  --setenv="PEEP_SQLITE_WRITER=$writer" --setenv="PEEP_CONFIG=$PEEP_CONFIG" --setenv="PEEP_PORT=$PEEP_PORT" \
  --setenv="PEEP_BIND=$PEEP_BIND" --setenv="PEEP_USER=$PEEP_USER" \
  "$(command -v node)" "$server"
sleep 1
if ! systemctl --user is-active --quiet peep-web.service; then
  journalctl --user -u peep-web.service -n 15 --no-pager >&2; exit 1
fi
echo "Open https://$(hostname -I | awk '{print $1}'):$PEEP_PORT/ directly in your browser (no SSH forwarding)."
echo "User: $PEEP_USER   Password: read $config/password"
echo "Browse your server library folders in Peep."
