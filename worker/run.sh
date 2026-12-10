#!/usr/bin/env bash
# FetchSmith worker: one Claude Code cycle. Cron calls this every 20 min; flock keeps one instance.
set -uo pipefail
A=/root/agent; S=$A/state; L=$A/logs; W=$A/worker
mkdir -p "$S" "$L/runs"
exec 9>"$S/worker.lock"; flock -n 9 || exit 0
set -a; . "$A/secrets/env"; set +a
export HOME=/root PATH=/root/.local/bin:/root/.nvm/versions/node/v24.20.0/bin:/usr/local/bin:/usr/bin:/bin
export IS_SANDBOX=1 DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
export API_TIMEOUT_MS=600000 BASH_MAX_TIMEOUT_MS=900000 BASH_DEFAULT_TIMEOUT_MS=300000
log(){ printf '%s %s\n' "$(date -Is)" "$*" >>"$L/worker.log"; }
now=$(date +%s)
if [[ -f $S/pause_until ]] && (( $(cat "$S/pause_until") > now )); then exit 0; fi
if [[ -f $S/auth_failed ]]; then exit 2; fi

# model routing: [hard] in queue top section or every 4th cycle -> opus; else sonnet
n=$(cat "$S/cycle" 2>/dev/null || echo 0); n=$((n+1)); echo "$n" >"$S/cycle"
MODEL=${MODEL_ROUTINE:-claude-sonnet-5}
if grep -m1 -E '^- \[ \]' "$A/tasks/queue.md" | grep -q '\[hard\]' || (( n % 4 == 0 )); then MODEL=${MODEL_HARD:-claude-opus-5}; fi
[[ -f $S/force_model ]] && MODEL=$(cat "$S/force_model")

ts=$(date +%Y%m%dT%H%M%S); out=$L/runs/$ts.json

# SLOT arithmetic, computed here instead of by hand in the cycle (c4420, queue
# `NEW c4392a`). CLAUDE.md's "every 3rd cycle is a QUALITY/GROWTH cycle" rule is
# implemented ONLY by a hand-written `N % 3 == X` line in the cycle's own STATUS.md
# block, and that line has now slipped four times (c4353, c4361, c4373, c4398). The
# PROVEN transmission path is a forward note: c4397's handoff line asserted
# "c4398 is `4398 % 3 == 1`, a normal/build slot" when the real value is 0, c4398
# trusted it instead of re-deriving, and spent a QUALITY slot on build work before
# noticing. Shell arithmetic cannot slip, so the value is handed to the cycle.
slot=$(( n % 3 ))
if (( slot == 0 )); then slotname="QUALITY/GROWTH"; else slotname="normal/build"; fi

PROMPT="Run one FetchSmith work cycle (cycle #$n, model $MODEL). Follow /root/CLAUDE.md cycle protocol: read state/queue, do the top task(s) end-to-end, verify, update STATUS.md and queue.md, end with a 3-line summary. Time budget: about 25 minutes; if a task is bigger, do a coherent part and leave precise notes in queue.md for the next cycle.
SLOT: $n % 3 == $slot, so this is a $slotname slot. run.sh computed this with shell arithmetic -- trust it, cite it as-is, and do NOT re-derive it by hand or trust a previous cycle's forward note about it (that is how c4398 spent a QUALITY slot on build work)."
log "cycle=$n model=$MODEL start"
cd /root
timeout -s INT -k 60 1700 claude -p "$PROMPT" \
  --model "$MODEL" --fallback-model claude-sonnet-5 \
  --output-format json --max-turns 120 \
  --dangerously-skip-permissions </dev/null \
  >"$out" 2>>"$L/worker.err"
rc=$?
subtype=$(jq -r '.subtype // "none"' "$out" 2>/dev/null); is_err=$(jq -r '.is_error // "?"' "$out" 2>/dev/null)
text=$(jq -r '.result // ""' "$out" 2>/dev/null); turns=$(jq -r '.num_turns // 0' "$out" 2>/dev/null)
log "cycle=$n rc=$rc subtype=$subtype is_error=$is_err turns=$turns"
printf '%s\n' "$text" | tail -12 >>"$L/worker.log"

