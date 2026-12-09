# Code Review — `event-planner`

**Round 1 Reviewed:** 2026-12-09 (12:25) — **All 14 bugs (BUG-01 to BUG-14) verified fixed.**
**Round 2 Reviewed:** 2026-12-09 (13:20) — Post-fix audit + **AI Code Submission Evaluation Criteria** audit (`Code Quality`, `Security`, `Efficiency`, `Testing`, `Accessibility`, `Problem Statement Alignment`).

**Current Baseline Checks (Round 2):**
- `npm test`: Pass (16/16 tests — only `lib/checks.test.ts`; `lib/trio.ts` cannot be imported directly by `node --test`)
- `npx tsc --noEmit`: Pass
- `npm run lint`: Pass
- `npm run build`: Passes online (offline fails fetching Google Fonts `Geist` / `Geist_Mono`)

> **Instructions for Coder:**
> Round 1 (`BUG-01`–`BUG-14`) is verified closed.
> Work through **Round 2 (`BUG-15`–`BUG-21`)** below in priority order, paying special attention to **Accessibility** and **Testing** (currently the two lowest/unflagged criteria in the AI evaluation rubric), followed by **Security**, **Efficiency**, **Code Quality**, and **Problem Statement Alignment**.
> Update each item's **Status** to `Fixed`, add a **Fix Note**, and append to the **Coder Update Log** at the bottom when ready for re-review.

---

## Round 2 Summary Table (Evaluation Criteria & New Code Audit)

| ID | Severity | Criterion | File(s) | Summary | Status |
|---|---|---|---|---|---|
| BUG-15 | **High** | **Accessibility** | `app/layout.tsx`, `app/page.tsx`, `app/describe.tsx`, `app/plan-view.tsx` | WCAG 2.1 AA gaps: skip link, landmarks, focus-visible rings, `zinc-500` contrast, table `scope`/`caption`/overflow, `aria-hidden` icons, `aria-live`/`aria-busy`, `motion-safe` | Fixed |
| BUG-16 | **High** | **Testing** | `lib/trio.ts`, `lib/llm.ts`, `lib/*.test.ts`, `app/api/**` | Zero tests for `runTrio`, `chatJSON`, `EventInput`/`MastermindOut`, and API routes; `lib/trio.ts` fails direct `node --test` import (missing `.ts` extensions) | Partial |
| BUG-17 | **High** | **Code Quality / UX** | `app/describe.tsx`, `app/page.tsx` | `SpeechRecognition` leaks mic on unmount & uncaught `rec.start()`; `fill()` drops pending `interim` text; `<form key={JSON.stringify(draft)}>` wipes manual edits & loses focus | Partial |
| BUG-18 | **High** | **Security** | `app/api/intake/route.ts`, `app/api/plan/route.ts`, `next.config.ts`, `lib/guard.ts` | `/api/intake` bypasses Go monthly `quota`; missing HTTP security headers in `next.config.ts`; full-body buffering & UTF-16 `.length` byte check; `clientIp` spoofing/length cap | Partial |
| BUG-19 | **Medium** | **Efficiency** | `app/page.tsx`, `app/describe.tsx`, `lib/guard.ts`, `app/api/plan/route.ts`, `lib/checks.ts` | No client `AbortController`/Cancel button; `createQuota` lacks in-flight dedup; missing `x-accel-buffering: no`; $O(n^2)$ `bad.includes` filter | Open |
| BUG-20 | **Medium** | **Code Quality** | `app/api/plan/route.ts`, `app/api/intake/route.ts`, `README.md`, `lib/trio.ts` | Duplicated route JSON/size/timezone boilerplate; uncaught `RangeError` on invalid `EVENT_TIME_ZONE`; stale `README.md` (access code mention, missing `/api/intake`) | Partial |
| BUG-21 | **Medium** | **Problem Statement Alignment** | `app/plan-view.tsx`, `app/page.tsx` | Static checklist (no interactive checkboxes) & no Copy/Print export for a "ready to use" plan; intermediate Workhorse drafts aren't inspectable to see v1→v2 revisions | Partial |

---

## Round 2 Detailed Findings

### BUG-15 — Accessibility (WCAG 2.1 AA) gaps across the UI
- **Severity:** High
- **Criterion:** Accessibility
- **Status:** Fixed
- **Location:** `app/layout.tsx`, `app/page.tsx:88-152`, `app/describe.tsx:115-156`, `app/plan-view.tsx:8-100`
- **Problem:**
  1. **Landmarks & Skip Link:** No "Skip to main content" link (`sr-only focus:not-sr-only`) in `layout.tsx` or `page.tsx`; `<header>` is nested inside `<main>` (`page.tsx:88-92`) instead of a top-level sibling landmark; `<form>` and `<section>` blocks lack `aria-labelledby` tying them to their headings; `Describe` (`describe.tsx:116-117`) uses a `<section>` with no heading (`<h2>`), skipping heading structure.
  2. **Focus Indicators:** Inputs, textareas, and buttons have no explicit `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black` (or `focus-visible:ring-2`) styles for keyboard navigation.
  3. **Color Contrast:** `text-zinc-500` (`#71717a`) is used across `page.tsx`, `describe.tsx`, and `plan-view.tsx` (table headers, owners, due dates, assumptions, fix hints). On `bg-zinc-100` (`#f4f4f5`) its contrast ratio is **4.38:1** (fails WCAG AA 4.5:1), and on white it is marginal (4.83:1).
  4. **Accessible Tables (`app/plan-view.tsx`):** Neither Schedule nor Budget `<table>` has a `<caption>` (or `aria-labelledby`), `<th>` headers lack `scope="col"`, the `Total` row label (`plan-view.tsx:43`) is a `<td>` instead of `<th scope="row">`, and tables lack an `overflow-x-auto` wrapper for small/mobile screens.
  5. **Screen Readers & Reduced Motion:**
     - Decorative icons/symbols (`🎤`, `■` in `describe.tsx:137`, `✓` in `page.tsx:121`, `→` in `plan-view.tsx:76`) are not wrapped in `<span aria-hidden="true">`.
     - `animate-pulse` (`page.tsx:128`) ignores `prefers-reduced-motion` (should be `motion-safe:animate-pulse`).
     - `<section aria-live="polite">` (`page.tsx:113`) wraps the entire growing timeline (including full step lists and reviews), which floods assistive tech on each append; use `aria-busy={running}` on the section and put `role="status" aria-live="polite"` on the concise status row only.
     - Action buttons (`Plan my event`, `Fill in the details`) lack `aria-busy`.
     - Currency input (`pattern="[A-Za-z]{3}"`) lacks `title` / `aria-describedby` explaining the 3-letter ISO format.
