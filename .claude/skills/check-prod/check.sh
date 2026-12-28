#!/usr/bin/env bash
# Read-only probe of the deployed app. Exit 1 if anything is down.
API="${API_URL:-https://cheguia-api.onrender.com}"
WEB="${WEB_URL:-https://cheguia-web.onrender.com}"
fail=0

check() { # name, accepted status, curl args...
  local name="$1" want="$2" got; shift 2
  got=$(curl -s -o /dev/null -m 90 -w '%{http_code} in %{time_total}s' "$@")
  if [ "${got%% *}" = "$want" ]; then echo "OK    $name: $got"
  else echo "FAIL  $name: $got (expected $want)"; fail=1; fi
}

check "frontend" 200 "$WEB/"
check "api process" 200 "$API/api/health/"
# A login that cannot succeed: Django has to query the users table to refuse it.
check "database (login probe)" 401 -X POST "$API/api/auth/token/" \
  -H 'Content-Type: application/json' -d '{"email":"probe@invalid.test","password":"probe"}'
check "chat requires login" 401 -X POST "$API/api/chat/" \
  -H 'Content-Type: application/json' -d '{"message":"oi"}'

echo
echo "Branches with commits that are not in main:"
git fetch --all --prune --quiet 2>/dev/null || echo "  (fetch failed; list may be stale)"
git for-each-ref --format='%(refname:short)' refs/remotes/origin | grep -vE '^origin(/HEAD|/main)?$' |
while read -r b; do
  # Skip history-only merges: they change nothing that main does not have.
  n=$(git rev-list --count --no-merges "origin/main..$b")
  [ "$n" -gt 0 ] && echo "  $b: $n commit(s), last $(git log -1 --format='%cs %s' "$b")"
done
exit $fail