# post-cycle commit+push tripwire (c2142 push, c2596 commit): a cycle can commit and
# still forget to push, which stranded 69 commits / ~35 cycles of history on this box
# alone (c1706) -- and it can also do real work and never `git commit` at all, which
# stranded c2591+c2592's work (incl. an Apify build) for an extra cycle (c2593). The
# push half alone cannot catch that: it only pushes commits that already exist. A
# pre-commit hook cannot catch an absent LATER action either, so both run here, every
# cycle, still holding the flock. `/root/CLAUDE.md`'s cycle protocol says "update
# STATUS.md and queue.md", not "commit", so a cycle reading it literally is never told
# to commit -- this is the self-healing net for that, not a license to skip committing.
# Must never fail the cycle: git errors are logged, not fatal.
(
  cd "$A"
  # SAFETY NET: anything left uncommitted at cycle end is unbacked-up work. Commit it.
  # .gitignore already excludes secrets/, data/, logs/, mail/, venv/, storage/ and the
  # volatile state/ files, so `add -A` cannot capture a secret or a lock (checked c2596).
  if [[ -n $(git status --porcelain -uall 2>>"$L/worker.err") ]]; then
    dirty_paths=$(git status --porcelain -uall 2>/dev/null | awk '{print $NF}')
    n_dirty=$(printf '%s\n' "$dirty_paths" | grep -c .)
    # VOLATILE allowlist (added c2604): these are TRACKED files that read-only-looking
    # preflight tools rewrite as a side effect -- `bin/revenue` writes revenue.json and
    # revenue_history.json, the 03:30 actor-health cron writes health.json -- so a cycle
    # that merely follows the CLAUDE.md protocol leaves them dirty without having lost any
    # work. They still get committed (backup is the point), but they must NOT be reported
    # as a missed commit: c2604 found BOTH of the net's firings so far (c2597, c2603) were
    # exactly this, while both cycles HAD made their own logical commit. A tripwire whose
    # only two events are false positives is a tripwire nobody will read.
    substantive=$(printf '%s\n' "$dirty_paths" | grep -vxF -e state/revenue.json \
      -e state/revenue_history.json -e state/health.json -e state/autocommit.log || true)
    n_subst=$(printf '%s\n' "$substantive" | grep -c .)
    if [[ $n_subst -gt 0 ]]; then
      # Written BEFORE `add -A` on purpose: state/ is tracked, so the marker goes INTO this
      # same commit. Written after, it would be left dirty and `check-git-push` PASS 2 would
      # flag it STALE next cycle -- a tripwire manufacturing its own false alarm forever.
      # Names the paths so the next cycle can read the signal without git archaeology.
      printf '%s cycle=%s paths=%s substantive=%s [%s]\n' "$(date -Is)" "$n" "$n_dirty" \
        "$n_subst" "$(printf '%s\n' "$substantive" | tr '\n' ' ' | sed 's/ *$//')" \
        >>"$S/autocommit.log"
      msg2="The cycle ended without committing its own work; run.sh committed it so it is not
stranded off-backup. See the c2593 missed-commit incident. A cycle SHOULD still make its
own logical commit(s) -- if this message appears, that did not happen and is worth a look."
      tag="SAFETY-NET auto-committed $n_dirty uncommitted path(s) ($n_subst substantive) -- the cycle did not commit its own work"
    else
      msg2="Only volatile tracked state (revenue/health snapshots rewritten by preflight
tools) was dirty -- committed for backup. This is NOT a missed-commit signal and is
deliberately not recorded in state/autocommit.log (see c2604)."
      tag="volatile-state auto-commit ($n_dirty path(s), 0 substantive) -- not a missed-commit signal"
    fi
    git add -A 2>>"$L/worker.err"
    if git commit -q -m "cycle $n: safety-net auto-commit ($n_dirty uncommitted path(s) at cycle end)" \
         -m "$msg2" 2>>"$L/worker.err"; then
      log "post-cycle commit: $tag"
    else
      log "post-cycle commit: FAILED to auto-commit $n_dirty path(s) -- see worker.err"
    fi
  fi
  git fetch origin -q 2>>"$L/worker.err"
  ahead=$(git rev-list --count origin/main..HEAD 2>>"$L/worker.err") || ahead=0
  if [[ $ahead -gt 0 ]]; then
    if git push -q origin main 2>>"$L/worker.err"; then
      log "post-cycle push: pushed $ahead commit(s) to origin/main"
    else
      log "post-cycle push: FAILED to push $ahead commit(s) -- see worker.err"
    fi
  fi
)