- **Suggested Fix:**
  Address all 5 items above: add skip link + `<main id="main">` + sibling `<header>`, add `<h2>` + `aria-labelledby` on sections/form, upgrade `text-zinc-500` → `text-zinc-600` (7.0:1 on white), add `focus-visible` rings on all interactive elements, add `<caption>`, `scope="col"`, `<th scope="row">Total</th>`, and `overflow-x-auto` to tables, wrap decorative symbols with `aria-hidden="true"`, use `motion-safe:animate-pulse`, narrow `aria-live` to status updates, and add `aria-busy` + `title`/`aria-describedby` hints.
- **Fix Note:** PR #1 (`fix/a11y-tests`): skip link to `<main id="main">`, `<header>` beside `<main>`, `<footer>`, heading order, labelled sections and fields, currency hint, one always-mounted polite status line, `aria-busy`, accessible budget table (caption, `scope` headers, row headers, focusable scroll wrapper), decorative glyphs `aria-hidden`, contrast fixes, `:focus-visible` rings, reduced motion, jsx-a11y recommended rules in ESLint. Follow-up commit: duplicate "Budget split" landmark name removed (scroll wrapper now "Budget table, scrollable"), Dictate button has a stable label with `aria-pressed`, the describe-box live regions are mounted at load and the interim transcript is outside them, `.chip` text is 12px. Not checked with a screen reader or axe.

---

### BUG-16 — Missing tests for `runTrio`, `chatJSON`, schemas, and API routes; `lib/trio.ts` fails direct Node import
- **Severity:** High
- **Criterion:** Testing
- **Status:** Partial
- **Location:** `lib/trio.ts:2-5`, `lib/llm.ts`, `lib/schemas.ts`, `lib/checks.test.ts`, `app/api/plan/route.ts`, `app/api/intake/route.ts`
- **Problem:**
  1. `lib/trio.ts` lines 2–5 import `"./llm"`, `"./checks"`, `"./schemas"`, `"./prompts"` without `.ts` extensions, causing `node --test` to fail with `ERR_MODULE_NOT_FOUND` if any test imports `lib/trio.ts` directly.
  2. Only `lib/checks.test.ts` exists (16 tests). The core agent orchestration loop (`runTrio`), LLM repair/error handling (`chatJSON`), `EventInput`/`MastermindOut` schemas, and both API route handlers have **zero automated tests**.
- **Suggested Fix:**
  1. Add `.ts` extensions to relative imports in `lib/trio.ts` (matching `lib/checks.ts`, `lib/guard.ts`, `lib/llm.ts`, `lib/schemas.ts`).
  2. Support optional dependency injection in `runTrio` (e.g. optional `chat` function defaulting to `chatJSON`) and `chatJSON` (e.g. optional `fetchFn` defaulting to `fetch`, optional `env` override) so both can be thoroughly tested offline with `node --test`.
  3. Add unit & integration test files (`lib/trio.test.ts`, `lib/llm.test.ts`, `lib/schemas.test.ts`, and API route tests if clean under `node --test`) covering:
     - `runTrio`: happy path (pass on round 0), fix loop (revise round 0 → pass round 1), **DA says `"pass"` while automatic check fails → forced `"revise"`** (spec edge case), `MAX_FIX_ROUNDS = 2` termination, `stoppedEarly === true` when deadline cuts off round 0/1 vs `stoppedEarly === false` on final round 2, fenced JSON prompt-injection framing.
     - `chatJSON`: valid first reply, invalid JSON/schema repaired on 2nd attempt, invalid twice → `AgentError`, HTTP 500 → `AgentError`, `TimeoutError` → `AgentError`, non-JSON body → `AgentError`, expired deadline → `AgentError`, missing key/model → `AgentError`.
     - `EventInput` & `MastermindOut`: trimming >8 steps to 8, rejecting <4 steps, rejecting invalid calendar dates/past dates/notes >500/non-positive budget or guests/bad currency.
- **Fix Note:** PR #1 adds tests for the schemas (`lib/schemas.test.ts`), more check cases (`lib/checks.more.test.ts`), the API 400/413/429 paths (`lib/api.test.ts`) and prompt sync (`lib/prompts.test.ts`): 42 tests, up from 16. A `typecheck` script and a CI workflow (lint, typecheck, test, build) were added. Still open: no tests for the `runTrio` loop or `chatJSON` error/repair paths; `lib/trio.ts` imports still lack `.ts` extensions, and there is no coverage report.

---

### BUG-17 — `Describe` speech lifecycle/transcript bugs & `<form key={JSON.stringify(draft)}>` wipes user edits
- **Severity:** High
- **Criterion:** Code Quality / UX
- **Status:** Partial
- **Location:** `app/describe.tsx:56-113`, `app/page.tsx:45, 96-108`
- **Problem:**
  1. `app/describe.tsx`:
     - No `useEffect` cleanup stops `recognition.current` on unmount (leaks active microphone and fires state updates after unmount).
     - `rec.start()` (line 83) is not wrapped in `try/catch`; if the browser throws synchronously (e.g., `InvalidStateError` or permission restriction), `listening` remains stuck at `true`.
     - Clicking `"Fill in the details"` while dictating calls `recognition.current?.stop()` and immediately submits `text` (line 94) without merging `interim`, silently discarding the last spoken phrase that wasn't finalized yet.
  2. `app/page.tsx:97`: `<form key={JSON.stringify(draft)} ...>` remounts the entire `<form>` DOM whenever `draft` changes:
     - If the user already typed a `date` or `budget` and then uses `Describe` to fill `notes` or `eventType`, remounting with `null` fields **wipes out** the user's manual entries.
     - Remounting destroys keyboard focus.
     - Conversely, if the user edits a field and clicks `"Fill in the details"` again and Intake returns the exact same draft, `JSON.stringify(draft)` doesn't change so nothing updates.
