import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MASTERMIND_PROMPT, WORKHORSE_PROMPT, DEVILS_ADVOCATE_PROMPT, INTAKE_PROMPT, PLACEHOLDER } from "./prompts.ts";

const PROMPTS = { MASTERMIND_PROMPT, WORKHORSE_PROMPT, DEVILS_ADVOCATE_PROMPT, INTAKE_PROMPT };
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const changelog = readFileSync(new URL("../PROMPTS.md", import.meta.url), "utf8");

test("README.md shows every prompt verbatim", () => {
  for (const [name, text] of Object.entries(PROMPTS)) {
    assert.ok(readme.includes("```text\n" + text + "\n```"), `${name} in README.md is out of date with lib/prompts.ts`);
  }
});

test("no prompt is still a placeholder", () => {
  for (const [name, text] of Object.entries(PROMPTS)) assert.ok(!text.startsWith(PLACEHOLDER), name);
});

test("reviewer and builder rules from PROMPTS.md v4 are in the prompts", () => {
  const workhorseRule = "The schedule lists only what happens on the event day.";
  const reviewerRule = 'From round 1 on, check only whether each of "previousIssues" is fixed';
  assert.ok(WORKHORSE_PROMPT.includes(workhorseRule) && changelog.includes(workhorseRule));
  assert.ok(DEVILS_ADVOCATE_PROMPT.includes(reviewerRule) && changelog.includes(reviewerRule));
  assert.match(DEVILS_ADVOCATE_PROMPT, /event\.today/);
});

test("reviewer rule from PROMPTS.md v5 is in the prompt", () => {
  const riskRule = 'Keep any risk from "previousRisks" that still applies.';
  assert.ok(DEVILS_ADVOCATE_PROMPT.includes(riskRule) && changelog.includes(riskRule));
});
