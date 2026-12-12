#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

mode="${1:-start}"
if [[ "$mode" != "start" && "$mode" != "--check" ]]; then
  echo "usage: bash scripts/local-qualification.sh [--check]"
  exit 2
fi

die() {
  echo "FAIL $1" >&2
  exit 1
}

# Mask every key declared in local dotenv files before Next can load one. Values
# are never printed, copied, or passed to the application process.
mask_dotenv_keys() {
  local file line key
  shopt -s nullglob
  for file in .env*; do
    [[ -f "$file" ]] || continue
    while IFS= read -r line || [[ -n "$line" ]]; do
      if [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*= ]]; then
        key="${BASH_REMATCH[2]}"
        case "$key" in
          PATH|HOME|PWD|SHELL|TERM|LANG|TMPDIR|CI|BASHOPTS|SHELLOPTS|UID|EUID|PPID) continue ;;
        esac
        export "$key="
      fi
    done < "$file"
  done
  shopt -u nullglob
  while IFS= read -r key; do
    if [[ "$key" =~ ^(NEXT_PUBLIC_)?(SUPABASE|UPSTASH|CLOUDFLARE|R2_|RESEND|STRIPE|RAZORPAY|PAYPAL|QSTASH|SENTRY|TURNSTILE|CRON_SECRET|MONGODB_|AWS_) ]]; then
      export "$key="
    fi
  done < <(compgen -e)
}

mask_dotenv_keys
unset NODE_OPTIONS NODE_PATH BASH_ENV ENV || true
unset MONGO_MIGRATION_TARGET STAGING_MONGO_DB STAGING_MONGO_ROOT_USER STAGING_MONGO_ROOT_PASSWORD \
  STAGING_MONGO_APP_USER STAGING_MONGO_APP_PASSWORD STAGING_MONGO_APP_URI \
  STAGING_MONGO_MIGRATOR_USER STAGING_MONGO_MIGRATOR_PASSWORD STAGING_MONGO_MIGRATOR_URI \
  STAGING_READINESS_TOKEN || true

runtime_prefix=()
if command -v mise >/dev/null 2>&1 && MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- node --version >/dev/null 2>&1; then
  runtime_prefix=(env MISE_AUTO_INSTALL=0 mise exec node@22.18.0 --)
fi

command -v node >/dev/null 2>&1 || die "Node.js is missing. Install Node.js 22.18.0 or newer on Node 22."
command -v pnpm >/dev/null 2>&1 || die "pnpm is missing. Install the package manager pinned by package.json."
node_version="$("${runtime_prefix[@]}" node --version)"
if [[ ! "$node_version" =~ ^v22\.([0-9]+)\.([0-9]+)$ ]] || (( BASH_REMATCH[1] < 18 )); then
  die "Node.js 22.18.0 or newer on the Node 22 line is required; select the repository runtime and retry."
fi
pnpm_version="$("${runtime_prefix[@]}" pnpm --version)"
expected_pnpm="$("${runtime_prefix[@]}" node -e 'process.stdout.write(require("./package.json").packageManager?.replace(/^pnpm@/, "") ?? "")')"
[[ "$pnpm_version" == "$expected_pnpm" ]] || die "pnpm does not match the packageManager pin in package.json."

export NODE_ENV=development
export VERCEL_ENV=development
export NITISARA_LOCAL_STAGING=1
export NITISARA_CATALOG_FIXTURES=1
export PROJECT_SLUG=nitisara
export MONGODB_DB=nitisara-staging
export MONGODB_URI="mongodb://nitisara_staging_app:qualification-check@127.0.0.1:27128/nitisara-staging?authSource=nitisara-staging&replicaSet=rs0"
export NEXT_PUBLIC_SITE_URL="http://127.0.0.1:3000"
export NEXT_TELEMETRY_DISABLED=1
export BILLING_MODE=sandbox

"${runtime_prefix[@]}" node - <<'NODE'
const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL);
const mongo = new URL(process.env.MONGODB_URI);
if (origin.origin !== "http://127.0.0.1:3000" || mongo.hostname !== "127.0.0.1" || mongo.port !== "27128"
  || mongo.pathname !== "/nitisara-staging" || mongo.username !== "nitisara_staging_app"
  || mongo.searchParams.get("authSource") !== "nitisara-staging" || mongo.searchParams.get("replicaSet") !== "rs0"
  || process.env.MONGODB_DB !== "nitisara-staging") {
  process.stderr.write("FAIL local-only configuration validation\n");
  process.exit(1);
}
const providerKeys = Object.keys(process.env).filter((key) => /(?:SUPABASE|UPSTASH|CLOUDFLARE|R2_|RESEND|STRIPE|RAZORPAY|PAYPAL|QSTASH|SENTRY|TURNSTILE|CRON_SECRET)/i.test(key) && process.env[key]);
if (providerKeys.length) {
  process.stderr.write("FAIL external provider configuration is enabled\n");
  process.exit(1);
}
process.stdout.write("PASS config: local MongoDB, loopback origin, external provider values disabled\n");
NODE