- **Suggested Fix:**
  1. In `app/describe.tsx`, add `useEffect(() => () => recognition.current?.stop(), [])`, wrap `rec.start()` in `try/catch` (resetting `listening` and showing an error note on throw), and in `fill()` compute `const fullText = join(text, interim)` (updating `text`, clearing `interim`, and sending `fullText`).
  2. In `app/page.tsx`, switch the 6 event fields to controlled state (or merge non-null `draft` fields into form state) instead of remounting `<form>` via `key={JSON.stringify(draft)}`.
- **Fix Note:** Fixed: `app/describe.tsx` has the unmount cleanup (`recognition.current?.stop()`) and wraps `rec.start()` in `try/catch` with an error note. Partly fixed: `applyDraft` in `app/page.tsx` reads the current form values with `FormData` and keeps typed values for fields the draft did not hear, so a new draft no longer wipes manual edits, but the `<form key={JSON.stringify(draft)}>` is still there, so the form still remounts (loses focus) when a draft arrives. Still open: `fill()` sends only the final `text` to Intake; the pending `interim` phrase is not merged in.

---

### BUG-18 — Security gaps: `/api/intake` bypasses Go quota, missing HTTP security headers, body buffering, IP spoofing cap
- **Severity:** High
- **Criterion:** Security
- **Status:** Partial
- **Location:** `app/api/intake/route.ts:24-45`, `app/api/plan/route.ts:29-31`, `next.config.ts`, `lib/guard.ts:68-70`
- **Problem:**
  1. `app/api/intake/route.ts` does not call `quota(...)` when `usesGoEndpoint()` is true. Once the Go monthly budget (`GO_MAX_MONTHLY_PERCENT`) is reached, `/api/plan` blocks requests with 429 while `/api/intake` continues spending the API key.
  2. `next.config.ts` configures no HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).
  3. Both `/api/plan` and `/api/intake` call `await req.text()` (buffering arbitrarily large request bodies into memory) before checking size, and compare `raw.length` (UTF-16 code units) instead of `Buffer.byteLength(raw, "utf8")`.
  4. `lib/guard.ts:69`: `clientIp(req)` checks `x-real-ip` then `x-forwarded-for` (client-spoofable when `x-real-ip` is absent) without preferring Vercel's `x-vercel-forwarded-for` or bounding key length (a spoofed huge header value gets stored as a key in `hits`).
- **Suggested Fix:**
  1. Export a shared `quota` check (or share one `createQuota()` instance across `/api/plan` and `/api/intake`) and enforce `if (usesGoEndpoint())` quota in `/api/intake` before `takeRun`.
  2. Add `async headers()` in `next.config.ts` setting `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), geolocation=(), microphone=(self)`.
  3. Reject `Number(req.headers.get("content-length")) > MAX_BODY_BYTES` before reading the stream, and check `Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES` after reading.
  4. In `clientIp(req)`, check `x-vercel-forwarded-for` / `x-real-ip` before `x-forwarded-for`, and cap the returned string length (e.g. `.slice(0, 64)`).
- **Fix Note:** Fixed: `/api/intake` now calls `quota(...)` when `usesGoEndpoint()` is true, and `clientIp` reads Vercel-set headers first (`x-vercel-forwarded-for`, then `x-real-ip`). Still open: no HTTP security headers in `next.config.ts`; both routes still read the whole body with `await req.text()` and compare `raw.length` (UTF-16 code units) instead of bytes.

---

### BUG-19 — Efficiency gaps: no client AbortController/Cancel, `createQuota` thundering herd, proxy buffering, $O(n^2)$ filter
- **Severity:** Medium
- **Criterion:** Efficiency
- **Status:** Open
- **Location:** `app/page.tsx:48-82`, `app/describe.tsx:86-113`, `lib/guard.ts:111-122`, `app/api/plan/route.ts:93-95`, `lib/checks.ts:50`
- **Problem:**
  1. Neither `app/page.tsx` nor `app/describe.tsx` passes an `AbortController` signal to `fetch`, and there is no Cancel button during a multi-minute agent run. Users cannot stop an unwanted run without closing the tab, wasting LLM tokens and serverless compute.
  2. `createQuota` (`lib/guard.ts:111-122`) does not deduplicate concurrent in-flight fetches when the 60s cache is cold/expired — parallel requests fire duplicate calls to `USAGE_URL`.
  3. `app/api/plan/route.ts:94` omits `"x-accel-buffering": "no"` and `"cache-control": "no-cache, no-transform"`, which can cause reverse proxies to buffer NDJSON output until the run finishes.
  4. `lib/checks.ts:50` uses `!bad.includes(s)` inside `.filter()` ($O(n^2)$) instead of partitioning valid/invalid slots in a single pass.
- **Suggested Fix:**
  1. Store an `AbortController` ref in `Home` (and `Describe`), abort on unmount, and render a `"Cancel"` button next to the submit button while `running` is true (swallowing `AbortError` cleanly with a `"Cancelled."` status rather than `"Connection lost."`).
  2. Cache `inFlight: Promise<GuardResult | null> | null` in `createQuota` so concurrent callers await the same fetch.
  3. Add `"x-accel-buffering": "no"` and `"cache-control": "no-cache, no-transform"` to `/api/plan`'s response headers.
  4. Partition valid vs invalid schedule slots in one pass in `checkSchedule`.
- **Fix Note:** Not addressed. The server aborts model calls when the client disconnects (`req.signal`), and closing the tab cancels the remaining calls, but there is no client-side Cancel button or `AbortController`, no in-flight dedup in `createQuota`, and no `x-accel-buffering` header. The `bad.includes` filter in `lib/checks.ts` is unchanged.

---

### BUG-20 — Code quality: duplicated route boilerplate, unsafe `EVENT_TIME_ZONE`, stale `README.md`
- **Severity:** Medium
- **Criterion:** Code Quality
- **Status:** Partial
- **Location:** `app/api/plan/route.ts:10-36`, `app/api/intake/route.ts:11-36`, `README.md:39, 59-68`
- **Problem:**
  1. `app/api/plan/route.ts` and `app/api/intake/route.ts` duplicate `MAX_BODY_BYTES`, `TIME_ZONE`, `fail()`, body-size checking, JSON parsing, and `Intl.DateTimeFormat` wrappers.
  2. If `EVENT_TIME_ZONE` is set to an invalid timezone string, `new Intl.DateTimeFormat(..., { timeZone })` throws an uncaught `RangeError` → HTTP 500.
  3. `README.md` is out of sync with the code: line 39 still says `"Per-IP limit; wrong codes count too"` (access codes were removed), and the architecture/file table omits `app/api/intake/route.ts`, `app/describe.tsx`, and `lib/util.ts`.
