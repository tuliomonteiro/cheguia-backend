#!/usr/bin/env bash
# Read-only probe of the deployed app. Exit 1 if anything is down.
API="${API_URL:-https://cheguia-api.onrender.com}"
WEB="${WEB_URL:-https://cheguia-web.onrender.com}"
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT

check() { # order, name, accepted status, curl args...
  local n="$1" name="$2" want="$3" got; shift 3
  got=$(curl -s -o /dev/null -m 60 -w '%{http_code} in %{time_total}s' "$@")
  if [ "${got%% *}" = "$want" ]; then echo "OK    $name: $got" >"$out/$n"
  else echo "FAIL  $name: $got (expected $want)" >"$out/$n"; fi
}

# In parallel, so a dead API costs one timeout instead of three.
check 1 "frontend" 200 "$WEB/" &
check 2 "api process" 200 "$API/api/health/" &
# A login that cannot succeed: Django has to query the users table to refuse it.
check 3 "database (login probe)" 401 -X POST "$API/api/auth/token/" \
  -H 'Content-Type: application/json' -d '{"email":"probe@invalid.test","password":"probe"}' &
check 4 "chat requires login" 401 -X POST "$API/api/chat/" \
  -H 'Content-Type: application/json' -d '{"message":"oi"}' &
wait
cat "$out"/*

echo
echo "Branches with commits that are not in main:"
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  echo "  NOT CHECKED: shallow clone. Run: git fetch --unshallow origin main"
else
  # Explicit refspec: a single-branch clone would otherwise fetch only main.
  git fetch --prune --quiet origin '+refs/heads/*:refs/remotes/origin/*' ||
    echo "  (fetch failed; list may be stale)"
  git for-each-ref --format='%(refname:short)' refs/remotes/origin |
  grep -vE '^origin(/HEAD|/main)?$' |
  while read -r b; do
    # Skip history-only merges: they change nothing that main does not have.
    n=$(git rev-list --count --no-merges "origin/main..$b")
    [ "$n" -gt 0 ] && echo "  $b: $n commit(s), last $(git log -1 --format='%cs %s' "$b")"
  done
fi
! grep -q '^FAIL' "$out"/*
