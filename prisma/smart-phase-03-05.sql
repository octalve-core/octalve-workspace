BEGIN;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS octalve_smart;
CREATE TABLE IF NOT EXISTS octalve_smart.versions (
  version text PRIMARY KEY CHECK (version ~ '^[a-f0-9]{64}$'),
  model text NOT NULL CHECK (model IN ('text-embedding-3-small', 'gemini-embedding-001')),
  indexed_at timestamptz(3) NOT NULL DEFAULT now()
);
ALTER TABLE octalve_smart.versions DROP CONSTRAINT IF EXISTS versions_model_check;
ALTER TABLE octalve_smart.versions ADD CONSTRAINT versions_model_check
  CHECK (model IN ('text-embedding-3-small', 'gemini-embedding-001'));
CREATE TABLE IF NOT EXISTS octalve_smart.documents (
  version text NOT NULL REFERENCES octalve_smart.versions(version) ON DELETE CASCADE,
  id text NOT NULL,
  embedding vector(768) NOT NULL,
  PRIMARY KEY(version,id)
);
CREATE TABLE IF NOT EXISTS octalve_smart.handoffs (
  token_hash text PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('general','service','project','billing')),
  expires_at timestamptz(3) NOT NULL
);
CREATE TABLE IF NOT EXISTS octalve_smart.tickets (
  id text PRIMARY KEY,
  client_id text NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE,
  assignee_id text REFERENCES public."User"(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('general','service','project','billing')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ASSIGNED','AWAITING_CUSTOMER','RESOLVED','REOPENED')),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS smart_client_tickets ON octalve_smart.tickets(client_id,updated_at DESC,id);
CREATE INDEX IF NOT EXISTS smart_assignee_tickets ON octalve_smart.tickets(assignee_id,updated_at DESC,id);
CREATE TABLE IF NOT EXISTS octalve_smart.messages (
  id text PRIMARY KEY,
  ticket_id text NOT NULL REFERENCES octalve_smart.tickets(id) ON DELETE CASCADE,
  author_id text REFERENCES public."User"(id) ON DELETE SET NULL,
  author_role text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  internal boolean NOT NULL DEFAULT false,
  created_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS smart_ticket_messages ON octalve_smart.messages(ticket_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS octalve_smart.events (
  id text PRIMARY KEY,
  ticket_id text NOT NULL REFERENCES octalve_smart.tickets(id) ON DELETE CASCADE,
  actor_id text REFERENCES public."User"(id) ON DELETE SET NULL,
  action text NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS octalve_smart.feedback (
  id text PRIMARY KEY,
  version text NOT NULL,
  rating text NOT NULL CHECK (rating IN ('helpful','incorrect','incomplete','other')),
  created_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS octalve_smart.proposals (
  id text PRIMARY KEY,
  author_id text NOT NULL REFERENCES public."User"(id),
  reviewer_id text REFERENCES public."User"(id),
  title text NOT NULL,
  source_path text NOT NULL,
  draft text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  reviewed_at timestamptz(3)
);
CREATE TABLE IF NOT EXISTS octalve_smart.rate_limits (
  action text NOT NULL,
  bucket bigint NOT NULL,
  count integer NOT NULL,
  PRIMARY KEY(action,bucket)
);
COMMIT;
