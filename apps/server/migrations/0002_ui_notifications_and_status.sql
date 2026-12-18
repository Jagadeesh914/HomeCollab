-- migrate: no-transaction
-- Add 'in_progress' to request_status outside a transaction so subsequent migrations can reference it in PostgreSQL.

ALTER TYPE request_status ADD VALUE IF NOT EXISTS 'in_progress' AFTER 'accepted';
