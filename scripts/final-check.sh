#!/usr/bin/env bash
# Final check: Node unit and edge tests, Vitest stress and load, the email script refusal, and Go tests.
# pnpm test already runs Vitest. perf runs Vitest alone and is not part of all.
# The email step unsets send configuration and passes no flags, so it exits before the network.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

runtime_prefix=()
if command -v mise >/dev/null 2>&1 && MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- node --version >/dev/null 2>&1; then
  runtime_prefix=(env MISE_AUTO_INSTALL=0 mise exec node@22.18.0 --)
fi
pnpm_cmd=("${runtime_prefix[@]}" pnpm)
node_version="$("${runtime_prefix[@]}" node --version)"
if [[ ! "$node_version" =~ ^v22\.([0-9]+)\.([0-9]+)$ ]] || (( BASH_REMATCH[1] < 18 )); then
  echo "Node.js 22.18.0 or newer on the Node 22 line is required; select the repository runtime and retry." >&2
  exit 1
fi
expected_pnpm="$("${runtime_prefix[@]}" node -e 'process.stdout.write(require("./package.json").packageManager?.replace(/^pnpm@/, "") ?? "")')"
actual_pnpm="$("${pnpm_cmd[@]}" --version)"
if [[ "$actual_pnpm" != "$expected_pnpm" ]]; then
  echo "pnpm does not match the packageManager pin in package.json." >&2
  exit 1
fi
echo "runtime: Node ${node_version#v}; pnpm ${actual_pnpm}"

mode="${1:-all}"

run_node() {
  echo "node unit, edge, stress, and load tests"
  "${pnpm_cmd[@]}" test
}

run_perf() {
  echo "vitest stress and load"
  "${pnpm_cmd[@]}" test:perf
}

run_email() {
  echo "email script refuses before any send"
  local email_output email_status
  set +e
  email_output="$(env -u RESEND_FROM -u RESEND_API_KEY -u RESEND_TEMPLATE_ID -u NEXT_PUBLIC_SITE_URL "${pnpm_cmd[@]}" exec tsx scripts/send-email.ts 2>&1)"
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
