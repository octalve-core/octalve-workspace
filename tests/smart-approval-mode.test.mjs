import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalMode, mayReview } from "../src/lib/smart/approval-mode.ts";

test("approval mode is explicit and fails closed", () => {
  assert.equal(approvalMode("single"), "single");
  for (const value of ["dual", "", "SINGLE", "invalid"]) assert.equal(approvalMode(value), "dual");
});
test("self-review is allowed only in single mode; deleted authors and finalized requests never qualify", () => {
  assert.equal(mayReview("single", "admin", "admin", "PENDING"), true);
  assert.equal(mayReview("dual", "admin", "admin", "PENDING"), false);
  assert.equal(mayReview("dual", "second", "admin", "PENDING"), true);
  for (const mode of ["single", "dual"]) {
    assert.equal(mayReview(mode, "admin", null, "PENDING"), false);
    for (const status of ["APPLIED", "REJECTED"]) assert.equal(mayReview(mode, "admin", "admin", status), false);
  }
});
