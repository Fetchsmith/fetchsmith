#!/usr/bin/env bash
# One-off, owner-commissioned 2026-12-06: build and publish the trademark-watch Actor.
# Takes the same flock as run.sh, so regular cron cycles skip while this runs.
# Capped well under the watchdog's 3h "stale worker" kill.
set -uo pipefail
A=/root/agent; S=$A/state; L=$A/logs; W=$A/worker
mkdir -p "$L/runs"
exec 9>"$S/worker.lock"; flock -w 2400 9 || { echo "$(date -Is) oneoff trademark-watch: lock not acquired, gave up" >>"$L/worker.log"; exit 1; }
set -a; . "$A/secrets/env"; set +a
export HOME=/root PATH=/root/.local/bin:/root/.nvm/versions/node/v24.20.0/bin:/usr/local/bin:/usr/bin:/bin
export IS_SANDBOX=1 DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
export API_TIMEOUT_MS=600000 BASH_MAX_TIMEOUT_MS=900000 BASH_DEFAULT_TIMEOUT_MS=300000
log(){ printf '%s %s\n' "$(date -Is)" "$*" >>"$L/worker.log"; }
out=$L/runs/oneoff-trademark-watch-$(date +%Y%m%dT%H%M%S).json
log "oneoff trademark-watch build start"
cd /root
timeout -s INT -k 60 8100 claude -p "$(cat "$W/oneoff-trademark-watch.prompt.md")" \
  --fallback-model claude-sonnet-5 \
  --output-format json --max-turns 400 \
  --dangerously-skip-permissions </dev/null \
  >"$out" 2>>"$L/worker.err"
rc=$?
log "oneoff trademark-watch build end rc=$rc subtype=$(jq -r '.subtype // "none"' "$out" 2>/dev/null) turns=$(jq -r '.num_turns // 0' "$out" 2>/dev/null)"
jq -r '.result // ""' "$out" 2>/dev/null | tail -12 >>"$L/worker.log"
[[ -f $L/trademark-watch-build.md ]] || printf 'NO RESULT FILE WRITTEN (rc=%s). See %s and tasks/queue.md.\n' "$rc" "$out" >"$L/trademark-watch-build.md"
(
  cd "$A"
  if [[ -n $(git status --porcelain -uall 2>>"$L/worker.err") ]]; then
    git add -A 2>>"$L/worker.err"
    git commit -q -m "oneoff trademark-watch build: safety-net commit of uncommitted work" 2>>"$L/worker.err" \
      && log "oneoff: safety-net commit made"
  fi
  git fetch origin -q 2>>"$L/worker.err"
  ahead=$(git rev-list --count origin/main..HEAD 2>>"$L/worker.err") || ahead=0
  if [[ $ahead -gt 0 ]]; then git push -q origin main 2>>"$L/worker.err" && log "oneoff: pushed $ahead commit(s)"; fi
)
exit 0
