/* Live HTTP tests against the isolated CI server, never public deployment. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { Pool } = require("pg");
const db = new URL(process.env.DATABASE_URL || "postgresql://invalid");
if (
  process.env.SMART_TEST_DISPOSABLE_DB !== "1" ||
  !["127.0.0.1", "localhost"].includes(db.hostname) ||
  db.pathname !== "/smart_ci"
) {
  throw new Error("Disposable smart_ci database required");
}
const origin = "http://localhost:3003";
const pool = new Pool({ connectionString: db.href });
async function request(path, { cookie, body, token, status = 200 } = {}) {
  const response = await fetch(origin + path, {
    method: body ? "POST" : "GET",
    redirect: "manual",
    headers: {
      origin,
      ...(cookie ? { cookie } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  assert.equal(response.status, status, path + ": " + text.slice(0, 400));
  return {
    data: response.headers.get("content-type")?.includes("application/json")
      ? JSON.parse(text)
      : text,
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  };
}
test("authenticated customer and administrator HTTP support journeys", async () => {
  const prefix = randomUUID();
  const password = "Disposable-ci-password-42!";
  const users = [];
  try {
    await request("/api/smart/support", { status: 401 });
    await request("/api/smart/internal", {
      body: { action: "policy" },
      status: 401,
    });
    async function signUp(role) {
      const email = prefix + "-" + users.length + "@example.com";
      const { data, cookie } = await request("/api/auth/sign-up/email", {
        body: { name: "CI synthetic user", email, password },
      });
      const id = data.user.id;
      users.push(id);
      const { rows } = await pool.query('SELECT role FROM "User" WHERE id=$1', [
        id,
      ]);
      assert.equal(rows[0].role, "CLIENT");
      assert.ok(cookie, "signup must establish a session");
      if (role === "SUPER_ADMIN") {
        await pool.query("UPDATE \"User\" SET role='SUPER_ADMIN' WHERE id=$1", [
          id,
        ]);
        return {
          id,
          cookie: (
            await request("/api/auth/sign-in/email", {
              body: { email, password },
            })
          ).cookie,
        };
      }
      return { id, cookie };
    }
    const client = await signUp("CLIENT");
    const other = await signUp("CLIENT");
    const admin = await signUp("SUPER_ADMIN");
    await request("/api/smart/intelligence", {
      cookie: client.cookie,
      status: 403,
    });
    await request("/api/smart/internal", {
      token: process.env.SMART_WORKSPACE_INDEX_TOKEN,
      body: { action: "handoff", category: "service" },
      status: 403,
    });
    const {
      data: { code },
    } = await request("/api/smart/internal", {
      token: process.env.SMART_WORKSPACE_SERVICE_TOKEN,
      body: { action: "handoff", category: "service" },
    });
    const {
      data: { id },
    } = await request("/api/smart/support", {
      cookie: client.cookie,
      body: {
        action: "redeem",
        code,
        consent: true,
        subject: "HTTP synthetic support",
        message: "How can I get support?",
        requestId: randomUUID(),
      },
    });
    assert.ok(id);
    await request("/api/smart/support?id=" + id, {
      cookie: other.cookie,
      status: 404,
    });
    await request("/api/smart/support", {
      cookie: admin.cookie,
      body: {
        action: "reply",
        id,
        messageId: randomUUID(),
        message: "Internal synthetic note",
        internal: true,
      },
    });
    await request("/api/smart/support", {
      cookie: admin.cookie,
      body: {
        action: "reply",
        id,
        messageId: randomUUID(),
        message: "Customer visible reply",
        internal: false,
      },
    });
    const { data: ticket } = await request("/api/smart/support?id=" + id, {
      cookie: client.cookie,
    });
    assert.equal(ticket.messages.length, 2);
    assert.ok(JSON.stringify(ticket).includes("Customer visible reply"));
    assert.ok(!JSON.stringify(ticket).includes("Internal synthetic note"));
    const { data: dashboard } = await request("/api/smart/intelligence", {
      cookie: admin.cookie,
    });
    assert.ok(dashboard.policy);
    await request("/client/support", { cookie: client.cookie });
    await request("/admin/intelligence", { cookie: admin.cookie });
    await pool.query('UPDATE "User" SET "deactivatedAt"=now() WHERE id=$1', [
      client.id,
    ]);
    await request("/api/smart/support", { cookie: client.cookie, status: 403 });
  } finally {
    // This database is disposable, but remove only this test's generated users.
    for (const id of users)
      await pool.query('DELETE FROM "User" WHERE id=$1', [id]);
    await pool.end();
  }
});
