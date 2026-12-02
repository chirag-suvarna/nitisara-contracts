# 08 · Audit and versioning

Every output the client sees must be reproducible: if a client later says "your app told me X", NitiSara must be able to show exactly what the system said, on what date, from which inputs and which version of the legal content.

## 1. What is versioned

| Thing | Version identifier | Where it lives |
|---|---|---|
| Rule pack (risks, values, intake, slots, SLA) | semver `pack_version` plus manifest sha256 | `rulepack/manifest.yaml` |
| Engine code | git commit of the deployed build | build metadata |
| LLM prompts | file name with version, e.g. `extract_v2` | `prompts/` |
| Model | provider model ID string as returned by the API | per LLM call |
| Privacy notice | `notice_version` | consent table |

## 2. The audit record

Written once, in the same transaction as the result, and never updated (enforce with a database trigger that rejects UPDATE and DELETE; deletions for privacy reasons go through the redaction process in docs/09).

| Field | Content |
|---|---|
| result_id | the result |
| created_at | server time, UTC |
| pack_version, pack_sha256 | from the loaded manifest |
| engine_version | git commit |
| answers | the full intake answers (canonical JSON: sorted keys, no whitespace) |
| conduct_answers | slot answers |
| input_hash | sha256 of canonical(answers) + canonical(conduct_answers) |
| facts, values | as computed |
| fired | ordered list of {risk_id, rank, group, tier, severity, slot_state, ranking_rupees} |
| rendered | the exact title and text of every fired risk, and the free three IDs |
| draft_sha256 | hash of the .docx sent |
| llm_calls | for each call in the session: purpose, prompt version, model ID, request and response hashes, latency, and the extracted JSON (not the raw text) |
| emails | message IDs of the draft email and any later emails |

## 3. Rules

- **A-1 Pinning.** A result is rendered once, with the pack active at that moment, and stored. Viewing it later (free screen, unlocked list, case file) reads the stored text. It is never re-ranked or re-worded by a later pack.
- **A-2 Replay test.** A nightly job takes a sample of results, loads the stored pack version, its matching intake and derived-facts schemas, and the recorded engine version (all released packs and engine builds are kept), re-runs the engine on the stored answers and checks the output equals the stored output byte for byte. It never validates an older result with the current pack's schemas. Any difference is an incident.
- **A-3 Pack release.** A new pack is released only with: all checks in `tools/lint_and_validate.py` and `tools/check_fixtures.py` passing; regenerated golden files reviewed (a diff of every golden screen is attached to the release); `signed_off_by` set to the approving advocate; a changelog entry listing changed risk IDs.
- **A-4 Unlock after a pack change.** If a client unlocks the full list after a newer pack was released, they get the list stored with their result (A-1). If the newer pack fixes an error in a risk they were shown, the admin can issue a corrected result as a new result linked to the old one, and the client is emailed. The old result is kept.
- **A-5 Retired IDs.** IDs are never reused. RL2-08 and RL2-10 are retired. A retired risk's file is removed from the pack, but its ID stays reserved in the changelog.
