import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveWorkspaceAuthOrigins } from "../src/lib/auth-origins.ts";

test("public auth stays on the custom domain, independent of hosting project name", () => {
  assert.deepEqual(resolveWorkspaceAuthOrigins({}), {
    baseURL: "https://workspace.octalve.com",
    trustedOrigins: ["https://workspace.octalve.com"],
  });
});

test("verified explicit aliases and the exact deployment origin are accepted and deduplicated", () => {
  assert.deepEqual(resolveWorkspaceAuthOrigins({
    BETTER_AUTH_URL: "https://workspace.octalve.com/",
    BETTER_AUTH_TRUSTED_ORIGINS: " https://octalve-workspace.vercel.app, https://workspace.octalve.com ",
    VERCEL_URL: "workspace-preview-example.vercel.app",
  }).trustedOrigins, [
    "https://workspace.octalve.com",
    "https://octalve-workspace.vercel.app",
    "https://workspace-preview-example.vercel.app",
  ]);
});

test("local verification works without granting remote insecure origins", () => {
  assert.equal(resolveWorkspaceAuthOrigins({ BETTER_AUTH_URL: "http://localhost:3003" }).baseURL, "http://localhost:3003");
  assert.throws(() => resolveWorkspaceAuthOrigins({ BETTER_AUTH_URL: "http://evil.example" }));
});

test("malformed, wildcard, credentialed and non-origin values fail closed", () => {
  for (const value of ["https://*.vercel.app", "https://workspace.octalve.com.evil.example/path", "https://workspace.octalve.com@evil.example", "https://workspace.octalve.com?x=1", "https://workspace.octalve.com#x", "javascript:alert(1)", "https://evil.example\\x"]) {
    assert.throws(() => resolveWorkspaceAuthOrigins({ BETTER_AUTH_TRUSTED_ORIGINS: value }));
  }
  assert.throws(() => resolveWorkspaceAuthOrigins({ VERCEL_URL: "*.vercel.app" }));
});
