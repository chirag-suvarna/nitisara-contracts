#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

mode="${1:-start}"
die() { printf 'FAIL %s\n' "$1" >&2; exit 1; }
restore_target=""
restore_started=0

runtime_prefix=()
if command -v mise >/dev/null 2>&1 && MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- node --version >/dev/null 2>&1; then
  runtime_prefix=(env MISE_AUTO_INSTALL=0 mise exec node@22.18.0 --)
fi
node_cmd=("${runtime_prefix[@]}" node)
pnpm_cmd=("${runtime_prefix[@]}" pnpm)

compose() {
  docker compose --project-name nitisara-staging --env-file .staging/staging.env -f compose.yaml "$@"
}

check_tools() {
  command -v docker >/dev/null 2>&1 || die "Docker is required for persistent staging."
  docker info >/dev/null 2>&1 || die "Docker daemon is unavailable."
  command -v pnpm >/dev/null 2>&1 || die "pnpm is required."
  local version expected
  version="$("${node_cmd[@]}" --version)"
  [[ "$version" =~ ^v22\.([0-9]+)\.([0-9]+)$ ]] || die "Node.js 22 is required; select the repository runtime."
  (( BASH_REMATCH[1] > 18 || BASH_REMATCH[1] == 18 && BASH_REMATCH[2] >= 0 )) || die "Node.js 22.18.0 or newer is required."
  expected="$("${node_cmd[@]}" -e 'process.stdout.write(require("./package.json").packageManager?.replace(/^pnpm@/, "") ?? "")')"
  [[ "$("${pnpm_cmd[@]}" --version)" == "$expected" ]] || die "pnpm does not match the packageManager pin."
  [[ -x node_modules/.bin/tsx ]] || die "Repository-local tsx is missing from node_modules; restore the existing dependency tree. This script does not install packages."
  "${pnpm_cmd[@]}" exec tsx scripts/staging-config.ts check >/dev/null
  compose config --quiet
}

assert_port_free() {
  "${node_cmd[@]}" - "$1" <<'NODE'
const net = require("node:net");
const port = Number(process.argv[2]);
const server = net.createServer();
server.once("error", () => process.exit(1));
server.listen({ host: "127.0.0.1", port }, () => server.close(() => process.exit(0)));
NODE
}

require_local_image() {
  local image="$1"
  docker image inspect "$image" >/dev/null 2>&1 || die "Required Docker image $image is not cached locally; this operation will not pull images."
}

