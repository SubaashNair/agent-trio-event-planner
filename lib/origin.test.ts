import { test } from "node:test";
import assert from "node:assert/strict";
import { isSameOrigin } from "./origin.ts";

const req = (headers: Record<string, string>) =>
  new Request("http://localhost:3000/api/plan", { method: "POST", headers });

test("isSameOrigin: no Origin header is allowed (curl, tests)", () => {
  assert.equal(isSameOrigin(req({ host: "localhost:3000" })), true);
  assert.equal(isSameOrigin(req({})), true);
});

test("isSameOrigin: same host is allowed", () => {
  assert.equal(isSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000" })), true);
  assert.equal(
    isSameOrigin(
      req({ origin: "https://app.example.com", host: "internal:8080", "x-forwarded-host": "app.example.com" }),
    ),
    true,
  );
});

test("isSameOrigin: different host is refused", () => {
  assert.equal(isSameOrigin(req({ origin: "https://evil.example", host: "localhost:3000" })), false);
  assert.equal(isSameOrigin(req({ origin: "http://localhost:4000", host: "localhost:3000" })), false);
  assert.equal(isSameOrigin(req({ origin: "null", host: "localhost:3000" })), false);
});
