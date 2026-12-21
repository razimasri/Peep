#!/usr/bin/env bash
# Merge and check away from the live checkout before pausing the importer.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $(git branch --show-current) == hosted ]] || { echo 'Run from the hosted branch.' >&2; exit 1; }
exec 9>"$(git rev-parse --git-path hosted-update.lock)"
flock -n 9 || { echo 'An update is already running.' >&2; exit 1; }
clean() {
  [[ -z $(git status --porcelain) ]] || { echo 'Commit local changes before updating Hosted.' >&2; exit 1; }
}
clean
# The systemd update unit may inherit a different PATH from the SSH login.
# Use the running server's Node for checks, redeployment and the next launch.
pid=$(systemctl --user show peep-web.service -p MainPID --value)
if [[ $pid =~ ^[1-9][0-9]*$ ]]; then
  runtime=$(readlink -e "/proc/$pid/exe")
  export PATH="$(dirname "$runtime"):$PATH"
fi
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) { console.error("Peep updates require Node 22 or newer."); process.exit(1); }'
git fetch origin main
target=$(git rev-parse FETCH_HEAD)
before=$(git rev-parse HEAD)
if git merge-base --is-ancestor "$target" HEAD; then
  if [[ ${1:-} == --restart ]]; then
    bash tools/hosted/build-writer.sh >/dev/null
    echo 'Hosted already includes main. Restarting.'
    exec node tools/hosted/redeploy.mjs HEAD
  fi
  echo 'Hosted already includes main. No restart needed.'
  exit 0
fi
stage=$(mktemp -d)
git worktree add --quiet --detach "$stage" "$before"
trap 'git worktree remove --force "$stage"' EXIT
if ! git -C "$stage" -c user.name="Peep Hosted" -c user.email="hosted@localhost" merge --no-edit "$target"; then
  echo 'Could not merge main. Live Hosted and imports are unchanged.' >&2
  exit 1
fi
next=$(git -C "$stage" rev-parse HEAD)
# Build before pausing, so a missing compiler or download never stops imports.
bash "$stage/tools/hosted/build-writer.sh" >/dev/null
while IFS= read -r -d '' file; do
  case "$file" in
    *.js|*.mjs) node --input-type=module --check < "$stage/$file" ;;
    *.sh) bash -n "$stage/$file" ;;
  esac
done < <(git diff --name-only --diff-filter=ACMR -z "$before" "$next" -- webui tools/hosted)
clean
[[ $(git rev-parse HEAD) == "$before" ]] || exit 1
node tools/hosted/redeploy.mjs "$next"
