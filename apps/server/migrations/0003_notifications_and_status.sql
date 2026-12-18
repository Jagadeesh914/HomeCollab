-- HomeCollab Phase 4 refinements:
-- 1. Add started_at timestamp to collaboration_requests and recreate uniq_active_request_per_partner including 'in_progress'.
-- 2. Add persisted user notifications table with deduplication key and lookup index.

ALTER TABLE collaboration_requests
  ADD COLUMN IF NOT EXISTS started_at timestamptz;

DROP INDEX IF EXISTS uniq_active_request_per_partner;
CREATE UNIQUE INDEX uniq_active_request_per_partner
  ON collaboration_requests (order_id, partner_id)
  WHERE status IN ('pending', 'accepted', 'in_progress', 'completed');

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  link text,
  dedup_key text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx
  ON notifications (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_notification_dedup
  ON notifications (user_id, dedup_key)
  WHERE dedup_key IS NOT NULL;
