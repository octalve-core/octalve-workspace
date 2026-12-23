# Octalve Smart consolidated staging release (03–05)
 
This is an additive opt-in release. No production database changes or secrets are part of this PR. The existing SQLite dev mode remains available; new Smart data features require PostgreSQL with pgvector. The new tables use a dedicated `octalve_smart` schema, outside Prisma's existing public-schema migration management. Back up and test this schema separately; never use db:push for rollout. Confirm the database role can create the extension/schema and use the tables; grant only necessary rights to the application role. Use a separate staging database with synthetic users.
 
## Configuration and sequence

1. Run the full frozen-lockfile build and TypeScript check on both repositories. Run Workspace `node --test tests/smart-policy.test.mjs`. Test signup/profile role injection, disabled users, managers vs superadmin, two unrelated clients, assigned/unassigned agents, private note visibility, concurrent reference redemption, retry/idempotency, session expiry, CSRF, and notification recipient policy. Regression-test existing projects, phase messages, payments and account management.
2. On the confirmed staging database only, apply `prisma/smart-phase-03-05.sql` in a transaction with psql's ON_ERROR_STOP. Verify pgvector extension and table/index schema. Do not use production customer data. Review migration identity and application grants before rollout.
3. Configure Workspace server-only `SMART_WORKSPACE_ENABLED=true`, `SMART_WORKSPACE_SERVICE_TOKEN` and `SMART_WORKSPACE_INDEX_TOKEN` (distinct >=32-character random values). Keep the index token in the restricted indexing job and Workspace only. Holding receives service token; never give Holding the Workspace database URL. Use staging-specific secrets and origins.
4. Configure Holding server-only `SMART_WORKSPACE_URL` to the correct HTTPS Workspace staging origin, `SMART_WORKSPACE_ENABLED=true`, `SMART_WORKSPACE_SERVICE_TOKEN`, and a separate `SMART_FEEDBACK_SIGNING_KEY` (>=32 characters). Use existing OpenAI API key or explicit `SMART_EMBEDDING_API_KEY` only in server/index job. Do not log keys, query vectors or user messages.
5. Run Holding `node scripts/smart-index.mjs` dry run. After public-source review and explicit staging target, run with `--apply` from a trusted operator session, using the index token. Verify corpus version and document count. The Holding commit must match the indexed catalogue. Enable `SMART_HYBRID_ENABLED=true` only after benchmark. Lexical retrieval remains functional if embeddings or Workspace are unavailable.
6. Exercise public widget reference creation, one-use redemption after login, ticket assignment, visible replies, private notes, reopening and feedback. References carry category only; no transcript, email, user ID, or project ID in URL. Users enter a new description in their authenticated support ticket. Review feedback aggregate and propose a public correction. A different superadmin must approve/reject. Approval never edits the live corpus. Implement reviewed source edits through Holding PR, rerun eval, regenerate version, and deploy. Do not inject the proposal/free-text feedback into prompts.
7. Before production, validate representative retrieval corpus (target 200 cases, English/Hausa/Yoruba, negative questions, accurate pricing and identity). Record Recall@5, MRR and abstention; calibrate semantic threshold. Manually verify response claim attribution. Test full provider completion, load, security and mobile UI. Roll out Workspace before Holding, flags off by default, then activate with smoke tests. Disable feature flags to roll back without dropping records. Keep previous corpus versions for rollback.
 
## Maintenance and limits
 
Run an approved recurring maintenance job: delete expired handoffs and rate buckets older than 24 hours, and enforce a reviewed feedback/ticket retention policy. Verify sender identity, account deletion and export requirements. The public support service has a coarse global rate limit; add per-visitor edge abuse throttling before enabling it publicly (portable reverse proxy or gateway). PostgreSQL exact vector search is appropriate for a small public catalogue; benchmark before adding approximate indexes. No Vercel Blob, hosting-bound persistence, or GPU service. In-app notifications are best effort; durable outbox and realtime delivery are later improvements. The existing Workspace assistant now requests fresh authorized project summaries from a read-only, role-scoped server endpoint. Other assistant intents remain local/heuristic; the new Support Desk shows only owned project status. No automated payments, refunds, project changes, role changes or customer-data training. Full conversation history, project-linked tickets, structured issue clustering and release automation remain later improvements. 
 
Reference: Better Auth additional fields and admin plugin, OWASP API object-level authorization, pgvector exact search, OpenAI embeddings documentation.

## Independent CI gate

`.github/workflows/smart-verification.yml` runs full TypeScript and Next build,
unit tests and a real database integration test against an ephemeral local
pgvector service (not Neon, production or Vercel). It exercises actual support
and retrieval service functions: concurrent redemption, unrelated accounts,
assigned/unassigned staff, internal notes, idempotent replies, reopening,
vector ranking, stale-version isolation and duplicate feedback. The integration
test refuses to run unless explicitly marked disposable and the database
URL names the local `smart_ci` database.

Phase 06 migration: apply `prisma/smart-phase-06.sql` after the phase 03–05 SQL.
Do not enable new flags until both scripts and the full preview pass. The
Intelligence Centre uses server-side aggregate records only, no question text,
assistant outputs, account IDs, IPs or credentials in telemetry.
