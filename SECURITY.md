# Security

## Reporting a vulnerability

Please report security issues privately through GitHub's "Report a vulnerability" (Security tab) on this repository rather than in a public issue. Include steps to reproduce. This is a hackathon demo, so fixes are best effort.

## How the app protects itself

- **Validated input:** every API request body is parsed with zod (`lib/schemas.ts`); invalid input gets a 400, past event dates are refused, and model output is validated with zod before use.
- **Size limit:** request bodies over 8 KB get a 413 before they are parsed.
- **Abuse limits:** per-IP hourly rate limit, daily run cap, a demo cut-off date and a model-usage check (`lib/guard.ts`). The client IP comes only from headers Vercel sets.
- **Secrets:** the model API key is read only on the server and never sent to the browser. `.env*` files are ignored by git and Vercel; `.env.example` is committed empty and a test checks it holds no real key. CI runs without secrets.
- **Prompt injection:** user input reaches the models as fenced JSON marked as data, and code-level checks override the models on budget, time and date facts.

## Known limits

- Rate-limit and daily-cap counters are in memory, so they apply per serverless instance. For a hard global cap, add a Vercel Firewall rate-limit rule or a shared store such as Redis.
- The usage check fails open if the usage endpoint is unreachable; the provider's own plan allowance is the hard ceiling.
