# tools

| Script | Purpose |
|---|---|
| engine.py | Reference implementation of derive, values, triggers (CEL), ranking and rendering |
| check_fixtures.py | Trigger parity against trigger_test_reference.py; writes fixtures/golden |
| lint_and_validate.py | Schemas, lint rules L1 to L7, OpenAPI validation |
| build_rulepack.py | One-time generator of rulepack/risks and conduct_slots from the v3 and v2 sources |
| build_sla.py | Splits the free SLA template into clause records |
| make_manifest.py | Writes rulepack/manifest.yaml with checksums |
| trigger_test_reference.py | The 6 Nov trigger test (run 3), unchanged |

Order after editing the rule pack: `make_manifest.py`, then `check_fixtures.py`, then `lint_and_validate.py`.
