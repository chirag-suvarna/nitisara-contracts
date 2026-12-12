# Production verification report

The latest production verification is [FINAL_PRODUCTION_DEPLOYMENT.md](FINAL_PRODUCTION_DEPLOYMENT.md). It supersedes the historical first-pass observations below, including prior statements that no Vercel project/deployment existed or that public DNS still pointed to Pages.

Previously recorded facts (historical; NOT REVERIFIED): the public domains resolve to Vercel and return a healthy liveness endpoint; the active deployment is committed main SHA ef76db9382f83c945ef2590048bb75992b68a052; the data-backed public catalogue/pricing pages are slow and show temporary-unavailability content. The deployed app has not passed hosted authentication, database, document, billing, ingress or rollback qualification. A prior snapshot reported Atlas backup disabled and migration unapplied; current provider/database state is NOT REVERIFIED. The source now requires schema v3. The old report said `nitisara-preview` was retained; its current state is not reverified.

No secret values or customer data are included. Provider-level synthetic probes and local tests are explicitly distinguished from hosted app results in the consolidated report.

Release recommendation: NO-GO.

A prior local remediation run passed its recorded code/test gate but did not alter deployment evidence: `scripts/final-check.sh` passed 505 Node unit/edge tests and 5 in-process Vitest tests; Playwright passed 30 functional plus 22 protected desktop/phone scenarios; typecheck, local build, package audit, Go race/vet, actionlint, and diff check passed. Preview was not deployed, no provider or production database was contacted, and the mutation run still has surviving and timed-out mutants. These local results do not change the NO-GO recommendation. See [the consolidated report](FINAL_PRODUCTION_DEPLOYMENT.md).
