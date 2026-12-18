-- HomeCollab core enhancements:
-- 1. Email verification and password reset tokens (hashed, expiring, one-time) + session versioning.
-- 2. Multi-partner order splitting (removes single-partner-per-order uniqueness while keeping
--    per-(order, partner) uniqueness on pending/accepted/completed allocations).

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS auth_tokens (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose text NOT NULL,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_tokens_purpose_check CHECK (purpose IN ('email_verification', 'password_reset')),
  CONSTRAINT auth_tokens_hash_unique UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS auth_tokens_user_purpose_idx
  ON auth_tokens (user_id, purpose, created_at DESC);

DROP INDEX IF EXISTS uniq_one_accepted_per_order;
DROP INDEX IF EXISTS uniq_active_request_per_partner;

CREATE UNIQUE INDEX uniq_active_request_per_partner
  ON collaboration_requests (order_id, partner_id)
  WHERE status IN ('pending', 'accepted', 'completed');
