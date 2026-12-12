# Historical local performance comparisons

The comparison below records a prior working-tree snapshot and is retained as historical evidence. The current credential-free build and synthetic PDF worker measurements are in [the performance baseline](docs/performance/PERFORMANCE_BASELINE.md#credential-free-build-and-pdf-worker-profile).

These measurements compare the checked-in baseline (`ef76db9`) with the current working tree on the same machine. They are local synthetic measurements, not production telemetry. The builds ran in disposable copies without `.env.local` or provider credentials.

## GraphQL status query

The benchmark ran 15 batches of 250 requests after three warm-up batches. Both paths validated the same status query. The baseline parsed and validated it a second time in `graphql()`; the optimized path executes the location-free validated AST returned by `prepareGraphql()`.

| Per-request batch mean | Baseline | Updated | Change |
| --- | ---: | ---: | ---: |
| p50 | 0.2942 ms | 0.1590 ms | −45.9% |
| p95 | 0.3449 ms | 0.2426 ms | −29.7% |

## Guest homepage JavaScript

A fresh headless Chromium context opened `/` against each optimized production build and waited for `networkidle`. The browser reported resources under `/_next/static/*.js` through the Performance API.

| First-load metric | Baseline | Updated | Change |
| --- | ---: | ---: | ---: |
| Script requests | 14 | 13 | −1 request |
| Transferred bytes, including response headers | 545,421 | 343,800 | −37.0% |
| Encoded JavaScript bytes | 541,221 | 339,900 | −37.2% |
| Decoded JavaScript bytes | 1,626,324 | 1,150,149 | −29.3% |

Lazy workspace and dialog chunks trade a small increase in total emitted JavaScript for less code on the initial guest page. Across all generated JavaScript files, the baseline emitted 2,025,180 bytes in 26 files; the updated build emitted 2,075,256 bytes in 40 files. The largest chunk fell from 577,733 to 481,787 bytes. The updated total remains below the 2 MiB build budget by 21,896 bytes.

The admin overview now projects only fields used to construct dashboard rows. Its database transfer and heap reduction depend on the size of omitted profile fields and need production-safe Atlas query measurements before assigning a numeric result.
