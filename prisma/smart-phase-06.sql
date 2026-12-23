BEGIN;
CREATE TABLE IF NOT EXISTS octalve_smart.turn_metrics (
  id text PRIMARY KEY,
  version text NOT NULL CHECK(version ~ '^[a-f0-9]{64}$'),
  outcome text NOT NULL CHECK(outcome IN ('complete','partial','failed','cancelled')),
  mode text NOT NULL CHECK(mode IN ('lexical','hybrid','unavailable')),
  strong_match boolean NOT NULL,
  direct boolean NOT NULL,
  duration_ms integer NOT NULL CHECK(duration_ms BETWEEN 0 AND 120000),
  retrieval_ms integer NOT NULL CHECK(retrieval_ms BETWEEN 0 AND 120000),
  created_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS smart_turn_time ON octalve_smart.turn_metrics(created_at DESC);
CREATE TABLE IF NOT EXISTS octalve_smart.provider_metrics (
  turn_id text NOT NULL REFERENCES octalve_smart.turn_metrics(id) ON DELETE CASCADE,
  ordinal integer NOT NULL,
  provider text NOT NULL CHECK(provider IN ('openai','gemini')),
  model text NOT NULL,
  operation text NOT NULL CHECK(operation IN ('answer','embedding')),
  outcome text NOT NULL CHECK(outcome IN ('complete','failed','output_limit','cancelled')),
  duration_ms integer NOT NULL,
  input_tokens integer,
  output_tokens integer,
  PRIMARY KEY(turn_id,ordinal),
  CHECK(input_tokens IS NULL OR input_tokens BETWEEN 0 AND 10000000),
  CHECK(output_tokens IS NULL OR output_tokens BETWEEN 0 AND 10000000)
);
CREATE TABLE IF NOT EXISTS octalve_smart.evaluation_runs (
  id text PRIMARY KEY,
  version text NOT NULL CHECK(version ~ '^[a-f0-9]{64}$'),
  mode text NOT NULL CHECK(mode IN ('lexical','hybrid')),
  cases integer NOT NULL CHECK(cases BETWEEN 1 AND 10000),
  recall float8 NOT NULL CHECK(recall BETWEEN 0 AND 1),
  mrr float8 NOT NULL CHECK(mrr BETWEEN 0 AND 1),
  abstention float8 NOT NULL CHECK(abstention BETWEEN 0 AND 1),
  challenge_cases integer NOT NULL CHECK(challenge_cases BETWEEN 0 AND cases),
  challenge_recall float8 NOT NULL CHECK(challenge_recall BETWEEN 0 AND 1),
  hybrid_cases integer NOT NULL CHECK(hybrid_cases BETWEEN 0 AND cases),
  dataset_hash text NOT NULL CHECK(dataset_hash ~ '^[a-f0-9]{64}$'),
  locales jsonb NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS octalve_smart.runtime_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  revision integer NOT NULL DEFAULT 0,
  approved_version text REFERENCES octalve_smart.versions(version),
  hybrid boolean NOT NULL DEFAULT false,
  preferred_provider text NOT NULL DEFAULT 'environment' CHECK(preferred_provider IN ('environment','openai','gemini')),
  allow_fallback boolean NOT NULL DEFAULT true,
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  CHECK(NOT hybrid OR approved_version IS NOT NULL)
);
INSERT INTO octalve_smart.runtime_policy(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS octalve_smart.policy_requests (
  id text PRIMARY KEY,
  author_id text REFERENCES public."User"(id) ON DELETE SET NULL,
  reviewer_id text REFERENCES public."User"(id) ON DELETE SET NULL,
  base_revision integer NOT NULL,
  config jsonb NOT NULL,
  prior_config jsonb,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPLIED','REJECTED')),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  reviewed_at timestamptz(3)
);
COMMIT;