- **Suggested Fix:**
  1. Extract shared HTTP/date helpers (`fail`, `readJsonBody`, `formatInTimeZone` with fallback to `"Asia/Kuala_Lumpur"` on `RangeError`) into a small `lib/http.ts` module used by both routes.
  2. Update `README.md` to remove the stale access-code mention and document `/api/intake`, `app/describe.tsx`, and `lib/util.ts`.
- **Fix Note:** Fixed: README.md no longer mentions access codes ("Per-IP limit on requests"), and the file table now lists the project files, including `app/api/intake/route.ts`, `app/describe.tsx` and `lib/util.ts`. Still open: the two routes still duplicate their body/JSON/timezone helpers, and an invalid `EVENT_TIME_ZONE` is not caught.

---

### BUG-21 — Problem Statement Alignment: make final plan "ready to use" and intermediate drafts inspectable
- **Severity:** Medium
- **Criterion:** Problem Statement Alignment
- **Status:** Partial
- **Location:** `app/plan-view.tsx:11-63`, `app/page.tsx:116-151`
- **Problem:**
  1. The problem statement specifies *"The goal is a plan that is practical, checked and ready to use."* Currently `PlanView` renders a static bulleted checklist with no checkboxes and no Copy/Export/Print button, so a user cannot check off tasks or take the plan out of the page.
  2. In `app/page.tsx:118`, intermediate Workhorse plans (`ev.type === "plan"`) display only `"Workhorse: plan version 1"` — judges and users cannot inspect what changed between plan v1 and plan v2 after Devil's Advocate sends it back.
- **Suggested Fix:**
  1. In `PlanView`, render checklist items with interactive `<input type="checkbox">` + `<label>` (strikethrough when checked), and add a `"Copy plan"` (Markdown) button + `"Print"` (`window.print()`) button above the final plan (with accessible feedback `"Copied!"` in a `role="status"` region).
  2. In `app/page.tsx:118`, render each `plan` event as a collapsible `<details>` showing summary counts (e.g. `Workhorse: plan version 1 — 6 schedule slots, 5 budget lines, 8 tasks`) that expands to show `<PlanView plan={ev.plan} currency={currency} />` (read-only).
- **Fix Note:** Fixed: the checklist is interactive (checkbox per task, in `app/plan-view.tsx`). Still open: no Copy, Print or Download for the plan, and intermediate Workhorse plan versions in the timeline cannot be inspected.

---

## Round 1 Summary Table (Verified Closed)

| ID | Severity | File(s) | Summary | Status |
|---|---|---|---|---|
| BUG-01 | **Critical** | `lib/llm.ts`, `lib/trio.ts` | JSON schemas are never sent to the LLM | Verified Fixed |
| BUG-02 | **High** | `app/api/plan/route.ts` | `ReadableStream` crashes (`ERR_INVALID_STATE`) on client disconnect/cancel | Verified Fixed |
| BUG-03 | **High** | `lib/checks.ts` | `checkSchedule` misses overlaps with longer earlier slots | Verified Fixed |
| BUG-04 | **High** | `lib/llm.ts` | `extractJson` breaks when trailing prose contains `}` or multiple objects | Verified Fixed |
| BUG-05 | **High** | `lib/llm.ts` | `res.json()` timeouts/errors bypass `AgentError`; empty repair assistant msg | Verified Fixed |
| BUG-06 | **High** | `lib/guard.ts`, `lib/llm.ts` | Empty/non-numeric env vars break rate limits, `ACCESS_UNTIL`, and `AbortSignal.timeout` | Verified Fixed |
| BUG-07 | **High** | `app/page.tsx` | `readStream` drops final line without `\n` and ignores premature stream EOF | Verified Fixed |
| BUG-08 | **High** | `app/globals.css`, `app/page.tsx`, `app/plan-view.tsx` | Dark mode renders black submit button on `#0a0a0a` background | Verified Fixed |
| BUG-09 | **Medium** | `lib/schemas.ts`, `lib/checks.ts` | Impossible calendar dates (`2026-02-31`, `2026-12-35`) pass validation | Verified Fixed |
| BUG-10 | **Medium** | `lib/schemas.ts`, `lib/checks.ts` | Empty `schedule`/`checklist` pass checks; `"owner": null` rejected by Zod | Verified Fixed |
| BUG-11 | **Medium** | `lib/trio.ts`, `lib/llm.ts` | `stoppedEarly` is falsely `true` on final round; LLM calls ignore overall `deadline` | Verified Fixed |
| BUG-12 | **Medium** | `lib/guard.ts`, `app/api/plan/route.ts` | `hits` Map leak & per-request copy; invalid/quota-blocked calls burn daily cap; `Bearer undefined` | Verified Fixed |
| BUG-13 | **Medium** | `lib/trio.ts`, `lib/checks.ts` | Duplicate failed-check issues in review; `Math.floor` turns small per-guest cost into `0` | Verified Fixed |
| BUG-14 | **Low** | `app/page.tsx`, `app/plan-view.tsx` | Form/UI edge cases (`min` date, whitespace currency, `max` bounds, `Step.id` keys, empty `<ol>`, final `risks`) | Verified Fixed |

---

## Detailed Findings

### BUG-01 — JSON schemas are never sent to the LLM
- **Severity:** Critical
- **Status:** Fixed
- **Location:** `lib/llm.ts:14-36, 48-81`, `lib/trio.ts:45, 50, 60`
- **Problem:**
  All three prompts in `agent-trio-prompts.md` end with `"Return only JSON that matches the schema."`, but neither `chatJSON` nor `runTrio` ever sends the schema definition to the model (not in the prompt text, and not via `response_format`). The prompts themselves do not list field names (`summary`, `assumptions`, `steps[].doneWhen`, `schedule[].start/end/activity`, `budget[].category/amount/note`, `checklist[].task/dueBy`, `verdict`, `issues[].severity/section/problem/fix`, `risks`).
  On the first call, the model has to guess key names and will fail Zod parsing. Worse, when top-level keys are missing, Zod's error only reports missing top-level keys without nested property definitions, so the single repair retry is also likely to fail and throw `"The model returned invalid JSON twice."`.
