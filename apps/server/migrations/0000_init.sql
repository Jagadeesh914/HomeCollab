-- HomeCollab initial schema.
-- This file is the source of truth for constraints (CHECKs, partial unique indexes).
-- It is applied by `npm run db:migrate` (src/db/migrate.ts) and tracked in schema_migrations.

CREATE TYPE order_status AS ENUM ('open', 'matched', 'fulfilled', 'cancelled');
CREATE TYPE request_status AS ENUM ('pending', 'accepted', 'rejected', 'cancelled', 'completed');
CREATE TYPE cancelled_by AS ENUM ('requester', 'partner', 'system');

CREATE TABLE users (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_email_lowercase CHECK (email = lower(email))
);

CREATE TABLE entrepreneurs (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  business_name text NOT NULL,
  owner_name text NOT NULL,
  bio text NOT NULL DEFAULT '',
  city text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  utc_offset_minutes integer NOT NULL DEFAULT 330,
  capacity_units integer NOT NULL DEFAULT 0,
  committed_units integer NOT NULL DEFAULT 0,
  open_to_collab boolean NOT NULL DEFAULT true,
  declared_experience_orders integer NOT NULL DEFAULT 0,
  is_synthetic boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entrepreneurs_user_unique UNIQUE (user_id),
  CONSTRAINT entrepreneurs_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT entrepreneurs_lat_range CHECK (lat BETWEEN -90 AND 90),
  CONSTRAINT entrepreneurs_lng_range CHECK (lng BETWEEN -180 AND 180),
  CONSTRAINT entrepreneurs_offset_range CHECK (utc_offset_minutes BETWEEN -720 AND 840),
  CONSTRAINT entrepreneurs_capacity_nonneg CHECK (capacity_units >= 0),
  CONSTRAINT entrepreneurs_committed_range CHECK (committed_units >= 0 AND committed_units <= capacity_units),
  CONSTRAINT entrepreneurs_experience_nonneg CHECK (declared_experience_orders >= 0)
);
CREATE INDEX entrepreneurs_location_idx ON entrepreneurs (lat, lng) WHERE open_to_collab;

CREATE TABLE skills (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  CONSTRAINT skills_name_unique UNIQUE (name),
  CONSTRAINT skills_name_normalised CHECK (name = lower(btrim(name)) AND length(name) BETWEEN 2 AND 40)
);

