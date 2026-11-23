#!/usr/bin/env bash
# Final check: Node unit and edge tests, Vitest stress and load, the email script refusal, and Go tests.
# npm test already runs Vitest. perf runs Vitest alone and is not part of all.
# The email step unsets send configuration and passes no flags, so it exits before the network.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

mode="${1:-all}"

run_node() {
  echo "node unit, edge, stress, and load tests"
  npm test
}

run_perf() {
  echo "vitest stress and load"
  npm run test:perf
}

run_email() {
  echo "email script refuses before any send"
  local email_output email_status
  set +e
  email_output="$(env -u RESEND_FROM -u RESEND_API_KEY -u RESEND_TEMPLATE_ID -u NEXT_PUBLIC_SITE_URL npx --no-install tsx scripts/send-email.ts 2>&1)"
  email_status=$?
  set -e
  printf '%s\n' "$email_output"
  if [ "$email_status" -ne 1 ]; then
    echo "email script exit ${email_status}, expected 1"
    exit 1
  fi
  case "$email_output" in
    *"Missing flags: --to, --subject, --eyebrow, --title, --message"*) ;;
    *)
      echo "email script did not report missing flags"
      exit 1
      ;;
  esac
  case "$email_output" in
    *"Missing env: RESEND_FROM, RESEND_API_KEY, RESEND_TEMPLATE_ID, NEXT_PUBLIC_SITE_URL"*) ;;
    *)
      echo "email script did not report missing env"
      exit 1
      ;;
  esac
  case "$email_output" in
    *queued*)
      echo "email script must not report a queued send"
      exit 1
      ;;
  esac
}

run_go() {
  if ! command -v go >/dev/null 2>&1; then
    echo "go is not on PATH"
    exit 1
  fi
  echo "go library and tests"
  go test ./services/go/... ./tests/go/...
}

case "$mode" in
  all)
    run_node
    run_email
    run_go
    ;;
  node) run_node ;;
  email) run_email ;;
  go) run_go ;;
  perf) run_perf ;;
  *)
    echo "usage: bash scripts/final-check.sh [all|node|email|go|perf]"
    exit 2
    ;;
esac

echo "FINAL_CHECK_OK"