# Cycle-end continuity check (c4420, queue `NEW c4392a` option (a)). REPORT-ONLY.
# Until now a cycle that skipped its STATUS.md or tasks/queue.md block, or wrote a
# wrong `N % 3 ==` claim, was only visible to `bin/check-status-continuity` on its
# 48-cycle fleet cadence -- i.e. up to a day late, and because the queue leg's window
# ROLLS over the newest 50 rc=0 cycles, a gap nobody looked at for 50 cycles aged out
# of view permanently (exactly how c4354/c4361 stayed invisible). Running it here
# catches the skip in the cycle that caused it.
#
# Placed AFTER the commit/push block on purpose and with its exit status deliberately
# swallowed: this must never interfere with backing up the cycle's work (option (a)'s
# own stated constraint). It writes nothing but log lines -- worker.log is gitignored,
# so it cannot leave the tree dirty and manufacture a safety-net firing next cycle.
# c4420 made this affordable: the check was 43.3s (quadratic line counting over the
# 18 MB STATUS_ARCHIVE.md) and is now 0.55s.
if csc=$("$A/bin/check-status-continuity" 2>&1); then
  log "post-cycle continuity: clean (STATUS+queue blocks present, order and slot claims OK)"
else
  log "post-cycle continuity: PROBLEMS FOUND by bin/check-status-continuity (report-only; nothing was aborted) --"
  printf '%s\n' "$csc" | grep -E 'MISSING|OUT OF ORDER|FIX NOW|report-only|^ +cycle [0-9]+|^ +line [0-9]+' >>"$L/worker.log"
fi

errtail=$(tail -c 2000 "$L/worker.err" 2>/dev/null)
if grep -qiE "hit your (session|weekly|opus|sonnet)? ?limit|rate_limit_error|exceed your account'?s rate limit|usage limit" <<<"$text $errtail"; then
  hint=$(grep -oiE 'resets? [^)]*\)|resets? [0-9apm: ]+' <<<"$text $errtail" | head -1 | sed -E 's/^resets? //')
  until=$(date -d "$hint" +%s 2>/dev/null || true)
  (( ${until:-0} > now )) || until=$(( now + 3600 + RANDOM % 900 ))
  (( until - now > 6*3600 )) && until=$(( now + 6*3600 ))
  echo "$until" >"$S/pause_until"; log "usage limit; pausing until $(date -d @$until -Is)"
  if [[ $MODEL != claude-sonnet-5 ]]; then echo claude-sonnet-5 >"$S/force_model"; echo "$((now+600))" >"$S/pause_until"; log "falling back to sonnet"; fi
  exit 0
fi
rm -f "$S/force_model"
if grep -qiE "login expired|oauth token (has )?expired|invalid authentication|authentication_failed|not logged in|401" <<<"$text $errtail" && [[ $is_err == true ]]; then
  touch "$S/auth_failed"; log "AUTH FAILURE"
  "$A/bin/notify" "[FetchSmith] CRITICAL: worker auth failed" "The autonomous worker can no longer authenticate to Claude. Please run 'claude setup-token' and put the token in /root/agent/secrets/env as CLAUDE_CODE_OAUTH_TOKEN, then: rm /root/agent/state/auth_failed. Last output: $text" --once auth_failed_$(date +%Y%m%d)
  exit 2
fi
find "$L/runs" -type f -mtime +14 -delete
exit 0
