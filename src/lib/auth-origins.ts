const WORKSPACE_ORIGIN = "https://workspace.octalve.com";

type AuthEnvironment = {
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  VERCEL_URL?: string;
};

function exactOrigin(value: string): string {
  const invalid = () => new Error("Workspace auth origins must be exact HTTPS origins (HTTP is allowed only on loopback)");
  // Reject credentials, path/query/fragment, whitespace, wildcard and URL parser normalization tricks.
  if (!/^https?:\/\/(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d+)?\/?$/i.test(value)) throw invalid();
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw invalid(); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && loopback)) throw invalid();
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) throw invalid();
  return parsed.origin;
}

/** Stable public auth origin; preview hosts are opt-in and never wildcarded. */
export function resolveWorkspaceAuthOrigins(env: AuthEnvironment) {
  const baseURL = exactOrigin(env.BETTER_AUTH_URL?.trim() || WORKSPACE_ORIGIN);
  const configured = (env.BETTER_AUTH_TRUSTED_ORIGINS ?? "")
    .split(",").map((origin) => origin.trim()).filter(Boolean).map(exactOrigin);
  const deployment = env.VERCEL_URL?.trim();
  return {
    baseURL,
    trustedOrigins: Array.from(new Set([
      baseURL,
      WORKSPACE_ORIGIN,
      ...configured,
      ...(deployment ? [exactOrigin(`https://${deployment}`)] : []),
    ])),
  };
}
