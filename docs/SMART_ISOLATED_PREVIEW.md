# Isolated Smart release preview

The production database is not a valid preview database. Any Vercel preview or portable deployment with SMART_RELEASE_STAGE=staging fails closed unless a separate database and authentication secret are explicitly configured. No outbound email or social OAuth is allowed in preview. Production and disposable local CI behavior are unchanged.

Use Git branch smart-release-staging. Configure branch-scoped Preview variables, never Production:
- SMART_RELEASE_STAGE=staging
- SMART_STAGING_DATABASE_URL: pooled connection string for the schema-only Neon staging branch (secret; copy directly from Neon, never commit or paste into chat).
- SMART_STAGING_DATABASE_ENDPOINT: staging compute ID, or SMART_STAGING_DATABASE_HOST: exact alternative host (not both).
- SMART_STAGING_AUTH_SECRET: independently generated 32+ character secret.
- SMART_STAGING_ORIGIN: optional exact preview HTTPS URL, otherwise VERCEL_URL is used.
- SMART_WORKSPACE_ENABLED=true
- SMART_WORKSPACE_SERVICE_TOKEN and SMART_WORKSPACE_INDEX_TOKEN: two distinct staging-only secrets.
- AUTH_REQUIRE_EMAIL_VERIFICATION=false for synthetic preview accounts.
- SMART_ADMIN_CONTROL_ENABLED=true only after both deployments are verified.

Review all legacy DATABASE_* variables and remove production credentials from Preview without altering Production. Prefer branch-specific staging variables and protected preview access. Never set production API/payment credentials in preview. Do not deploy a branch until its database target is configured and confirmed. A schema-only Neon branch has no copied production users. Verify its exact endpoint and expiry in Neon.

Holding indexing and evaluation require SMART_RELEASE_TARGET=staging, SMART_WORKSPACE_URL and SMART_EXPECTED_WORKSPACE_ORIGIN matching the exact isolated Workspace HTTPS origin, index/service tokens as appropriate and existing OpenAI embedding credentials supplied securely to the operator job. Index-status checks the deployment environment, model, corpus version, and exact document count before a write or benchmark. Hybrid evaluation aborts on semantic provider/request errors instead of concealing them as lexical fallback. No production activation until the actual multilingual criteria in SMART_PHASE_06_RELEASE.md and independently reviewed customer/admin preview pass. Never override a failed gate or copy the staging policy to production.

Use the two distinct administrators for policy approval on production after production corpus import and review. Synthetic CI evaluation records never qualify as real production evidence. Rollback is flags-off and a separately reviewed rollback request; do not drop tables.
