type Environment = Record<string, string | undefined>;

/** Preview must never implicitly inherit production credentials. */
export function isIsolatedPreview(env: Environment = process.env) {
  return env.VERCEL_ENV === "preview" || env.SMART_RELEASE_STAGE === "staging";
}

function parseDatabase(value: string | undefined) {
  if (!value) throw new Error("Isolated preview database URL is required");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Invalid isolated preview database URL"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname ||
      !url.username || !url.password || url.pathname.length <= 1) {
    throw new Error("Isolated preview requires an authenticated PostgreSQL database");
  }
  return url;
}

function normalizedHost(host: string) {
  return host.endsWith(".neon.tech") ? host.replace(/-pooler\./, ".") : host;
}

export function resolveDatabaseUrl(env: Environment = process.env): string {
  if (env.VERCEL_ENV === "production" && env.SMART_RELEASE_STAGE === "staging")
    throw new Error("Production deployment cannot use staging configuration");
  if (!isIsolatedPreview(env)) return env.DATABASE_URL ?? "";
  const stage = parseDatabase(env.SMART_STAGING_DATABASE_URL);
  const expectedHost = env.SMART_STAGING_DATABASE_HOST?.trim().toLowerCase();
  const endpoint = env.SMART_STAGING_DATABASE_ENDPOINT?.trim().toLowerCase();
  const actual = normalizedHost(stage.hostname);
  const hostMatch = expectedHost
    ? actual === normalizedHost(expectedHost)
    : !!endpoint && /^ep-[a-z0-9-]+$/.test(endpoint) &&
      actual.endsWith(".neon.tech") && actual.split(".")[0] === endpoint;
  if (!hostMatch) throw new Error("Isolated preview database host does not match its explicitly configured target");
  if (env.DATABASE_URL) {
    let production: URL | undefined;
    try { production = new URL(env.DATABASE_URL); } catch { /* No connection is attempted. */ }
    if (production && normalizedHost(production.hostname) === actual)
      throw new Error("Preview database must not share the default database endpoint");
  }
  if (stage.hostname.endsWith(".neon.tech") &&
      !["require", "verify-ca", "verify-full"].includes(stage.searchParams.get("sslmode") ?? ""))
    throw new Error("Neon preview database requires TLS");
  return stage.href;
}

export function previewAuthSecret(env: Environment = process.env) {
  if (!isIsolatedPreview(env)) return undefined;
  const value = env.SMART_STAGING_AUTH_SECRET;
  if (!value || value.length < 32 || value === env.BETTER_AUTH_SECRET)
    throw new Error("Isolated preview requires a separate authentication secret");
  return value;
}
