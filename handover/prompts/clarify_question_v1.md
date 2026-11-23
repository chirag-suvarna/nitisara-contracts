# Clarification question prompt, v1

Used once per session at most, only when `tools/scope_check.py` marks the scope vague.
This is the one place in the intake where a model writes words the user reads. Everything else is fixed wording.
Model: Claude Fable 5.2, effort low. No tools. Party names are replaced with [USER] and [OTHER] before the call.

## Prompt

```
You help a small Indian business describe one service deal so a contract can be drafted.
The [ROLE] wrote this description of the work:
<work>[the work blank]</work>
A code check found it unclear: [the code-built question]

Ask ONE short, friendly, plain-English question, at most 22 words, that gets the single most useful
missing detail: what exactly is delivered, how many, or how often. Quote their own words where it helps.
Do not mention law, contracts, risk, price or payment. Do not suggest an answer.
Reply with the question only.
```

## What code does with the reply

1. Strip surrounding quotes. Accept only if all hold: 10 to 200 characters; ends with a question mark and has exactly one;
   none of these appear: liab, indemn, terminat, penalt, legal, lawyer, clause, contract, risk, fee, price, pay; no angle brackets.
2. On reject, error or a 9-second timeout, show the code-built question instead. It quotes the user's own unclear words.
3. Show the question as plain text. The answer is appended to the work blank; it never goes back to this prompt.
4. Log which source was used (model or code) and the question shown.

## Why the guard exists

A question the model writes can lead the user ("Do you mean 12 posts a month?"), which would put the model's guess into a
contract through the user's "yes". The prompt forbids suggesting an answer, but code cannot check that rule. It is the open
risk of this feature and the first thing to read in the test logs.

## Size

About 130 tokens of fixed text plus the work blank. One call, at most once per session.
