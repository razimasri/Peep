#!/usr/bin/env bash
# Start detached: neither VS Code nor an SSH connection owns the extraction job.
set -euo pipefail
cd "$(dirname "$0")"
if [[ $(uname -s) != Linux || $EUID == 0 ]]; then
  echo "Run Peep Hosted as your regular Ubuntu account, not root." >&2
  exit 1
fi
docker compose version >/dev/null
umask 077
config="${XDG_CONFIG_HOME:-$HOME/.config}/peep-hosted"
mkdir -p "$config"
if [[ ! -s $config/root ]]; then
  read -r -p "Existing Ubuntu folder containing your Peep libraries (absolute path): " folder
  if [[ $folder != /* ]]; then echo "Enter an absolute path." >&2; exit 1; fi
  root=$(realpath -e -- "$folder")
  if [[ ! -d $root || ! -w $root || $root == / || $root == "$HOME" ]]; then
    echo "Choose a dedicated writable directory, not your home or filesystem root." >&2
    exit 1
  fi
  printf '%s\n' "$root" > "$config/root"
fi
if [[ ! -s $config/password ]]; then
  openssl rand -hex 24 > "$config/password"
fi
PEEP_UID=$(id -u)
PEEP_GID=$(id -g)
PEEP_LIBRARY_ROOT=$(<"$config/root")
PEEP_PASSWORD=$(<"$config/password")
export PEEP_UID PEEP_GID PEEP_LIBRARY_ROOT PEEP_PASSWORD
case ${1:-start} in
  start)
    # A second launch must not replace an active session during extraction.
    docker compose up --detach --no-recreate --wait
    echo "Forward port 4174 over SSH. Open https://127.0.0.1:4174/ (allow a moment for startup)."
    echo "User: peep   Password: read $config/password"
    echo "Host folder: $PEEP_LIBRARY_ROOT → /libraries"
    ;;
  stop) docker compose down ;;
  *) echo "Usage: bash tools/hosted/launch.sh [start|stop]" >&2; exit 1 ;;
esac
