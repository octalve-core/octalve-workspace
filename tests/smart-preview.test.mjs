import assert from "node:assert/strict";
import { test } from "node:test";
import { isIsolatedPreview, resolveDatabaseUrl, previewAuthSecret } from "../src/lib/database-target.ts";
import { resolveWorkspaceAuthOrigins } from "../src/lib/auth-origins.ts";

const prod = "postgresql://user:synthetic@ep-prod.us-east-1.aws.neon.tech/neondb?sslmode=require";
const stage = "postgresql://user:synthetic@ep-staging-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require";
const env = {
  VERCEL_ENV: "preview",
  DATABASE_URL: prod,
  SMART_STAGING_DATABASE_URL: stage,
  SMART_STAGING_DATABASE_ENDPOINT: "ep-staging",
};
test("production and local runtime preserve existing database behavior", () => {
  assert.equal(resolveDatabaseUrl({ VERCEL_ENV: "production", DATABASE_URL: prod }), prod);
  assert.equal(resolveDatabaseUrl({ DATABASE_URL: "file:./test.db" }), "file:./test.db");
});
test("isolated previews require explicit URL and matching endpoint, never inherit defaults", () => {
  assert.equal(resolveDatabaseUrl(env), stage);
  assert.throws(() => resolveDatabaseUrl({ VERCEL_ENV: "preview", DATABASE_URL: prod }));
  for (const url of [prod, stage.replace("sslmode=require","sslmode=disable"), stage.replace(".neon.tech",".evil.example"), "file:./test.db"]) {
    assert.throws(() => resolveDatabaseUrl({ ...env, SMART_STAGING_DATABASE_URL: url }));
  }
  assert.throws(() => resolveDatabaseUrl({ ...env, SMART_STAGING_DATABASE_ENDPOINT: "ep-prod", SMART_STAGING_DATABASE_URL: prod }));
  assert.throws(() => resolveDatabaseUrl({ ...env, DATABASE_URL: stage.replace("-pooler", "") }));
  assert.equal(resolveDatabaseUrl({ ...env, VERCEL_ENV: undefined, SMART_RELEASE_STAGE: "staging" }), stage);
});
test("preview auth uses its exact origin and separate session secret", () => {
  assert.ok(isIsolatedPreview(env));
  assert.deepEqual(resolveWorkspaceAuthOrigins({
    VERCEL_ENV: "preview", VERCEL_URL: "staging.example.vercel.app",
    BETTER_AUTH_URL: "https://workspace.octalve.com",
    BETTER_AUTH_TRUSTED_ORIGINS: "https://workspace.octalve.com",
  }), { baseURL: "https://staging.example.vercel.app", trustedOrigins: ["https://staging.example.vercel.app"] });
  assert.throws(() => resolveWorkspaceAuthOrigins({ VERCEL_ENV: "preview" }));
  assert.throws(() => resolveWorkspaceAuthOrigins({ SMART_RELEASE_STAGE: "staging", SMART_STAGING_ORIGIN: "https://workspace.octalve.com" }));
  assert.throws(() => previewAuthSecret(env));
  assert.throws(() => previewAuthSecret({ ...env, SMART_STAGING_AUTH_SECRET: "a".repeat(32), BETTER_AUTH_SECRET: "a".repeat(32) }));
  assert.equal(previewAuthSecret({ ...env, SMART_STAGING_AUTH_SECRET: "b".repeat(32), BETTER_AUTH_SECRET: "a".repeat(32) }), "b".repeat(32));
});