- **Suggested Fix:**
  Inside `chatJSON`, generate the JSON Schema with Zod v4's built-in `z.toJSONSchema(schema, { io: "input" })` (note: `{ io: "input" }` is required because `MastermindOut` uses `.transform(...)`) and include it in the system prompt (e.g. `system + "\n\nRequired JSON Schema:\n```json\n" + JSON.stringify(jsonSchema) + "\n```"`). Optionally also test whether the OpenCode endpoint accepts `response_format: { type: "json_object" }`.
- **Fix Note:** Fixed before this review landed, a different way: `lib/prompts.ts` ends each system prompt with a hand-written "JSON shape" block (field names, types, enums, formats) built from shared constants next to the schemas, plus a note on what each input field means. Chose this over `z.toJSONSchema` because it is shorter and readable for a small model, and it states the formats (HH:MM, YYYY-MM-DD, whole numbers) a JSON Schema would leave implicit. Logged as v1 in `PROMPTS.md`. Ceiling: the shape text must be kept in step with `lib/schemas.ts` by hand. No unit test (prompt text); verified by type check.

---

### BUG-02 — `ReadableStream` crashes with `ERR_INVALID_STATE` when client disconnects or cancels
- **Severity:** High
- **Status:** Fixed
- **Location:** `app/api/plan/route.ts:46-59`
- **Problem:**
  When a user closes the tab or cancels the response stream, `req.signal` aborts `runTrio`, which throws `AbortError`. The `catch` block unconditionally calls `emit(...)` → `controller.enqueue(...)`, and `finally` calls `controller.close()`. Once the stream has been cancelled, both calls throw `TypeError [ERR_INVALID_STATE]: Controller is already closed`. Additionally, there is no `cancel()` callback on `ReadableStream` to abort an internal `AbortController` if the stream is cancelled without `req.signal` firing immediately.
- **Suggested Fix:**
  Create a local `AbortController` linked to `req.signal` and to the stream's `cancel()` callback, plus a `let closed = false` flag. In `emit`, return early if `closed || ac.signal.aborted` (and catch enqueue errors just in case). In `catch`, do not emit an error event if aborted. In `finally`, only call `controller.close()` when `!closed` (setting `closed = true`).
- **Fix Note:** `app/api/plan/route.ts`: a local `AbortController` linked to `req.signal` and to the stream's new `cancel()`; a `closed` flag; `emit` returns early when closed or aborted and catches enqueue errors; no error event after an abort; `controller.close()` runs once inside a try. The abort signal is what `runTrio` now gets, so cancelling the stream also stops the model calls. Verified by type check and build (a disconnect test needs a live model).

---

### BUG-03 — `checkSchedule` misses overlaps with longer earlier slots
- **Severity:** High
- **Status:** Fixed
- **Location:** `lib/checks.ts:49-56`
- **Problem:**
  After sorting by `start`, the loop only compares `cur` (`sorted[i]`) against `prev` (`sorted[i - 1]`):
  ```ts
  const prev = sorted[i - 1];
  const cur = sorted[i];
  if (cur.start < prev.end) { ... }
  ```
  Counterexample:
  - Slot A: `09:00–17:00`
  - Slot B: `10:00–11:00`
  - Slot C: `12:00–13:00`
  The loop flags A overlapping B, then compares C (`12:00`) against B (`11:00`) and completely misses that A (`09:00–17:00`) also overlaps C (`12:00–13:00`).
- **Suggested Fix:**
  Track the slot with the latest `end` time seen so far:
  ```ts
  let latest = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur.start < latest.end) {
      failures.push({ section: "schedule", problem: `"${latest.activity}" (ends ${latest.end}) overlaps "${cur.activity}" (starts ${cur.start}).` });
    }
    if (cur.end > latest.end) latest = cur;
  }
  ```
  Add a unit test in `lib/checks.test.ts` covering a long slot encompassing multiple shorter slots.
- **Fix Note:** `lib/checks.ts`: overlap loop now compares each slot with the latest-ending slot so far. Test: "one long slot overlapping several" (09:00 to 17:00 against two inner slots gives 2 overlap failures).

---

### BUG-04 — `extractJson` fails when prose after JSON contains `}` or multiple JSON objects appear
- **Severity:** High
- **Status:** Fixed
- **Location:** `lib/llm.ts:39-45`
- **Problem:**
  `extractJson` takes `clean.indexOf("{")` through `clean.lastIndexOf("}")`. If the model appends prose containing a brace (e.g., `"Updated {contingency} to balance."`) or emits two JSON blocks, `JSON.parse` fails with `SyntaxError` even though the first JSON object was valid. Unclosed `<think>` tags (e.g. if output was cut off) or `<thought>...</thought>` tags are also not stripped.
- **Suggested Fix:**
  Write a balanced-brace scanner that tracks string literals (`"..."`) and escape sequences (`\"`, `\\`) to extract complete top-level `{...}` blocks in order, parsing the first valid one (matching the spec: *"Take the first `{...}` block from the reply"*). Add unit tests for `extractJson` (trailing prose with `}`, braces inside string values, `<think>` blocks, multiple JSON blocks).
- **Fix Note:** `lib/llm.ts`: `extractJson` is now a balanced-brace scanner that tracks strings and escapes, returns the first top-level block that parses, and skips invalid ones such as `{contingency}`. Strips `<think>`/`<thought>` blocks, including an unclosed one. Test: "extractJson" covers prose braces, braces inside strings, escaped quotes, think tags, several blocks and no JSON.

---

### BUG-05 — `res.json()` timeouts/errors bypass `AgentError`; empty repair assistant message
- **Severity:** High
- **Status:** Fixed
- **Location:** `lib/llm.ts:18-35, 70-77`
- **Problem:**
  1. `.catch(...)` only wraps `fetch(...)`, which resolves as soon as HTTP headers arrive. If the model stalls while streaming/sending the response body, `AbortSignal.timeout(TIMEOUT_MS)` triggers during `await res.json()`, throwing a raw `TimeoutError` that bypasses `AgentError` and surfaces as a generic error to the client instead of `"Model took longer than ...s."`. Non-JSON upstream 200 responses also throw an unhandled `SyntaxError`.
  2. In `chatJSON`, if `first` is `""` (empty string), the repair call sends `{ role: "assistant", content: "" }`, which several OpenAI-compatible gateways reject with HTTP 400.
