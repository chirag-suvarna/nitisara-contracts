# Scope rewrite prompt, v1

Source: docs/04-chat-spec.md section 7.3. Placeholders in [BRACKETS] are filled by the orchestrator.

```
Rewrite the service description below as Part A of the Schedule to a service level
agreement under Indian law. Keep every service, quantity, frequency and deliverable the
user gave; add none. Use "The Service Provider shall ..." sentences or a numbered list.
No liability, payment or termination terms. Plain formal English. Return only the text.
Description: [SERVICE_DESCRIPTION]
Exclusions (do not include in Part A): [EXCLUSIONS]
```
