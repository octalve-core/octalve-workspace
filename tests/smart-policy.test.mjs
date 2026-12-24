import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canAccess,
  transition,
  tokenMatches,
  vectorText,
  modelValid,
  category,
  cleanText,
  boundedJson,
  sameOrigin,
} from "../src/lib/smart/policy.ts";
const ticket = {
  client_id: "client-a",
  assignee_id: "staff-a",
  status: "OPEN",
};
test("two unrelated clients, staff and managers are isolated", () => {
  for (const role of ["CLIENT", "STAFF", "PROJECT_MANAGER"])
    assert.equal(canAccess({ id: "unrelated", role }, ticket), false);
  assert.equal(canAccess({ id: "client-a", role: "CLIENT" }, ticket), true);
  assert.equal(canAccess({ id: "staff-a", role: "STAFF" }, ticket), true);
  assert.equal(canAccess({ id: "admin", role: "SUPER_ADMIN" }, ticket), true);
});
test("client cannot resolve or assign tickets, only reopen own resolved ticket", () => {
  assert.equal(
    transition({ id: "client-a", role: "CLIENT" }, ticket, "RESOLVED"),
    false,
  );
  assert.equal(
    transition(
      { id: "client-a", role: "CLIENT" },
      { ...ticket, status: "RESOLVED" },
      "REOPENED",
    ),
    true,
  );
  assert.equal(
    transition(
      { id: "client-b", role: "CLIENT" },
      { ...ticket, status: "RESOLVED" },
      "REOPENED",
    ),
    false,
  );
});
test("service token fails closed and checks length", () => {
  const secret = "a".repeat(32);
  assert.equal(tokenMatches("Bearer " + secret, secret), true);
  for (const t of [null, "Bearer b", "Bearer " + secret + "x"])
    assert.equal(tokenMatches(t, secret), false);
  assert.equal(tokenMatches("Bearer short", "short"), false);
});
test("vector shape and finite values are enforced", () => {
  assert.doesNotThrow(() => vectorText(Array(768).fill(0.1)));
  for (const v of [
    [],
    Array(768).fill(0),
    Array(768).fill(NaN),
    Array(768).fill("0.1"),
    Array(769).fill(0.1),
  ])
    assert.throws(() => vectorText(v));
});
test("invalid input is rejected", () => {
  assert.throws(() => category("admin"));
  assert.throws(() => cleanText({}, "20"));
  assert.throws(() => cleanText("  ", 20));
});
test("bounded body and origin protection", async () => {
  assert.equal(
    sameOrigin(
      new Request("https://workspace.example/api", {
        headers: { origin: "https://evil.example" },
      }),
    ),
    false,
  );
  await assert.rejects(
    boundedJson(
      new Request("https://workspace.example", {
        method: "POST",
        body: "a".repeat(500),
      }),
      100,
    ),
  );
});

test("only explicitly supported embedding models are accepted", () => {
  assert.equal(modelValid("text-embedding-3-small"), true);
  assert.equal(modelValid("gemini-embedding-001"), true);
  assert.equal(modelValid("arbitrary"), false);
});
