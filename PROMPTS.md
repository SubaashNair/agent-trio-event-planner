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