- **Suggested Fix:**
  1. Wrap both `fetch(...)` and `await res.json()` in a single `try/catch` that translates `TimeoutError` into `AgentError` and converts malformed upstream JSON into `AgentError("Model returned a non-JSON HTTP response.")`.
  2. In `chatJSON`, pass `content: first || "(empty response)"` on the repair retry (or truncate very long garbage replies).
- **Fix Note:** `lib/llm.ts`: `fetch` and `res.json()` sit in one try/catch: `TimeoutError` becomes `AgentError("Model took longer than Ns.")`, `SyntaxError` becomes `AgentError("Model returned a non-JSON HTTP response.")`, client aborts are rethrown. A non-string `content` reads as `""`. The repair retry echoes `first.slice(0, 4000) || "(empty response)"`. Verified by type check (needs a live model to exercise).

---

### BUG-06 — Empty or non-numeric env vars break rate limits, `ACCESS_UNTIL`, and `AbortSignal.timeout`
- **Severity:** High
- **Status:** Fixed
- **Location:** `lib/guard.ts:15-20, 31`, `lib/llm.ts:4-8, 28`
- **Problem:**
  1. `Number(env.RATE_LIMIT_PER_HOUR ?? 6)`, `Number(env.MAX_RUNS_PER_DAY ?? 150)`, `Number(process.env.LLM_TIMEOUT_MS ?? 40_000)`, and `Number(process.env.LLM_MAX_TOKENS ?? 3000)` misbehave on blank (`""`) or invalid values:
     - Blank `""` passes `??` and becomes `0`: blocks 100% of users with HTTP 429 (`recent.length >= 0` / `count >= 0`), makes `AbortSignal.timeout(0)` time out immediately, or sends `max_tokens: 0`.
     - Non-numeric strings become `NaN`: `recent.length >= NaN` and `count >= NaN` are always `false` (**silently disabling rate limiting**, fail-open), and `AbortSignal.timeout(NaN)` throws `RangeError`.
  2. In `lib/guard.ts:31`, if `ACCESS_UNTIL` is malformed (e.g. a typo in ISO date), `new Date(cfg.accessUntil)` is `Invalid Date`, so `now > new Date(cfg.accessUntil)` evaluates to `false` — **failing open** instead of closing the demo.
  3. In `lib/guard.ts:34`, whitespace-only `ACCESS_CODE="   "` is truthy and passes the missing-config check.
  4. In `lib/llm.ts:4-8`, `BASE_URL`, `MODEL`, `TIMEOUT_MS`, `MAX_TOKENS`, and `REASONING_EFFORT` are read once at module load while `OPENCODE_API_KEY` is read per call; reading them consistently makes config and tests cleaner.
- **Suggested Fix:**
  Add a helper `positiveInt(raw: string | undefined, fallback: number)` that returns `fallback` unless `raw?.trim()` parses to a finite positive integer (just like `MAX_MONTHLY_PERCENT` in `route.ts`). For `cfg.accessUntil`, trim first; if non-empty and `Number.isNaN(cutoff.getTime())`, return `{ ok: false, status: 503, error: "Server is misconfigured (invalid ACCESS_UNTIL)." }`. Trim `ACCESS_CODE` before checking `!code`. Add unit tests for blank/malformed env vars.
- **Fix Note:** New `lib/util.ts` `positiveInt(raw, fallback)` (blank, `0`, non-numeric all fall back). Used for `RATE_LIMIT_PER_HOUR`, `MAX_RUNS_PER_DAY`, `LLM_TIMEOUT_MS`, `LLM_MAX_TOKENS`. `ACCESS_CODE` and `ACCESS_UNTIL` are trimmed (blank means unset); a malformed `ACCESS_UNTIL` returns 503 (fails closed). `lib/llm.ts` reads all its config per call via `llmConfig()`. Test: "guard: env parsing fails safe".

---

### BUG-07 — `readStream` drops final line without `\n` and silently swallows premature EOF
- **Severity:** High
- **Status:** Fixed
- **Location:** `app/page.tsx:14-25, 54-64`
- **Problem:**
  1. `res.body!` will throw `TypeError` if `res.body` is null.
  2. When `done` is `true`, any leftover JSON in `buffer` without a trailing `\n` is discarded.
  3. If the server terminates mid-stream (e.g. Vercel hits `maxDuration` or proxy drops connection cleanly without an error chunk), `readStream` exits cleanly without receiving a `done` or `error` event. `running` flips to `false`, `error` remains `""`, and the user sees a half-finished timeline with no error message and no plan.
  4. On `!res.ok` (line 56), `setError(j.error)` sets `undefined` if a non-200 JSON payload does not contain an `error` string.
- **Suggested Fix:**
  Guard `if (!res.body) throw new Error("Empty response stream.");`. After the read loop, parse `buffer.trim()` if non-empty. Track `let finished = false` (set on `ev.type === "done" || ev.type === "error"`); after `readStream`, if `!finished`, call `setError("The request ended before the plan finished. Please try again.")`. On `!res.ok`, use `setError(typeof j?.error === "string" && j.error ? j.error : \`Request failed (${res.status}).\`)`.
- **Fix Note:** `app/page.tsx`: `readStream` guards a null body, parses a final line without `\n`, and returns whether a `done` or `error` event arrived; if not, the UI shows "The request ended before the plan finished." Non-OK responses fall back to `Request failed (status).` when there is no string `error`. Verified by type check, lint and build.

---