echo "PASS runtime: Node ${node_version#v}; pnpm ${pnpm_version}"
if [[ "$mode" == "--check" ]]; then
  echo "PASS dependencies: local startup checks completed; Docker services were not started"
  exit 0
fi

export NITISARA_READINESS_TOKEN="$("${runtime_prefix[@]}" node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')"
[[ ${#NITISARA_READINESS_TOKEN} -eq 43 ]] || die "Could not generate an ephemeral readiness token."

command -v docker >/dev/null 2>&1 || die "Docker is required to start the isolated MongoDB replica set."
command -v setsid >/dev/null 2>&1 || die "setsid is required for reliable application shutdown."
docker info >/dev/null 2>&1 || die "Docker daemon is unavailable."
docker image inspect mongo:8.0 >/dev/null 2>&1 || die "mongo:8.0 is not cached locally; this script does not pull images."

[[ -x node_modules/.bin/next ]] || {
  die "Next.js is missing from the existing node_modules install; restore the local dependency tree before retrying. This script does not install packages."
}

assert_port_free() {
  local port="$1"
  "${runtime_prefix[@]}" node - "$port" <<'NODE'
const net = require("node:net");
const port = Number(process.argv[2]);
const server = net.createServer();
server.once("error", () => process.exit(1));
server.listen({ host: "127.0.0.1", port }, () => server.close(() => process.exit(0)));
NODE
}
assert_port_free 27128 || die "127.0.0.1:27128 is in use; stop that process or use the isolated qualification target."
assert_port_free 3000 || die "127.0.0.1:3000 is in use; stop that process or change the local app port."

task_run_id="$("${runtime_prefix[@]}" node -e 'process.stdout.write(require("node:crypto").randomBytes(12).toString("hex"))')"
mongo_name="nitisara-local-qualification-${task_run_id}"
mongo_started=0
key_volume=""
key_volume_created=0
app_pid=""
tail_pid=""
tmp_dir=""
log_file=""
root_user="nitisara_staging_root"
app_user="nitisara_staging_app"
migrator_user="nitisara_staging_migrator"
staging_database="nitisara-staging"
root_password=""
app_password=""
migrator_password=""

cleanup() {
  local status=$?
  trap - EXIT INT TERM
  set +e
  if [[ -n "$app_pid" ]]; then
    kill -TERM -- "-$app_pid" 2>/dev/null
    wait "$app_pid" 2>/dev/null
  fi
  if [[ -n "$tail_pid" ]]; then kill "$tail_pid" 2>/dev/null; fi
  if (( mongo_started )); then docker stop "$mongo_name" >/dev/null 2>&1; fi
  if (( key_volume_created )); then
    local labels
    labels="$(docker volume inspect --format '{{ index .Labels "codex.task" }}:{{ index .Labels "codex.run" }}' "$key_volume" 2>/dev/null || true)"
    if [[ "$labels" == "nitisara-local-qualification:${task_run_id}" ]]; then
      docker volume rm "$key_volume" >/dev/null 2>&1
    fi
  fi
  if [[ -n "$tmp_dir" ]]; then rm -rf -- "$tmp_dir"; fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

tmp_dir="$(mktemp -d)"
log_file="$tmp_dir/app.log"
root_password="$("${runtime_prefix[@]}" node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
app_password="$("${runtime_prefix[@]}" node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
migrator_password="$("${runtime_prefix[@]}" node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"

key_volume="$(docker volume create \
  --label "codex.task=nitisara-local-qualification" \
  --label "codex.run=${task_run_id}")"
[[ -n "$key_volume" ]] || die "Could not create an isolated MongoDB keyfile volume."
key_volume_created=1
docker run --pull=never --rm --volume "$key_volume:/run/mongo-key" --entrypoint /bin/bash mongo:8.0 \
  -c 'umask 077; openssl rand -base64 756 > /run/mongo-key/keyfile; chown 999:999 /run/mongo-key/keyfile; chmod 400 /run/mongo-key/keyfile' >/dev/null

docker run --pull=never --detach --rm --name "$mongo_name" --network host --memory=1536m --cpus=2 \
  --env MONGO_INITDB_ROOT_USERNAME="$root_user" \
  --env MONGO_INITDB_ROOT_PASSWORD="$root_password" \
  --env MONGO_INITDB_DATABASE="$staging_database" \
  --env STAGING_MONGO_DB="$staging_database" \
  --env STAGING_MONGO_APP_USER="$app_user" \
  --env STAGING_MONGO_APP_PASSWORD="$app_password" \
  --env STAGING_MONGO_MIGRATOR_USER="$migrator_user" \
  --env STAGING_MONGO_MIGRATOR_PASSWORD="$migrator_password" \
  --mount "type=bind,source=$root/docker/staging/mongo-users.js,target=/docker-entrypoint-initdb.d/10-mongo-users.js,readonly" \
  --volume "$key_volume:/run/mongo-key:ro" \
  --tmpfs /data/db:rw,noexec,nosuid,size=768m,uid=999,gid=999,mode=0700 \
  --tmpfs /data/configdb:rw,noexec,nosuid,size=64m,uid=999,gid=999,mode=0700 \
  mongo:8.0 mongod --dbpath /data/db --replSet rs0 --bind_ip 127.0.0.1 --port 27128 --auth \
    --keyFile /run/mongo-key/keyfile --wiredTigerCacheSizeGB 0.4 >/dev/null
mongo_started=1

mongo_ready=0
for _ in $(seq 1 45); do
  if docker exec "$mongo_name" mongosh --quiet --host 127.0.0.1:27128 --username "$root_user" \
    --password "$root_password" --authenticationDatabase admin --eval 'db.adminCommand({ping:1}).ok' >/dev/null 2>&1; then
    mongo_ready=1
    break
  fi
  sleep 1
done
(( mongo_ready )) || die "MongoDB did not become ready; inspect Docker health and image availability."

docker exec "$mongo_name" mongosh --quiet --host 127.0.0.1:27128 --username "$root_user" \
  --password "$root_password" --authenticationDatabase admin \
  --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27128"}]})' >/dev/null
replica_ready=0
for _ in $(seq 1 30); do
  if docker exec "$mongo_name" mongosh --quiet --host 127.0.0.1:27128 --username "$root_user" \
    --password "$root_password" --authenticationDatabase admin \
    --eval 'if(rs.status().myState!==1)quit(1)' >/dev/null 2>&1; then
    replica_ready=1
    break
  fi
  sleep 1
done
(( replica_ready )) || die "MongoDB replica set did not elect a primary."
staging_app_uri="mongodb://${app_user}:${app_password}@127.0.0.1:27128/${staging_database}?authSource=${staging_database}&replicaSet=rs0"
export MONGODB_URI="$staging_app_uri"
export MONGODB_DB="$staging_database"
staging_migrator_uri="mongodb://${migrator_user}:${migrator_password}@127.0.0.1:27128/${staging_database}?authSource=${staging_database}&replicaSet=rs0"
echo "PASS MongoDB: authenticated disposable replica set ready at 127.0.0.1:27128 (RAM-backed; no backup or production data)."

env -u MONGODB_URI -u MONGODB_DB \
  MONGO_MIGRATION_TARGET=local-staging \
  STAGING_MONGO_MIGRATOR_URI="$staging_migrator_uri" \
  STAGING_MONGO_DB="$staging_database" \
  "${runtime_prefix[@]}" pnpm mongo:migrate
echo "INFO product-release seeding skipped; explicitly marked local catalogue fixtures are used and legal sign-off gates remain intact."

setsid "${runtime_prefix[@]}" pnpm dev --hostname 127.0.0.1 --port 3000 >"$log_file" 2>&1 &
app_pid=$!

app_ready=0
for _ in $(seq 1 90); do
  if ! kill -0 "$app_pid" 2>/dev/null; then break; fi
  if "${runtime_prefix[@]}" node - <<'NODE' >/dev/null 2>&1
fetch("http://127.0.0.1:3000/api/health", { signal: AbortSignal.timeout(1000) })
  .then(async (response) => {
    const body = await response.json();
    if (!response.ok || body.ok !== true || body.service !== "nitisara") process.exit(1);
  })
  .catch(() => process.exit(1));
NODE
  then
    app_ready=1
    break
  fi
  sleep 1
done
if (( ! app_ready )); then
  tail -n 60 "$log_file" >&2 || true
  die "Next.js did not become ready on the loopback origin."
fi

"${runtime_prefix[@]}" node --input-type=module - <<'NODE'
const pages = ["/", "/contracts", "/pricing", "/faq", "/how-it-works", "/contracts/service-level-agreement", "/sitemap.xml", "/robots.txt"];
let failed = false;
for (const path of pages) {
  const start = performance.now();
  try {
    const response = await fetch(`http://127.0.0.1:3000${path}`, { signal: AbortSignal.timeout(90_000) });
    const body = await response.text();
    const unavailable = /temporarily unavailable|catalogue unavailable|product content unavailable/i.test(body);
    const ok = response.status === 200 && !unavailable;
    process.stdout.write(`${ok ? "PASS" : "FAIL"} route ${path}: ${response.status}, ${Math.round(performance.now() - start)} ms, ${Buffer.byteLength(body)} bytes\n`);
    if (!ok) failed = true;
  } catch (error) {
    process.stdout.write(`FAIL route ${path}: ${error instanceof Error ? error.name : "request error"}\n`);
    failed = true;
  }
}

const headers = { "content-type": "application/json", origin: "http://127.0.0.1:3000", "sec-fetch-site": "same-origin" };
const graphql = await fetch("http://127.0.0.1:3000/api/graphql", { method: "POST", headers, body: JSON.stringify({ query: "{ service { name version } }" }) });
const graphqlBody = await graphql.json();
const graphqlOk = graphql.status === 200 && graphqlBody.data?.service?.name === "nitisara" && graphqlBody.data?.service?.version === "v1";
process.stdout.write(`${graphqlOk ? "PASS" : "FAIL"} API GraphQL status: ${graphql.status}\n`);
if (!graphqlOk) failed = true;

const quote = await fetch("http://127.0.0.1:3000/api/v1/billing/quote", { method: "POST", headers, body: JSON.stringify({ cycle: "monthly", code: "" }) });
const quoteBody = await quote.json();
const quoteOk = quote.status === 200 && quoteBody.stored === false;
process.stdout.write(`${quoteOk ? "PASS" : "FAIL"} API billing quote: ${quote.status}, local catalogue fallback\n`);
if (!quoteOk) failed = true;

const auth = await fetch("http://127.0.0.1:3000/api/v1/contracts", { headers });
const authBody = await auth.json();
const authOk = auth.status === 503 && authBody.error === "auth_unavailable";
process.stdout.write(`${authOk ? "PASS" : "FAIL"} API owner gate: ${auth.status}, isolated Supabase auth intentionally absent\n`);
if (!authOk) failed = true;

const intake = {
  preChat: { role: "provider", userName: "Northstar Studio", otherName: "Example Retail Pvt Ltd" },
  answers: {
    user_city: { raw: "Pune", method: "typed" }, service_description: { raw: "Provide 12 social media posts and 4 reels each month", method: "typed" },
    exclusions: { raw: "Advertising spend", method: "typed" }, onsite: { raw: "online", method: "chip" }, fee_amount: { raw: "75000", method: "typed" },
    fee_unit: { raw: "month", method: "chip" }, payment_days: { raw: "30 days", method: "chip" }, initial_term_months: { raw: "12 months", method: "chip" },
    termination_notice_days: { raw: "60 days", method: "chip" },
  },
  category: "agency", customerType: "none", quickTaps: { P1: "proprietorship", P3: "no", P9b: false, D1: ["none"], P7: false },
  standardTerms: { billing: "Monthly, after each month", courtCity: "Pune", support: "Email and phone" },
  draftTerms: { serviceHours: "24 hours a day, every day" }, milestonesPerYear: null, confirmedScope: true, acceptedStandards: true,
};
const pdfStart = performance.now();
const preview = await fetch("http://127.0.0.1:3000/api/v1/sla-intake", { method: "POST", headers, body: JSON.stringify(intake) });
const previewBody = await preview.json();
const pdf = typeof previewBody.draftPdfBase64 === "string" ? Buffer.from(previewBody.draftPdfBase64, "base64") : Buffer.alloc(0);
const pdfOk = preview.status === 200 && pdf.subarray(0, 8).toString("latin1") === "%PDF-1.4" && pdf.byteLength > 0;
process.stdout.write(`${pdfOk ? "PASS" : "FAIL"} PDF worker preview: ${preview.status}, ${Math.round(performance.now() - pdfStart)} ms, ${pdf.byteLength} bytes; answers are transient\n`);
if (!pdfOk) failed = true;

const { MongoClient } = await import("mongodb");
const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();
const contracts = await client.db(process.env.MONGODB_DB).collection("contracts").countDocuments();
await client.close();
const persistenceOk = contracts === 0;
process.stdout.write(`${persistenceOk ? "PASS" : "FAIL"} local data isolation: generated preview did not persist a contract\n`);
if (!persistenceOk) failed = true;
if (failed) process.exitCode = 1;
NODE

if rg -n 'MaxListenersExceededWarning|MODULE_TYPELESS_PACKAGE_JSON' "$log_file" >/dev/null; then
  tail -n 80 "$log_file" >&2
  die "Runtime emitted a known listener or worker-module warning."
fi

echo "PASS readiness: local Nitisara is available at http://127.0.0.1:3000."
echo "INFO Redis/Upstash, Supabase, R2, email, payments, QStash and Sentry are disabled; no provider credentials were loaded."
echo "INFO PDF workers are spawned by the verified local preview request; no separate worker or cron consumer is configured in this repository."
echo "INFO Press Ctrl+C to stop Next.js and remove the RAM-backed MongoDB container."
tail -n +1 -F "$log_file" &
tail_pid=$!
wait "$app_pid"
