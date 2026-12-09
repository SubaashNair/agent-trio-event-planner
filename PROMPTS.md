# Prompt change log

Prompts live in `lib/prompts.ts`. Log every change here: what changed, why, and what it fixed.

## v1 (2026-12-09 12:30)
- Pasted the Mastermind, Workhorse and Devil's Advocate prompts from `agent-trio-prompts.md` word for word.
- Added a "JSON shape" block to the end of each prompt. Why: "Return only JSON that matches the schema" gave the model no schema, since the zod schemas stay on the server.
- The Workhorse and Devil's Advocate shape blocks also name the input fields (`event.today`, `previousPlan`, `issues`, `checks.failures`, `checks.warnings`) so the models know what each one is.

## v2 (2026-12-09, REVIEW.md BUG-13)
- Devil's Advocate: replaced "A failed automatic check is a fact: always report it as a high-severity issue" with "Failed automatic checks are facts, and code already adds each one to the issues as high severity: do not repeat them. Report only problems they don't cover." Why: code already turns every failed check into a high issue, so each one showed up twice in the timeline and in the Workhorse retry. Also updated in `agent-trio-prompts.md`.

## v3 (2026-12-09, describe or dictate)
- Added a fourth prompt, Intake (`INTAKE_PROMPT`), used by `/api/intake`. It turns a spoken or typed description into the event details (type, date, budget, currency, guests, notes). Why: filling six fields was slow and form-like; now the user can say the event in one breath.
- It is told the text may be a speech transcript (filler words, numbers as words), to use null instead of guessing, and to resolve relative dates from `today` and `weekday`. Why: a guessed budget or date would send the trio off planning the wrong event.
- The trio prompts are unchanged. Intake only fills the fields; the user still checks them before the run starts.

## v4 (2026-12-09, review focus and on-the-day schedule)
- Workhorse: added the rule "The schedule lists only what happens on the event day. Wet-weather, contingency or backup options go in a checklist task or a note, never in a schedule slot." Why: a backup plan placed as a time slot is not something that happens on the day, and it can clash with real activities.
- Devil's Advocate: added "From round 1 on, check only whether each of "previousIssues" is fixed, and add a new issue only if it is high severity. Put any new medium or low observation in "risks", not "issues"." Why: later rounds could raise fresh medium nitpicks, so a plan that fixed every issue could still be sent back until the round limit.
- Devil's Advocate: added "Never say how far away the event is unless you worked it out from "event.today" and "event.date"." Why: a guessed lead time can turn into a wrong "deadline too close" issue; the code supplies `event.today`, so the reviewer can work it out instead.
- Devil's Advocate shape block: added ""event.today" is today's date and "event.date" is the event date. "round" is the review round, starting at 0. From round 1 on, "previousIssues" lists what the last review sent back." `lib/trio.ts` now sends `round` and `previousIssues` (the issues the last review sent back) in the reviewer's input. The output JSON schema and the HTTP API are unchanged.
- README.md `## Prompts` holds the full text of every prompt; `lib/prompts.test.ts` fails if it drifts from `lib/prompts.ts`.

## v5 (2026-12-09, keep earlier risks)
- Devil's Advocate: added "Keep any risk from "previousRisks" that still applies." Why: from round 1 on the reviewer only saw `previousIssues`, so a risk raised in an earlier round (such as a budget too small for the guest count) could vanish from the final review.
- Devil's Advocate shape block: "From round 1 on, "previousIssues" lists what the last review sent back" now ends "and "previousRisks" lists its risks." `lib/trio.ts` now sends `previousRisks` (the last review's `risks`) in the reviewer's input. The output JSON schema and the HTTP API are unchanged.
