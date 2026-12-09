# AI Event Planner: The Agent Trio

Built for **PromptWars x Syntax Squad** (Hack2skill, 9 December 2026).

Describe your event in plain words, typed or dictated ("a college fest next Saturday for 200 people, budget five thousand ringgit"), and an Intake step fills in the type, date, budget and guest count for you to check. While dictating, say "done" to finish: the app fills the details and starts planning by itself. You can also type the details directly. Three AI agents work as a team to produce a **schedule**, a **budget split** and a **checklist**, and the finished plan is shown first, with the agents' back-and-forth one click away under "How the agents worked".

| Agent | Role |
|---|---|
| **Mastermind** | Breaks the event into 4 to 8 steps, ties each to a section, assigns an owner and a "done when" test. Writes down assumptions instead of asking. |
| **Workhorse** | Completes every step and returns the full plan. On a retry, fixes only the listed issues. |
| **Devil's Advocate** | Hunts for overspending, clashing times, forgotten tasks and unrealistic deadlines, and sends the plan back with concrete fixes. |

## How it works

```
Mastermind ─▶ Workhorse ─▶ code checks ─▶ Devil's Advocate ─┬─ pass ─▶ plan
                  ▲                                          │
                  └──────────── issues (max 2 fix rounds) ◀──┘
```

The key design choice: **code owns the facts, the models own judgement.**

- **Automatic checks** run before every review: the budget sums to the total, a 5 to 10% contingency line exists, time slots are valid, never overlap, and stay on one day, and every checklist date is a real date between today and the event. A failed check is always a high-severity issue. The model can't argue it away.
- **The verdict is computed in code**: "revise" if any high or medium issue exists, otherwise "pass".
- **Arithmetic is fixed in code**: if the budget lines are off, Contingency absorbs the difference while staying within 5 to 10%, and the rest goes to the largest line, instead of costing a whole retry.
- **Infeasible plans are reported, not faked**: a budget too small for the guest count shows up as a risk and a warning, not as an endless fix loop.
- **Event details are data**: they are sent as fenced JSON and every prompt says to ignore instructions inside them.

## Prompts

- The three system prompts: [`lib/prompts.ts`](lib/prompts.ts)
- Every prompt change, with the reason for it: [`PROMPTS.md`](PROMPTS.md)

## Guardrails (public demo, paid API)

| Guardrail | Setting |
|---|---|
| API closes after the results announcement | `ACCESS_UNTIL` |
| Per-IP limit; wrong codes count too | `RATE_LIMIT_PER_HOUR` |
| Daily run cap, spent only by valid requests | `MAX_RUNS_PER_DAY` |
| Per-call timeout, capped by a 270s run deadline; Vercel `maxDuration` 300s | `LLM_TIMEOUT_MS` |
| Closing the tab cancels the remaining model calls | |
| Input caps: body 4 KB, notes 500 chars, real dates only | |
| Refuses runs when the OpenCode Go usage meters are rate-limited or past a monthly percent | `GO_MAX_MONTHLY_PERCENT` |

The API key stays on the server. Model calls go to the OpenCode Go endpoint with the app's own user agent (`ai-event-planner/1.0`) and one `x-opencode-session` ID per planning run, as OpenCode's client rules ask.

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in OPENCODE_API_KEY and OPENCODE_MODEL
npm run dev                  # http://localhost:3000
npm test                     # checks, guardrails, JSON extraction
```

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind · Zod · OpenCode Go (`glm-5.3-flash` by default, OpenAI-compatible). No AI SDK: one small `fetch` client in [`lib/llm.ts`](lib/llm.ts).

| File | What it does |
|---|---|
| `app/page.tsx` | Details form and live agent timeline (streamed NDJSON) |
| `app/describe.tsx` | Describe-or-dictate box (browser Web Speech API, no extra service or key) |
| `app/api/intake/route.ts` | Guardrails, then one model call that turns the description into the details |
| `app/api/plan/route.ts` | Guardrails, input validation, streams the run |
| `lib/trio.ts` | The Mastermind → Workhorse ⇄ Devil's Advocate loop |
| `lib/checks.ts` | Automatic checks and the budget auto-fix |
| `lib/llm.ts` | Model client, JSON extraction, one repair retry |
| `lib/guard.ts` | Time window, rate limits, usage cap |