CREATE TABLE entrepreneur_skills (
  entrepreneur_id uuid NOT NULL REFERENCES entrepreneurs (id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES skills (id) ON DELETE CASCADE,
  PRIMARY KEY (entrepreneur_id, skill_id)
);

CREATE TABLE availability_slots (
  id uuid PRIMARY KEY,
  entrepreneur_id uuid NOT NULL REFERENCES entrepreneurs (id) ON DELETE CASCADE,
  weekday smallint NOT NULL,
  start_minute smallint NOT NULL,
  end_minute smallint NOT NULL,
  CONSTRAINT slots_weekday_range CHECK (weekday BETWEEN 0 AND 6),
  CONSTRAINT slots_start_range CHECK (start_minute BETWEEN 0 AND 1439),
  CONSTRAINT slots_end_range CHECK (end_minute BETWEEN 1 AND 1440),
  CONSTRAINT slots_end_after_start CHECK (end_minute > start_minute)
);
CREATE INDEX availability_slots_entrepreneur_idx ON availability_slots (entrepreneur_id);

CREATE TABLE orders (
  id uuid PRIMARY KEY,
  requester_id uuid NOT NULL REFERENCES entrepreneurs (id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  demand_units integer NOT NULL,
  own_capacity_units integer NOT NULL,
  excess_units integer NOT NULL,
  window_start timestamptz NOT NULL,
  window_end timestamptz NOT NULL,
  preparation_hours double precision NOT NULL,
  max_distance_km double precision NOT NULL DEFAULT 15,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  status order_status NOT NULL DEFAULT 'open',
  is_synthetic boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orders_demand_positive CHECK (demand_units > 0),
  CONSTRAINT orders_own_capacity_nonneg CHECK (own_capacity_units >= 0),
  CONSTRAINT orders_excess_formula CHECK (excess_units = demand_units - own_capacity_units AND excess_units > 0),
  CONSTRAINT orders_window_order CHECK (window_end > window_start),
  CONSTRAINT orders_prep_nonneg CHECK (preparation_hours >= 0),
  CONSTRAINT orders_distance_positive CHECK (max_distance_km > 0),
  CONSTRAINT orders_lat_range CHECK (lat BETWEEN -90 AND 90),
  CONSTRAINT orders_lng_range CHECK (lng BETWEEN -180 AND 180)
);
CREATE INDEX orders_requester_idx ON orders (requester_id, created_at DESC);

CREATE TABLE order_skills (
  order_id uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES skills (id) ON DELETE CASCADE,
  PRIMARY KEY (order_id, skill_id)
);

CREATE TABLE recommendation_runs (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  engine_version text NOT NULL,
  status text NOT NULL,
  excess_units integer NOT NULL,
  evaluated integer NOT NULL,
  feasible integer NOT NULL,
  duration_ms double precision NOT NULL,
  result jsonb NOT NULL,
  CONSTRAINT runs_counts_nonneg CHECK (evaluated >= 0 AND feasible >= 0 AND feasible <= evaluated)
);
CREATE INDEX recommendation_runs_order_idx ON recommendation_runs (order_id, created_at DESC);

CREATE TABLE collaboration_requests (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES entrepreneurs (id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES entrepreneurs (id) ON DELETE CASCADE,
  run_id uuid REFERENCES recommendation_runs (id) ON DELETE SET NULL,
  quantity_units integer NOT NULL,
  message text NOT NULL DEFAULT '',
  status request_status NOT NULL DEFAULT 'pending',
  match_score double precision,
  match_rank integer,
  distance_km double precision,
  cancelled_by cancelled_by,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  accepted_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT requests_parties_differ CHECK (requester_id <> partner_id),
  CONSTRAINT requests_quantity_positive CHECK (quantity_units > 0),
  CONSTRAINT requests_score_range CHECK (match_score IS NULL OR match_score BETWEEN 0 AND 1),
  CONSTRAINT requests_rank_positive CHECK (match_rank IS NULL OR match_rank >= 1),
  CONSTRAINT requests_distance_nonneg CHECK (distance_km IS NULL OR distance_km >= 0),
  CONSTRAINT requests_cancel_has_actor CHECK (status <> 'cancelled' OR cancelled_by IS NOT NULL)
);
-- One live request per (order, partner); one accepted/completed collaboration per order (single-partner model).
CREATE UNIQUE INDEX uniq_active_request_per_partner ON collaboration_requests (order_id, partner_id) WHERE status IN ('pending', 'accepted');
CREATE UNIQUE INDEX uniq_one_accepted_per_order ON collaboration_requests (order_id) WHERE status IN ('accepted', 'completed');
CREATE INDEX requests_partner_idx ON collaboration_requests (partner_id, created_at DESC);
CREATE INDEX requests_requester_idx ON collaboration_requests (requester_id, created_at DESC);

CREATE TABLE ratings (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES collaboration_requests (id) ON DELETE CASCADE,
  rater_id uuid NOT NULL REFERENCES entrepreneurs (id) ON DELETE CASCADE,
  ratee_id uuid NOT NULL REFERENCES entrepreneurs (id) ON DELETE CASCADE,
  stars smallint NOT NULL,
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uniq_rating_per_rater UNIQUE (request_id, rater_id),
  CONSTRAINT ratings_stars_range CHECK (stars BETWEEN 1 AND 5),
  CONSTRAINT ratings_parties_differ CHECK (rater_id <> ratee_id),
  CONSTRAINT ratings_comment_length CHECK (length(comment) <= 500)
);
CREATE INDEX ratings_ratee_idx ON ratings (ratee_id);
