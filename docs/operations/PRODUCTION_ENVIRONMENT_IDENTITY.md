# Production environment identity

## Recorded identity snapshot (historical; NOT REVERIFIED)

Provider, deployment, DNS, Preview, and Atlas statements below are retained as evidence from an earlier inspection. No live provider or private-configuration check was performed for this document update.


The earlier identity snapshot reported a Vercel project named nitisara-contracts, project ID prj_4H0U4VcjRh36RC00YGxFUaS4zTXO, connected to chirag-suvarna/nitisara-contracts. It reported Production deployment dpl_2UMuySn3F9WkEzugburcv5ixRDXH as READY on main commit ef76db9382f83c945ef2590048bb75992b68a052, in the nitisara Hobby team on Node 22.x and region iad1. The engineering `vercel.json` requested bom1 near the then-configured Mumbai Atlas primary; that setting had not been deployed in the snapshot. The deployment inspection did not expose exact Node patch or function memory/duration. That inspection reported 42 of 47 `.env.example` variable names configured in Production, all 33 production readiness group names present, and zero Preview variable names; values and formats were not inspected. It also reported DNS-only Cloudflare CNAMEs and an existing Pages hostname. Current deployment, environment, DNS, and project state are not reverified.

The earlier local configuration snapshot identified an Atlas cluster Nitisara, M0, AWS Mumbai, three-member replica set, MongoDB 8.0.39, and database nitisara-production; a read-only local driver probe connected at that time. This does not prove the deployed Vercel application connects to that target, and the configuration was not rechecked for this update. Supabase CLI account access at that time listed an active/healthy Nitisara-Production project; the repository was not linked and no link command was run. The same snapshot reported Vercel telemetry unavailable and data-backed public routes degraded; current state is not reverified.

## Identity checks

| Question | Status | Evidence |
| --- | --- | --- |
| Which Vercel project served the public domains in the snapshot? | HISTORICAL / NOT REVERIFIED | nitisara-contracts with the active deployment above; Vercel domain verification passes. |
| Which commit was reported as deployed? | HISTORICAL / NOT REVERIFIED | main SHA ef76db9382f83c945ef2590048bb75992b68a052. |
| Was the engineering branch reported as deployed? | HISTORICAL / NOT REVERIFIED | No; production branch is main and the engineering working tree is dirty. |
| Does the app use the configured MongoDB target? | NOT TESTED | Local driver connectivity passed, but no deployed authenticated app operation proved Vercel-to-Atlas connectivity. |
| Is the deployed database ready for the current schema? | BLOCKED / NOT REVERIFIED | A prior snapshot reported schema v2 and a missing webhook ledger. Source now requires schema v3; deployed database schema and indexes were not rechecked. |
| Is a restore path available? | BLOCKED / NOT REVERIFIED | A prior Atlas snapshot reported backups/PITR disabled and no snapshots; current provider state was not rechecked and no approved isolated restore is evidenced. |
| Is there an isolated staging target? | MISSING / UNVERIFIED | A prior inspection reported no Preview variables; current Preview settings and separate provider identities are not verified. |

Never migrate based on a matching database name alone. The target identity was reported confirmed in that snapshot, but current identity is unverified and the schema migration remains blocked until an owner-approved restorable backup is completed and verified. Do not change or copy data to another cluster as a workaround.

See [the final deployment report](FINAL_PRODUCTION_DEPLOYMENT.md) for environment variable names, provider checks, public route behavior and exact release blockers.