### BUG-08 — Dark mode breaks UI contrast (black submit button on `#0a0a0a` background)
- **Severity:** High
- **Status:** Fixed
- **Location:** `app/globals.css:15-20`, `app/page.tsx:8, 85, 90, 115`, `app/plan-view.tsx:21, 36, 42`
- **Problem:**
  `globals.css` switches `body` background to `#0a0a0a` under `@media (prefers-color-scheme: dark)`, while `page.tsx` and `plan-view.tsx` have no `dark:` classes. In particular, the submit button uses `bg-black text-white` with no border — making it virtually invisible against `#0a0a0a` for dark-mode users (default on many judges' laptops). Input borders, alert banners, and table borders also lose contrast.
- **Suggested Fix:**
  Either add proper `dark:` Tailwind classes across `page.tsx` and `plan-view.tsx` (e.g., `dark:bg-white dark:text-black` on the submit button, `dark:border-zinc-700 dark:bg-zinc-900` on inputs, `dark:bg-red-950 dark:text-red-200`, `dark:bg-amber-950 dark:text-amber-200`), or remove the dark-mode media query in `globals.css` so the app renders consistently in a crisp light theme.
- **Fix Note:** `app/globals.css`: removed the dark-mode media query and set `color-scheme: light`, so the page, native inputs and the black submit button always render on white. Chose the light-only fix over adding `dark:` classes everywhere. Verified by build.

---

### BUG-09 — Impossible calendar dates pass both API input validation and checklist date checks
- **Severity:** Medium
- **Status:** Fixed
- **Location:** `lib/schemas.ts:6`, `lib/checks.ts:9, 60-67`
- **Problem:**
  Both `IsoDate` in `lib/schemas.ts` and `ISO_DATE` in `lib/checks.ts` only check `/^\d{4}-\d{2}-\d{2}$/` plus string comparisons (`<`, `>`). Impossible dates like `"2026-02-31"` or `"2026-12-35"` (for a Jan 2027 event) pass both checks.
- **Suggested Fix:**
  Add a shared `isRealIsoDate(s: string): boolean` helper:
  ```ts
  export function isRealIsoDate(s: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  ```
  Use it in `IsoDate` (via `.refine(isRealIsoDate, "Invalid calendar date")`) and in `checkChecklist`. Add a test case for `"2026-02-31"` / `"2026-12-32"`.
- **Fix Note:** `lib/util.ts` `isRealIsoDate` (UTC round-trip). Used by `IsoDate` in `lib/schemas.ts` (API input) and by `checkChecklist`. Test: "real calendar dates" (2026-02-31 and 2026-12-32 rejected, 2028-02-29 accepted, a 2026-11-31 checklist date fails). Live: the API rejects `2026-02-31` with 400.

---

### BUG-10 — Empty `schedule`/`checklist` pass checks; `"owner": null` fails Zod
- **Severity:** Medium
- **Status:** Fixed
- **Location:** `lib/schemas.ts:33-56`, `lib/checks.ts:43-67`
- **Problem:**
  1. `Plan` does not require `.min(1)` on `schedule`, `budget`, or `checklist`, and `checkSchedule` / `checkChecklist` return 0 failures when given empty arrays `[]`. If Workhorse outputs `schedule: []` or `checklist: []`, all automatic checks pass.
  2. `owner: z.string().optional()` rejects `"owner": null`, which LLMs frequently emit for optional JSON keys, wasting a retry.
- **Suggested Fix:**
  Add `.min(1)` to `schedule`, `budget`, and `checklist` in `Plan` (and/or add empty-section checks in `runChecks`), and allow nullable optional owners (`z.string().nullish().transform((v) => v ?? undefined)` — note: check compatibility with `z.toJSONSchema(schema, { io: "input" })`!).
- **Fix Note:** `lib/checks.ts`: an empty schedule or checklist is now a failure (budget was already caught by the sum check), so it goes back to the Workhorse through the normal loop instead of burning the JSON repair retry. `owner` is `z.string().nullish()` in `lib/schemas.ts`. Test: "empty sections" part of the schedule test.

---

### BUG-11 — `stoppedEarly` is falsely `true` on the final round; LLM calls ignore `deadline`
- **Severity:** Medium
- **Status:** Fixed
- **Location:** `lib/trio.ts:70-75`, `lib/llm.ts:14-36`
- **Problem:**
  1. In `lib/trio.ts:72`, `stoppedEarly: outOfTime && review.verdict === "revise"` does not check `round < MAX_FIX_ROUNDS`. On the final allowed round (`round === MAX_FIX_ROUNDS`), even when every allowed fix round completed normally, if `outOfTime` happens to be true, the UI falsely warns `"stopped early to stay within the time limit"`.
  2. `deadline` is never passed to `chatJSON`/`complete`, so a slow round started with e.g. 95s left can run 2×Workhorse (80s) + 2×DA (80s) = 160s and hit Vercel's hard 300s kill mid-stream instead of stopping cleanly before `deadline`.
- **Suggested Fix:**
  1. Change to `stoppedEarly: outOfTime && round < MAX_FIX_ROUNDS && review.verdict === "revise"`.
  2. Pass `deadline` into `chatJSON`/`complete` and cap each call's timeout to `Math.min(timeoutMs, Math.max(1_000, deadline - Date.now()))` (or fail fast with `AgentError` if `deadline - Date.now() <= 1_000`).
- **Fix Note:** `lib/trio.ts`: `stoppedEarly = verdict === "revise" && !lastRound && outOfTime`. `deadline` now flows into `chatJSON` and `complete`; each call's timeout is `min(LLM_TIMEOUT_MS, deadline - now)` and it fails fast with `AgentError` below 1s. Verified by type check.

---

### BUG-12 — `hits` Map leak & full copy per request; invalid/quota-rejected calls burn daily quota; `Bearer undefined`
- **Severity:** Medium
- **Status:** Fixed
- **Location:** `lib/guard.ts:42-43, 64-66, 88-114`, `app/api/plan/route.ts:25-42`
- **Problem:**
  1. `hits = new Map(hits).set(ip, [...recent, t])` never removes expired IP entries and clones the entire Map on every request ($O(N)$ memory and CPU growth).
  2. `clientIp(req)` uses `??` on `x-real-ip` and `x-forwarded-for?.split(",")[0].trim()`. An empty string `""` stops `??` and puts the request in a `""` bucket instead of falling back to the next header or `"unknown"`.
  3. In `app/api/plan/route.ts`, `guard(...)` increments `maxRunsPerDay` BEFORE `quota(...)` and BEFORE validating JSON / `EventInput` / `date >= today`. So a 400 validation mistake or a 429 quota block consumes daily run budget.
  4. In `lib/guard.ts:88-96`, if `OPENCODE_API_KEY` is missing (`undefined`), `fetchVerdict` sends `Authorization: Bearer undefined` over the network and caches the fail-open `{ ok: true }` for 60s. Also, transient fetch errors are cached for a full 60s.
- **Suggested Fix:**
  1. Mutate `hits` in place (or prune expired IPs on write / periodically) instead of cloning the full Map every call.
  2. Use `||` after `.trim()` in `clientIp(req)`.
  3. Split `guard` (or check access code + per-IP rate first, then validate body + `quota`, and only increment `maxRunsPerDay` once the request is actually starting a run).
  4. In `createQuota`, if `!key`, return `{ ok: true }` immediately without fetching or caching (so `llm.ts` returns the clear missing-key error), and consider a shorter cache TTL (or no cache) on transient fetch failures.
- **Fix Note:** `lib/guard.ts`: (1) `hits` is mutated in place and pruned of idle IPs above 1,000 entries; (2) `clientIp` uses `||` after trim; (3) `createGuard()` now returns `{ check, takeRun }`; `route.ts` runs check, then body validation, then the quota, then `takeRun`, so bad input and quota refusals no longer spend daily runs; (4) `createQuota` returns ok without a network call when there is no key, and caches only real readings, so a transient failure is retried on the next request. Tests: updated guard test, "clientIp skips blank headers", "quota: no key skips the call; failures are not cached".

---

### BUG-13 — Duplicate failed-check issues in `review.issues`; `Math.floor` hides sub-1-unit per-guest costs
- **Severity:** Medium
- **Status:** Fixed
- **Location:** `lib/trio.ts:62-66`, `lib/checks.ts:70`
- **Problem:**
  1. Devil's Advocate is prompted to always report every failed automatic check as a high-severity issue, and `lib/trio.ts:63-66` also prepends every item from `checks.failures` to `issues`. Whenever an automatic check fails and DA follows instructions, every failed check appears twice in `review.issues` (in the UI timeline and in the Workhorse retry payload).
  2. In `lib/checks.ts:70`, `Math.floor(input.budget / input.guests)` turns e.g. `MYR 200` for `500` guests into `"Total budget per guest: MYR 0."` instead of `MYR 0.40`.
- **Suggested Fix:**
  1. When pasting/tuning prompts (and in `trio.ts`), either tell DA not to repeat `checks.failures` (only report *additional* issues not already caught by automatic checks) or deduplicate/tag them so each problem appears once.
  2. Format `perGuest` cleanly: e.g. `const raw = input.budget / input.guests; const perGuest = Number.isInteger(raw) ? String(raw) : raw.toFixed(2);`.
- **Fix Note:** (1) Devil's Advocate prompt now says code already adds failed checks as high issues, so do not repeat them (`lib/prompts.ts`, `agent-trio-prompts.md`, logged as v2 in `PROMPTS.md`). (2) Per-guest warning shows two decimals when not whole. Test: "per-guest decimals" (MYR 200 / 500 guests gives `MYR 0.40`).

---

### BUG-14 — Form & UI edge cases (`min` date, whitespace currency, `max` bounds, `Step.id` keys, empty `<ol>`, missing `risks` in final section)
- **Severity:** Low
- **Status:** Fixed
- **Location:** `app/page.tsx:40, 44, 79-82, 92-109, 111-122`, `app/plan-view.tsx:74`
- **Problem:**
  1. `app/page.tsx:79`: Setting `min` only in `onFocus` leaves `min` unset until focus (autofill or direct date-picker icon click can miss it). Using `useEffect` to set `today` state after mount is the Next.js 16 `cacheComponents`-safe pattern and ensures `min` is present immediately after hydration.
  2. `app/page.tsx:40, 44`: `String(f.get("currency") || "MYR")` does not `.trim()`, so `"   "` fails server validation and clears the displayed currency header.
  3. `app/page.tsx:80, 82`: `budget` and `guests` inputs lack `max={10000000}` and `max={100000}` matching `EventInput`.
  4. `app/page.tsx:92-109`: While Mastermind is running, `events` contains only `{ type: "status" }`, so `"How the agents worked"` renders an empty `<ol>` with a stray vertical border line. Either show the live status item inside the list or render the section only when at least one non-status event exists.
  5. `app/page.tsx:111-122`: The final `"Your plan"` section displays `warnings` and unresolved-issues notice, but does not surface `done.result.review.risks` (important for infeasible/tiny-budget runs per `agent-trio-prompts.md`).
  6. `app/plan-view.tsx:74`: `key={s.id}` can collide if Mastermind outputs duplicate IDs; use `key={`${s.id}-${idx}`}`.
- **Fix Note:** `app/page.tsx`: (1) `min` comes from `useSyncExternalStore` ("" on the server, today on the client), so it is set right after hydration without reading the time during prerender; (2) currency is trimmed, falling back to MYR; (3) `max` on budget and guests matches `EventInput`; (4) the timeline shows a live "<agent> is working…" row and is hidden when only status events exist; (5) the final plan shows `review.risks` in a red box; (6) `app/plan-view.tsx` step keys are `${id}-${index}`. Verified by lint and build.

---

## Pre-Launch Notes (Expected / Informational)
- ~~`lib/prompts.ts` intentionally still contains `TODO: paste` placeholders~~ Prompts were pasted at 12:30 (see `PROMPTS.md`).
- `app/layout.tsx` fetches Google Fonts (`Geist`, `Geist_Mono`), which causes `npm run build` to fail in offline environments (works on Vercel / online machines).

---

## Coder Update Log

> _Coder: add a dated entry below after fixing bugs and re-running `npm test`, `npx tsc --noEmit`, and `npm run lint`._

- **2026-12-09 (all 14 fixed):** BUG-01 to BUG-14 fixed as noted above. New file `lib/util.ts`. `npm test`: 12/12 pass (6 new tests). `npx tsc --noEmit`: pass. `npm run lint`: pass. `npm run build`: pass (online; the Google Fonts note below still applies offline). Live check on the dev server: `2026-02-31` rejected with 400; a valid request starts the Mastermind and stops with the missing-key message, since `.env.local` has no `OPENCODE_API_KEY` yet. Not yet tested end to end with a real model: BUG-02 (disconnect), BUG-05 (stalled body) and BUG-11 (deadline) need a live key to exercise. Ready for re-review.
- **2026-12-09 (PR #1, `fix/a11y-tests`):** Round 2 statuses updated from the code on this branch: BUG-15 Fixed; BUG-16, 17, 18, 20, 21 Partial; BUG-19 Open. `npm test`: 42/42 pass. Lint, typecheck and build pass.
