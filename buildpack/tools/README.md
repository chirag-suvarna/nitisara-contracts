# tools

| Script | Purpose |
|---|---|
| engine.py | Reference implementation of derive, values, triggers (CEL), ranking and rendering |
| check_fixtures.py | Trigger parity against trigger_test_reference.py; writes fixtures/golden |
| lint_and_validate.py | Schemas, lint rules L1 to L7, OpenAPI validation |
| build_rulepack.py | One-time generator of rulepack/risks and conduct_slots from the v3 and v2 sources |
| build_sla.py | Splits the free SLA template into clause records |
| make_manifest.py | Writes rulepack/manifest.yaml with the `values.yaml` version and source checksums; it does not sign or approve the pack |
| trigger_test_reference.py | The 6 Nov trigger test (run 3), unchanged |

After editing source data, run any required source generators (`build_rulepack.py` or `build_sla.py`), then `make_manifest.py`, `check_fixtures.py`, and `lint_and_validate.py`. Generate the application runtime projection with `pnpm pack:compile`, then run `pnpm pack:check` and the normal application build. The compiler checks checksums and version compatibility only. Do not activate a pack until legal approval and an authorized cryptographic signature have been verified; this repository does not yet contain that signing pipeline.
