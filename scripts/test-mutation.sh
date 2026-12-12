#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

runtime_prefix=()
if command -v mise >/dev/null 2>&1 && MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- node --version >/dev/null 2>&1; then
  runtime_prefix=(env MISE_AUTO_INSTALL=0 mise exec node@22.18.0 --)
fi

node_version="$("${runtime_prefix[@]}" node --version)"
if [[ ! "$node_version" =~ ^v22\.([0-9]+)\.([0-9]+)$ ]] || (( BASH_REMATCH[1] < 18 )); then
  echo "Node.js 22.18.0 or newer on the Node 22 line is required; select the repository runtime and retry." >&2
  exit 1
fi

expected_pnpm="$("${runtime_prefix[@]}" node -e 'process.stdout.write(require("./package.json").packageManager?.replace(/^pnpm@/, "") ?? "")')"
actual_pnpm="$("${runtime_prefix[@]}" pnpm --version)"
if [[ "$actual_pnpm" != "$expected_pnpm" ]]; then
  echo "pnpm does not match the packageManager pin in package.json." >&2
  exit 1
fi

exec "${runtime_prefix[@]}" node --experimental-require-module ./node_modules/@stryker-mutator/core/bin/stryker.js run
