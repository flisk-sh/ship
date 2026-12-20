#!/usr/bin/env bash
# Checks ship from the outside, like a visitor: no login, no secrets (ADR 0017).
#   static  the test site loads, and ship's own page loads
#   full    also: the sleeping hackathon-starter wakes when visited, then signup and saving a profile work
# Writes what failed to canary-report.md and exits 1 if anything did.
set -u
MODE=${1:-static}
SHIP=${CANARY_SHIP:-https://ship.flisk.si}
SITE=${CANARY_SITE:-https://ship-path-hello-odykyi.app.flisk.si}
APP=${CANARY_APP:-https://hackathon-starter-flisk-sh.app.flisk.si}
WAKE_TRIES=${CANARY_WAKE_TRIES:-90}   # 15 seconds each
REPORT=${CANARY_REPORT:-canary-report.md}
: > "$REPORT"
FAILED=0
bad() { FAILED=1; echo "- $1" >> "$REPORT"; echo "FAIL: $1"; }
ok() { echo "ok: $1"; }
code() { curl -s -o "${2:-/dev/null}" -w '%{http_code}' --max-time 40 "${@:3}" "$1"; }

[[ "$(code "$SHIP/")" = 200 ]] && ok "ship page" || bad "$SHIP/ did not answer 200"
c=$(code "$SITE/" /tmp/canary-site.html)
if [[ "$c" = 200 ]] && grep -q '<title>hello' /tmp/canary-site.html; then ok "static test site"; else bad "$SITE/ answered $c, or is not the hello page"; fi

if [[ "$MODE" = full ]]; then
  # A visit that looks like a person opening the page wakes a sleeping app (ADR 0014).
  c=000
  for _ in $(seq 1 "$WAKE_TRIES"); do
    c=$(code "$APP/" /dev/null -H 'sec-fetch-mode: navigate')
    [[ "$c" = 200 ]] && break
    sleep 15
  done
  if [[ "$c" != 200 ]]; then
    bad "$APP did not wake: last answer $c after $((WAKE_TRIES * 15 / 60)) minutes"
  else
    ok "app is up"
    J=$(mktemp)
    token() { curl -s --max-time 40 -b "$J" -c "$J" "$1" | grep -o 'name="_csrf" value="[^"]*"' | head -1 | sed 's/.*value="//;s/"//'; }
    email="canary$RANDOM$RANDOM@example.com"
    t=$(token "$APP/signup")
    s=$(curl -s -b "$J" -c "$J" --max-time 60 -o /dev/null -w '%{http_code}' --data-urlencode "_csrf=$t" --data-urlencode "email=$email" --data-urlencode "password=Canary-check-12345" --data-urlencode "confirmPassword=Canary-check-12345" "$APP/signup")
    t=$(token "$APP/account")
    p=$(curl -s -b "$J" -c "$J" --max-time 60 -o /dev/null -w '%{http_code}' --data-urlencode "_csrf=$t" --data-urlencode "email=$email" --data-urlencode "name=Canary Check" --data-urlencode "gender=other" --data-urlencode "location=Test" "$APP/account/profile")
    n=$(curl -s -b "$J" --max-time 40 "$APP/account" | grep -c 'value="Canary Check"')
    if [[ "$s" = 302 ]] && [[ "$p" = 302 ]] && [[ "$n" -ge 1 ]]; then ok "signup and profile save"; else bad "$APP signup answered $s, profile save $p, saved name found $n times"; fi
    rm -f "$J"
  fi
fi

[[ "$FAILED" = 0 ]] && echo "all checks passed"
exit "$FAILED"
