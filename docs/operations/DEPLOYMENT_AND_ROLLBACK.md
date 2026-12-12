# Deployment and rollback

## Current deployment state

Current read-only deployment metadata, observed 2026-12-10, is in the [controlled blocker inventory](CONTROLLED_BLOCKER_CLOSURE.md#current-read-only-infrastructure-inventory). The Production deployment is Ready from `main` at the expected SHA. Its `package.json` engine range permits Node 26 and takes precedence over the Vercel project setting of `22.x`, which explains the reported Node `26.x` deployment. The dirty worktree now restricts the engine to Node 22 but is not deployed. See the [runtime closure plan](CONTROLLED_BLOCKER_CLOSURE.md#vercel-runtime-and-deployment-closure). This is deployment runtime metadata, separate from the Basic 2 vCPU/8 GB build-machine class. A standard Preview environment exists with branch tracking, but the inspected view has no custom app variables or domain, and deployment checks are not configured. The team is Hobby. Region, function limits, Cloudflare DNS/ingress and old Pages state were not verified in this review. Do not deploy the dirty worktree.

Do not deploy the dirty engineering worktree. Earlier GitHub/Vercel access observations reported only `main` remotely, a Hobby team, and no Preview variables; all are **NOT REVERIFIED** here. No commit or push was made by this documentation update. Before publication, the release owner must confirm an eligible team and isolated Preview services, then follow the repository's reviewed-branch release instructions.

## Database release gate

Current Atlas metadata (2026-12-10) showed a three-member MongoDB 8.0.40 FREE replica set in one Mumbai region, backups OFF, `0.0.0.0/0`, and one `atlasAdmin` user scoped to all resources. The masked Vercel `MONGODB_URI` prevents confirming this is the application's target. The current source requires schema v3 and the contract-operation ledger; v2 evidence does not qualify v3. Do not run `pnpm mongo:migrate` until the owner approves a restorable backup and isolated restore path. Then reconfirm target identity, inspect inventory and migration history, run the supported preflight, apply the existing additive migration during a controlled window, and verify every v3 validator and declared index. Normal request handlers must not provision schema.

No numerical RPO/RTO targets are recorded or approved here. The database and continuity owners must approve them before backup/restore is qualified; record backup age, restore duration, integrity checks, ownership/reference validation, and post-restore app checks in `BACK-01` of the [staging qualification plan](STAGING_DEPLOYMENT_AND_QUALIFICATION.md). Historical same-machine v2 restore evidence is not disaster-recovery proof.

### MongoDB schema migration target selection

`pnpm mongo:migrate` supports only the repository's loopback `local-staging` target. `scripts/migrate-mongo.ts` does not load dotenv files and never reads `MONGODB_URI` or `MONGODB_DB`. Before constructing a client, `scripts/mongo-migration-target.ts` requires `MONGO_MIGRATION_TARGET=local-staging`, `STAGING_MONGO_MIGRATOR_URI`, and `STAGING_MONGO_DB=nitisara-staging`; it rejects the ordinary runtime variable names even when blank, unknown targets, `production`, a non-loopback seed endpoint, an unexpected port/database/auth source/replica set, or a URI that does not identify the dedicated staging migrator. After connect and before DDL, `scripts/mongo-target-verification.ts` verifies the selected database, exactly one authenticated migrator principal, `hello` success, the expected replica set, writable-primary status, `me`, current primary, and exact hosts/passives/arbiters arrays against the fixed one-member loopback allowlist. It does not derive allowed members from the server response. Failures use fixed reason codes and never print the URI, credentials, or topology details. There is no Production migration target in this command. These source corrections and their tests remain unexecuted pending owner dependency-tree review.

For the repository-owned local Compose workflow, first follow the approved local staging prerequisites, then use the `mongo-migrate` service, which sets the same explicit target and maps only the dedicated migrator URI and database:

```sh
docker compose --project-name nitisara-staging --env-file .staging/staging.env -f compose.yaml run --rm mongo-migrate
```

For direct standalone use, an operator must provide the three explicit target variables through an approved local process environment; do not rely on `.env.local`, ambient runtime Mongo variables, or an unverified inherited URI. The resolver validates the URI's loopback seed, port, database, auth source, replica-set name, and migrator username before constructing a client; the shared connected-target check then validates the server identity and full advertised topology before DDL. Retain the command's schema-version result without recording the URI. A failed migration may leave partial additive DDL without a version marker: stop, inspect the target's schema state, resolve the cause, and retry only against the same verified local target. There is no automatic DDL rollback; do not drop validators or indexes to undo an application release. A future hosted or Production migrator requires an independently approved target-specific mechanism and is not authorized by this local command.

Group B's opt-in real-driver harness is `pnpm test:mongo:group-b`; its source and preconditions are in `tests/unit/mongo-group-b.test.ts` and `tests/support/mongo-group-b-qualification.ts`. It requires `NITISARA_GROUP_B_RUN_ID` and separately authenticated `NITISARA_GROUP_B_ADMIN_URI`, `NITISARA_GROUP_B_MIGRATOR_URI`, and `NITISARA_GROUP_B_RUNTIME_URI` variables. The URIs must use one loopback address, one run-scoped database and replica-set identity, the matching `authSource`, and three distinct users. Before migration and cleanup, the shared guard checks database, principal, replica set, writable primary, `hello.me`, and complete hosts/passives/arbiters membership. Cleanup additionally requires the exact run-scoped naming convention and owner marker; any mismatch preserves the database. The harness does not provision users, the replica set, or roles. The third identity is a task-scoped fixture administrator used only to create the marker, seed valid synthetic fixtures, and perform guarded cleanup; it is not the application publisher. Negative probes cover all 14 business collections, with the source-required existing-profile compatibility read as the sole exception, plus schema-marker mutation, runtime DDL/user/database administration, and cross-database access. The 53 operation/action tuples remain unchanged. Unit and opt-in driver regressions are authored but unexecuted; no Atlas role or user changes are authorized by this harness.

## Safe release procedure

1. Establish an eligible Vercel team and isolated Preview variables/resources.
2. Review the engineering diff and tests. Push only the reviewed engineering branch; never push or merge to main as part of this handover.
3. Verify the exact deployed branch/commit, Node runtime, region, environment names and function limits.
4. Qualify public routes and approved authenticated flows, Mongo connectivity/schema, Redis, private R2, PDF workers and sandbox provider events.
5. Verify the supported Cloudflare proxy/WAF and direct-origin behavior. A historical DNS snapshot recorded DNS-only records; current DNS and ingress behavior are NOT REVERIFIED.
6. Record the exact prior DNS values and Vercel deployment before any cutover change. Verify apex/www, TLS, redirects and all API paths.
7. Keep nitisara-preview until every gate passes and rollback has been exercised. Only then may that named Pages project be removed.

## Rollback

No target-specific rollback was exercised. The old Pages hostname is not a functioning application rollback: it serves a placeholder and its health route returns 404. Do not assume it can restore service.

For an application regression, use Vercel’s deployment rollback to the last known compatible READY deployment after verifying its commit and environment. For a domain regression, restore the exact recorded pre-change DNS targets and proxy flags without touching email/verification records. An additive Mongo schema migration is not reversed by application rollback; preserve validators/indexes and use a reviewed forward correction if needed. Never delete business records to roll back a deployment.

## MongoDB and R2 store-name migration

This is the authoritative procedure for `infra:names:sync`. It copies MongoDB and R2 data; it is not a staging object-write probe. The separate R2 staging target map does not authorize this migration, and migration approval does not authorize the staging-write checker. Obtain the applicable owner approvals in [the blocker register](CONTROLLED_BLOCKER_CLOSURE.md) before running any command that contacts or changes a provider. This procedure does not authorize Production access.

The script derives a destination `<PROJECT_SLUG>-<environment>` from the configured MongoDB and R2 names. If both names already equal the destination, no store copy or R2 target preparation is needed. Cross-endpoint migration is unsupported: one effective MongoDB URI and one R2 endpoint/credential set address the source and destination. Confirm that the approved source and destination are both reachable through those exact settings before proceeding.

1. Obtain written approval naming the source and destination identities, data owner, operator, scope, cost ceiling, maintenance window, and rollback/reconciliation owner. Confirm an approved backup can be restored to an isolated target. Keep source stores intact. Staging resource identity and Production separation must be independently verified; do not infer them from a slug, variable name, or configuration check.
2. Review `pnpm infra:names:sync` as a dry run, then use `pnpm infra:names:sync:preflight` only after the read-only provider check itself is authorized. Preflight checks the configured MongoDB and R2 targets but performs no store copy. Stop if identity, topology, inventory, target emptiness, or access scope is ambiguous.
3. Stop application and background writes manually and verify they have stopped. `--maintenance-confirmed` is only an operator assertion; the script does not pause traffic or prevent another process from writing. Run `pnpm infra:names:sync:prepare-target` only after the preflight and maintenance window are approved. When names differ, it may create the destination R2 bucket; newly created buckets are private by default, but verify `r2.dev` is disabled, no public custom domain is attached, and required bucket-lock rules are applied. Replace temporary account-level creation credentials with a least-privilege key scoped to the approved source and destination buckets.
4. Run `pnpm infra:names:sync:migrate` only after the MongoDB destination is empty, the R2 destination is verified and reviewed, the effective migration settings come from the approved `.env.local`, and higher-priority environment overrides are absent. The command requires `--target-reviewed` and `--maintenance-confirmed`. It copies MongoDB data with primary reads and majority acknowledgment, restores validators and index state, and copies R2 objects conditionally without overwriting existing keys; it verifies MongoDB counts and copied object sizes. It retains source stores and does not update `.env.local` or deployment variables.
5. Keep writes paused while an independent reviewer verifies destination counts, validators/indexes, representative owner references, R2 object counts/sizes and privacy settings, and application readiness against the intended destination. Change local or hosted runtime configuration only through a separately approved cutover. Resume writes only after the exact destination and rollback owner are recorded.

If migration fails or is interrupted, assume the destination may be partial. The script does not automatically roll back copied data. Keep writes paused, establish which destination objects belong to that run, and obtain owner approval before removing only verified partial output; preserve source and unrelated destination data. Rerun preflight after cleanup. After traffic resumes on the destination, switching back to the source can omit writes accepted since cutover; do not perform a configuration rollback without a data reconciliation decision and owner approval.

## Recovery signals

A historical route observation recorded materially slow TTFB and temporary-unavailability text on catalogue/pricing/FAQ responses. The same report said Vercel logs/metrics were unavailable on the then-current plan; neither observation was reverified here. Obtain authorized telemetry access before attributing a root cause. In the qualified environment, track application errors, Mongo pool/query behavior, Redis/R2 failures, PDF worker saturation, webhook retries and cron outcomes.


## Non-production rollback proof

No isolated Preview deployment or provider rollback evidence is recorded. The current Vercel project has a standard Preview environment with branch tracking, but the inspected view showed no custom app variables or custom domain, so it is not yet a qualified target. This is not a complete account-wide resource inventory. A previous inspection described the old Cloudflare Pages hostname as a placeholder; do not treat it as a rollback target without fresh qualification. The documented Vercel rollback procedure does not prove rollback restores a qualified engineering revision. Verify rollback in an eligible isolated non-Production project before any Production release. Application rollback does not reverse database migrations, provider events, emails, or other external side effects.

## Qualification state

The broader 558-test safe-suite result is a historical local run; it is separate from the focused 205/205 local result recorded in the [staging qualification plan](STAGING_DEPLOYMENT_AND_QUALIFICATION.md). Both are local-only evidence. No deployment rollback was tested.

Hosted Preview qualification is BLOCKED because no isolated Preview qualification or rollback evidence is recorded. The current project is on Hobby and has a standard Preview environment, but the inspected view showed no custom app variables or domain. Production qualification is NO-GO. No rollback was invoked; current Pages inventory and DNS restoration values were not checked. After an eligible isolated Preview is configured, deploy two reviewed Preview revisions, confirm the earlier qualified revision can be restored, then separately document the Production rollback target and DNS restoration values before any cutover. Database recovery remains a separate gate requiring an approved restorable backup and a tested isolated restore.


## Current rollback qualification

No engineering Preview qualification or rollback evidence is recorded. The current read-only Vercel review confirmed the Production deployment on `main` and a standard Preview environment, but no custom Preview app variables/domain or rollback target was present in the inspected view. No Production change is authorized by this procedure. Before an approved release, configure an isolated eligible Preview, deploy the exact reviewed engineering commit through its separately authorized path, identify an immutable prior Preview deployment, trigger the provider-supported rollback there, and verify both the deployment SHA and the application smoke routes. Do not use a Production rollback as a test.

A Vercel code rollback does not reverse MongoDB schema/data changes, payment settlements, email deliveries, webhook side effects, or object writes. The current MongoDB schema-v3 migration is not authorized in this qualification and remains gated on an approved restorable backup and an isolated restore test. DNS and the obsolete Pages project remain unchanged in the last recorded review; those provider states are **NOT REVERIFIED** here. The old Pages placeholder is not a verified rollback target.

The current team view shows Hobby; the Preview environment exists but has no custom app variables or domain in the inspected project view. Required remediation before rollback proof: owner-authorized eligible plan/team, isolated Preview configuration, reviewed engineering branch publication, and a hosted Preview deployment. Production branch must remain `main`; do not merge or deploy the engineering branch as Production.

## Previous disposable local runtime evidence and rollback state

This earlier section described a RAM-backed app process and a separate production build on loopback port 3310. Those processes are not a verified deployment target or rollback proof. The current release gate remains BLOCKED; previously observed local runtime state is summarized below as historical evidence.

The last recorded Vercel observation identified the Production project as `nitisara-contracts` tracking `main`, with the listed public site `https://www.nitisara.in`; this state is **NOT REVERIFIED**. No deployment, commit, push, DNS change, Pages deletion, or rollback was performed by this documentation update. The earlier observation reported a Hobby team and no user-defined Preview variables; verify through an authorized review before relying on it.

## 2026-12-05 infrastructure-write boundary (historical)

The live infrastructure checker is read-only. R2 uses only bucket HEAD and reports object upload/download as `NOT TESTED`; Redis sends only `PING`; MongoDB sends only `ping` and `hello`; provider HTTP redirects are rejected except the existing single safe health redirect. The former R2 object round-trip was a prior scope deviation and was not repeated.

The recorded R2 write qualification was not deployment or rollback evidence. It required an approved target, a dedicated bucket-scoped credential, and a Production-identity exclusion check. The previous run recorded BLOCKED before network access. This correction did not inspect private files or verify current target or credential state.

| Gate | Status | Evidence |
| --- | --- | --- |
| Production deployment unchanged | PASS | No deployment or DNS operation occurred. |
| Live R2 probe read-only | HISTORICAL: PASS | The recorded probe used bucket HEAD only; no object mutation was established by that result. |
| Isolated R2 write qualification | BLOCKED | No approved allowlist or dedicated private credentials. |
| Engineering deployment and rollback | NOT TESTED | No isolated deployment target is available; local probe tests are not rollback proof. |
| Production rollback readiness | NOT TESTED | Production version and rollback target were not changed or exercised. |

| Rollback gate | Status | Evidence / next action |
| --- | --- | --- |
| Full stop/start rollback cycle | NOT TESTED | MongoDB and web-container restarts preserved synthetic records, indexes, and schema state; the separate backup restore passed. A full `pnpm staging:stop` followed by normal `pnpm staging:start` remains blocked at product seeding, so application stop/start is not a rollback proof. |
| Vercel Preview rollback | NOT TESTED | No engineering Preview exists. After a permitted Preview deployment, deploy a second non-production revision and use the provider's immutable deployment rollback/alias restoration, then verify the exact prior SHA and smoke routes. |
| Production rollback | NOT TESTED | No Production changes were made. Do not infer a code rollback from redeploying; database, object, payment, email, and webhook side effects are not reversed. |
| Database compatibility and restore | HISTORICAL: BLOCKED | A prior Atlas observation reported no enabled backup/PIT and zero snapshots. Current provider state is UNVERIFIED. Obtain approved backup and isolated restore evidence before any rollback procedure. |

## Previously recorded infrastructure safety results (historical)

The last recorded infra:check:live run was described as read-only and used Production-configured inputs for metadata probes. Its exit and provider results are HISTORICAL, not current staging evidence. This correction did not inspect private configuration or rerun the checker; R2 environment identity and object permissions remain UNVERIFIED.

Earlier checks reported invalid local staging configuration and stopped before provider calls. This correction did not inspect private files or rerun those commands, so current file and provider state are UNVERIFIED. No staging write or deployment/rollback test was run for this documentation correction.

The exact local build, route, API, and PDF evidence is in [FINAL_PRODUCTION_DEPLOYMENT.md](FINAL_PRODUCTION_DEPLOYMENT.md). Production remains NO-GO until a hosted non-production rollback is exercised and separately reviewed.

## Historical local staging and recovery evidence

Historical local evidence recorded an authenticated MongoDB 8 replica set on loopback with dedicated Docker volumes; database and web-container restart proofs passed. A local archive restored into a separate temporary target with matching 14 collections, digests, validators, schema v2 state, and 33 indexes. This is historical v2 evidence only; current source requires v3. The archive and named volume were on the same machine, and the archive was not encrypted or off-site. This does not establish current staging configuration or disaster recovery.

Historical local execution and provider observations in this paragraph are **NOT REVERIFIED** by this documentation update. At the time recorded, product startup was blocked by the unsigned legal draft, a loopback process reported liveness 200/readiness 503, the Compose web image was an older health-only image, and the Vercel Preview/team observations were Hobby/no user-defined variables. These observations do not establish current provider state or deployment rollback. The prior temporary R2 write remains documented as a historical scope deviation; it was not repeated here.

Use the persistent local procedure in [STAGING_DEPLOYMENT_AND_QUALIFICATION.md](STAGING_DEPLOYMENT_AND_QUALIFICATION.md): `pnpm staging:check`, `pnpm staging:db-start`, `pnpm staging:start`, `pnpm staging:status`, `curl -fsS http://127.0.0.1:3000/api/health`, `curl -sS -i -H 'Origin: http://127.0.0.1:3000' http://127.0.0.1:3000/api/ready`, `pnpm staging:backup`, `pnpm staging:restore-check`, and `pnpm staging:stop`. `pnpm staging:db-start` is now registered in `package.json` and covered by a focused test. Liveness is separate from readiness. Readiness checks configuration, database connectivity, schema version and required index definitions, authentication/storage/API configuration, the active signed product release, and the PDF worker handshake. Normal Compose start remains blocked at product seeding until an approved signed artifact and authorized signing/verifying capability exist. `pnpm --silent release:qualify --inputs-only --json` reports required external inputs without provider calls or secret values. The local archive/restore check covers this machine's synthetic staging database; it is not off-site disaster recovery or Production recovery.

## 2026-12-05 qualification status

No deployment or rollback was performed. The sanitized production build, unit/edge/Vitest tests, fixture Playwright tests, audit, Go race/vet, actionlint, and `final-check` passed. Production remains on `main` at `ef76db9382f83c945ef2590048bb75992b68a052`; no engineering Preview exists. The exact current results and Production-only read-only provider metadata are in [FINAL_PRODUCTION_DEPLOYMENT.md](FINAL_PRODUCTION_DEPLOYMENT.md).

## Recorded deployment target observations (historical)

A prior dashboard observation reported a Hobby team and the Production project. That observation is HISTORICAL and NOT REVERIFIED. No isolated Preview target or Preview configuration is VERIFIED in the current release evidence. Hosted deployment and rollback remain BLOCKED until an authorized owner establishes an eligible isolated target, approved environment values, and an immutable prior non-Production deployment. See the [staging resource identity register](FINAL_PRODUCTION_DEPLOYMENT.md#staging-resource-identity-and-release-gate-disposition).

## Current qualification gate

Local qualification is distinct from hosted qualification. The focused 205/205 evidence is in the [staging qualification plan](STAGING_DEPLOYMENT_AND_QUALIFICATION.md); broader local runs are historical and separate. Earlier OWASP code-review-security source review evidence is preserved, but the formal security review required for this release is **NOT STARTED**. The DB-01 through DB-06 source changes are implemented with tests authored but unexecuted; DB-02 retains the direct test-fixture migration-helper limitation recorded in the blocker register. Owner dependency-tree review, local runtime qualification, Atlas role validation, independent hosted security approval, hosted readiness-token configuration, isolated provider resources, an eligible Preview deployment, signed/legal-approved SLA release, and rollback evidence remain blocked. Use the [staging execution plan](STAGING_DEPLOYMENT_AND_QUALIFICATION.md#staging-qualification-execution-plan) and [external approval register](CONTROLLED_BLOCKER_CLOSURE.md#external-approval-register) before any non-Production deployment. `SLA_DRAFT_GENERATION_ENABLED=false` remains required; the deployed feature setting is unverified. Before reading that deployed boolean, obtain written approval naming the exact project, environment, deployment, and read-only field. Record only the deployment identity and boolean result; do not expose unrelated configuration or secret values. Production remains **NO-GO**.