verify_restore_target() {
  local actual_image actual_image_id expected_image_id network_mode mounts
  actual_image="$(docker inspect --format '{{.Config.Image}}' "$restore_target")" || die "Could not verify the isolated restore container image."
  actual_image_id="$(docker inspect --format '{{.Image}}' "$restore_target")" || die "Could not verify the isolated restore container image ID."
  expected_image_id="$(docker image inspect --format '{{.Id}}' "$restore_image")" || die "Could not resolve the cached restore image ID."
  network_mode="$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$restore_target")" || die "Could not verify the isolated restore container network."
  mounts="$(docker inspect --format '{{range .Mounts}}{{printf \"%s:%s:%t\\n\" .Type .Destination .RW}}{{end}}' "$restore_target")" || die "Could not verify the isolated restore container mounts."

  [[ "$actual_image" == "$restore_image" ]] || die "Restore target image identity did not match the pinned local image."
  [[ -n "$expected_image_id" && "$actual_image_id" == "$expected_image_id" ]] || die "Restore target image ID did not match the cached pinned image."
  [[ "$network_mode" == "host" ]] || die "Restore target network is not the expected local host network."
  [[ "$(grep -Fxc -- 'tmpfs:/data/db:true' <<<"$mounts")" == 1 \
    && "$(grep -Fxc -- 'tmpfs:/data/configdb:true' <<<"$mounts")" == 1 \
    && "$(grep -Fxc -- 'bind:/staging-backups:false' <<<"$mounts")" == 1 \
    && "$(grep -Fxc -- 'bind:/staging/restore-verify.js:false' <<<"$mounts")" == 1 ]] || die "Restore target mounts are not the expected temporary/read-only set."
  local -a mount_rows=()
  mapfile -t mount_rows <<<"$mounts"
  ((${#mount_rows[@]} == 4)) || die "Restore target has unexpected mounts; refusing to restore."

  docker exec "$restore_target" mongosh --quiet --host 127.0.0.1 --port 27129 --eval '
const hello = db.hello();
const options = db.adminCommand({ getCmdLineOpts: 1 });
const parsed = options.ok === 1 ? options.parsed : null;
const destination = db.getSiblingDB("nitisara-staging-restore");
if (hello.setName !== "restore0" || hello.me !== "127.0.0.1:27129"
  || parsed?.net?.bindIp !== "127.0.0.1" || parsed?.net?.port !== 27129
  || parsed?.storage?.dbPath !== "/data/db" || destination.getCollectionNames().length !== 0) quit(1);
' >/dev/null || die "Restore target identity or empty-destination check failed; refusing to restore."
}

start_database() {
  require_local_image "mongo:8.0@sha256:9441accde1ef1963cd2c03f8b375d0e68fd0eec1ee087fb5735a4a688023e4f4"
  compose up --pull never -d --wait mongo
  compose run --pull never --rm mongo-init
}

run_backup() {
  local stamp backup_started_at archive manifest archive_partial archive_path partial_path backup_id
  umask 077
  mkdir -p .staging/backups
  chmod 0700 .staging/backups
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  backup_started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  archive="nitisara-staging-${stamp}.archive.gz"
  manifest="nitisara-staging-${stamp}.manifest.json"
  archive_partial="${archive}.partial"
  archive_path=".staging/backups/$archive"
  partial_path=".staging/backups/$archive_partial"
  backup_id="${stamp}-$$"
  [[ ! -e ".staging/backups/$archive" ]] || die "A backup with this timestamp already exists; retry shortly."
  [[ ! -e ".staging/backups/$manifest" ]] || die "A backup manifest with this timestamp already exists; retry shortly."
  [[ ! -e "$partial_path" && ! -L "$partial_path" ]] || die "A partial backup with this timestamp already exists; preserve it for review and retry shortly."
  "${pnpm_cmd[@]}" exec tsx scripts/staging-data-manifest.ts --source ".staging/backups/$manifest"
  set -a
  # This file is generated locally with URL-safe random passwords and mode 0600.
  # shellcheck disable=SC1091
  source .staging/staging.env
  set +a
  {
    printf 'uri: "%s"\n' "$STAGING_MONGO_MIGRATOR_URI"
  } | compose exec --user "$(id -u):$(id -g)" -T mongo mongodump \
    --config /dev/stdin --archive="/staging-backups/$archive_partial" --gzip
  [[ -s "$partial_path" && -f "$partial_path" && ! -L "$partial_path" ]] || die "MongoDB staging dump did not produce a complete non-empty regular partial archive."
  chmod 0600 "$partial_path"
  mv --no-clobber -- "$partial_path" "$archive_path"
  [[ ! -e "$partial_path" && -s "$archive_path" && -f "$archive_path" && ! -L "$archive_path" ]] || die "Could not safely finalize the staging archive without overwriting an existing file."
  "${pnpm_cmd[@]}" exec tsx scripts/staging-data-manifest.ts --bind ".staging/backups/$archive" "$backup_id" "$backup_started_at"
  printf 'DUMP_COMPLETE archive=%s manifest=%s backup_id=%s; consistency=UNESTABLISHED; acceptance=NOT_VERIFIED\n' "$archive" "$manifest" "$backup_id"
}

run_restore_check() {
  local archive manifest integrity validator_bundle restore_name restored_manifest restore_image
  restore_image="mongo:8.0@sha256:9441accde1ef1963cd2c03f8b375d0e68fd0eec1ee087fb5735a4a688023e4f4"
  archive="$(find .staging/backups -maxdepth 1 -type f -name 'nitisara-staging-*.archive.gz' -printf '%T@ %f\n' | sort -nr | head -1 | cut -d' ' -f2-)"
  [[ -n "$archive" && -f ".staging/backups/$archive" && ! -L ".staging/backups/$archive" ]] || die "No regular staging backup archive is available."
  manifest="${archive%.archive.gz}.manifest.json"
  validator_bundle="${archive%.archive.gz}.validators.js"
  integrity="${archive%.archive.gz}.integrity.json"
  [[ -s ".staging/backups/$manifest" && -f ".staging/backups/$manifest" && ! -L ".staging/backups/$manifest" ]] || die "The latest staging backup manifest is missing or invalid."
  [[ -s ".staging/backups/$validator_bundle" && -f ".staging/backups/$validator_bundle" && ! -L ".staging/backups/$validator_bundle" ]] || die "The latest staging backup canonical validator bundle is missing or invalid."
  [[ -s ".staging/backups/$integrity" && -f ".staging/backups/$integrity" && ! -L ".staging/backups/$integrity" ]] || die "The latest staging backup has no integrity manifest; it cannot be restored by this verifier."
  "${pnpm_cmd[@]}" exec tsx scripts/staging-data-manifest.ts --verify ".staging/backups/$archive"
  assert_port_free 27129 || die "Restore-test port 27129 is in use; no restore target was started."
  require_local_image "$restore_image"
  restore_target="nitisara-staging-restore-$$"
  restored_manifest="nitisara-staging-restore-$$.manifest.json"
  [[ ! -e ".staging/backups/$restored_manifest" ]] || die "A restore manifest with this process id already exists."
  cleanup_restore() {
    local status=$?
    trap - EXIT INT TERM
    set +e
    if (( restore_started )) && [[ -n "$restore_target" ]]; then docker stop "$restore_target" >/dev/null 2>&1; fi
    exit "$status"
  }
  trap cleanup_restore EXIT
  docker run --pull=never --detach --rm --name "$restore_target" --network host --memory=1536m --cpus=2 \
    --tmpfs /data/db:rw,noexec,nosuid,size=1024m,uid=999,gid=999,mode=0700 \
    --tmpfs /data/configdb:rw,noexec,nosuid,size=64m,uid=999,gid=999,mode=0700 \
    --mount "type=bind,src=$root/.staging/backups,dst=/staging-backups,readonly" \
    --mount "type=bind,src=$root/docker/staging/restore-verify.js,dst=/staging/restore-verify.js,readonly" \
    "$restore_image" \
    mongod --replSet restore0 --bind_ip 127.0.0.1 --port 27129 --wiredTigerCacheSizeGB 0.3 >/dev/null
  restore_started=1
  local ready=0
  for _ in $(seq 1 45); do
    if docker exec "$restore_target" mongosh --quiet --host 127.0.0.1 --port 27129 --eval 'db.adminCommand({ping:1}).ok' >/dev/null 2>&1; then ready=1; break; fi
    sleep 1
  done
  (( ready )) || die "Isolated staging restore target did not become ready."
  docker exec "$restore_target" mongosh --quiet --host 127.0.0.1 --port 27129 --eval 'rs.initiate({_id:"restore0",members:[{_id:0,host:"127.0.0.1:27129"}]})' >/dev/null
  local primary=0
  for _ in $(seq 1 30); do
    if docker exec "$restore_target" mongosh --quiet --host 127.0.0.1 --port 27129 --eval 'if(rs.status().myState!==1)quit(1)' >/dev/null 2>&1; then primary=1; break; fi
    sleep 1
  done
  (( primary )) || die "Isolated staging restore replica set did not elect a primary."
  verify_restore_target
  docker exec "$restore_target" mongorestore --uri='mongodb://127.0.0.1:27129/?replicaSet=restore0' \
    --archive="/staging-backups/$archive" --gzip --nsInclude='nitisara-staging.*' \
    --nsFrom='nitisara-staging.*' --nsTo='nitisara-staging-restore.*' >/dev/null
  docker exec "$restore_target" mongosh --quiet --host 127.0.0.1 --port 27129 \
    --eval "load('/staging-backups/$validator_bundle'); load('/staging/restore-verify.js')"
  "${pnpm_cmd[@]}" exec tsx scripts/staging-data-manifest.ts --restore ".staging/backups/$restored_manifest"
  cmp -s ".staging/backups/$manifest" ".staging/backups/$restored_manifest" || die "Restored staging document digests or schema/index metadata did not match the backup manifest."
  printf 'PASS isolated restore comparison: document digests, collection counts, schema and index manifests match; backup remains NOT_VERIFIED because snapshot consistency is UNESTABLISHED\n'
  docker stop "$restore_target" >/dev/null
  restore_started=0
  trap - EXIT INT TERM
}

case "$mode" in
  init)
    "${pnpm_cmd[@]}" exec tsx scripts/staging-config.ts init
    ;;
  check)
    check_tools
    printf 'PASS staging prerequisites: Node 22, pinned pnpm, Docker, and isolated configuration\n'
    ;;
  db-start)
    check_tools
    start_database
    ;;
  start)
    check_tools
    assert_port_free 3000 || die "127.0.0.1:3000 is in use. Stop the current local qualifier before starting the persistent app."
    require_local_image "node:22.18.0-bookworm-slim"
    printf 'INFO Dockerfile build may access package registries for pnpm and frozen-lockfile dependencies; this path is EXTERNAL_DEPENDENCY_REQUIRED, not offline-safe.\n' >&2
    compose up --pull never -d --build --wait web
    printf 'PASS persistent production-mode staging application: http://127.0.0.1:3000\n'
    ;;
  status)
    check_tools
    compose ps
    ;;
  stop)
    check_tools
    compose stop web mongo
    printf 'PASS app and MongoDB stopped; persistent named volumes retained\n'
    ;;
  backup)
    check_tools
    compose ps mongo | rg -q 'running|Up' || die "Persistent staging MongoDB is not running."
    run_backup
    ;;
  restore-check)
    check_tools
    run_restore_check
    ;;
  qualify)
    check_tools
    assert_port_free 3000 || die "127.0.0.1:3000 is in use. Stop the current local qualifier before starting the persistent app."
    require_local_image "node:22.18.0-bookworm-slim"
    printf 'INFO Dockerfile build may access package registries for pnpm and frozen-lockfile dependencies; this path is EXTERNAL_DEPENDENCY_REQUIRED, not offline-safe.\n' >&2
    compose up --pull never -d --build --wait web
    compose exec -T -e STAGING_PROOF_PHASE=before-restart mongo mongosh --quiet --host 127.0.0.1 --port 27128 --file /staging/persistence-proof.js
    compose restart mongo
    compose up --pull never -d --wait mongo
    compose run --pull never --rm mongo-init
    compose restart web
    compose up --pull never -d --wait web
    compose exec -T -e STAGING_PROOF_PHASE=after-restart mongo mongosh --quiet --host 127.0.0.1 --port 27128 --file /staging/persistence-proof.js
    "${node_cmd[@]}" scripts/staging-smoke.mjs
    run_backup >/dev/null
    run_restore_check
    ;;
  *)
    printf 'Usage: bash scripts/staging.sh {init|check|db-start|start|qualify|status|backup|restore-check|stop}\n' >&2
    exit 2
    ;;
esac
