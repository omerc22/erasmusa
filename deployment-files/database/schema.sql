-- ============================================================================
-- Erasmus Buddy — Authoritative Master Database Schema (PostgreSQL 16 / AWS RDS)
-- ============================================================================
-- Host: AWS RDS PostgreSQL 16 (SSL required: sslmode=require via DATABASE_URL)
-- Single Source of Truth for backend queries, ORM introspection, and Zod schemas.
-- Logical schema separation:
--   1. core        — Application entities, auth sessions, consents, matching, chat
--   2. moderation  — Isolated safety, reporting, flags, bans, SOS, admin audit
--   3. analytics   — Isolated anonymized append-only metrics & reporting views (zero PII)
-- ============================================================================

BEGIN;

CREATE SCHEMA core;
CREATE SCHEMA moderation;
CREATE SCHEMA analytics;

REVOKE ALL ON SCHEMA core, moderation, analytics FROM PUBLIC;
SET LOCAL search_path = pg_catalog;

-- ============================================================================
-- 1. CORE SCHEMA
-- ============================================================================

CREATE TYPE core.user_role AS ENUM (
  'incoming',
  'local_buddy'
);

CREATE TYPE core.account_status AS ENUM (
  'pending_edu_verification',
  'onboarding',
  'active',
  'suspended',
  'banned',
  'deleted'
);

CREATE TYPE core.degree_level AS ENUM (
  'bachelor',
  'master',
  'doctorate',
  'exchange_other'
);

CREATE TYPE core.name_display_mode AS ENUM (
  'full',
  'first',
  'initials'
);

CREATE TYPE core.goal_interest AS ENUM (
  'city_tour',
  'healthcare_info',
  'campus',
  'social',
  'bureaucracy',
  'academic'
);

CREATE TYPE core.consent_type AS ENUM (
  'information_notice',
  'location_matching',
  'marketing',
  'cross_border_transfer'
);

CREATE TYPE core.learning_agreement_status AS ENUM (
  'deferred',
  'uploaded',
  'extracted',
  'confirmed',
  'purged'
);

CREATE TYPE core.match_request_status AS ENUM (
  'searching',
  'matched',
  'expired',
  'cancelled'
);

CREATE TYPE core.match_status AS ENUM (
  'proposed',
  'accepted_by_incoming',
  'accepted_by_local',
  'accepted_mutual',
  'declined',
  'expired',
  'unmatched'
);

CREATE TYPE core.match_decision AS ENUM (
  'accept',
  'decline'
);

CREATE TYPE core.message_type AS ENUM (
  'text',
  'location_share',
  'system'
);

CREATE TYPE core.push_platform AS ENUM (
  'ios',
  'android',
  'web'
);

-- ----------------------------------------------------------------------------
-- core.users
-- KVKK/GDPR: Stores only Studid verification status fields
-- (is_student_verified, university_id, verified_at). Uploaded verification
-- documents/IDs are destroyed immediately upon verification.
-- ----------------------------------------------------------------------------
CREATE TABLE core.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE,
  password_hash TEXT,
  email_verified_at TIMESTAMPTZ,
  role core.user_role,
  account_status core.account_status NOT NULL DEFAULT 'pending_edu_verification',
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  is_student_verified BOOLEAN NOT NULL DEFAULT FALSE,
  university_id UUID,
  verified_at TIMESTAMPTZ,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT users_email_normalized_chk CHECK (
    (account_status = 'deleted' AND email IS NULL)
    OR (
      account_status <> 'deleted'
      AND email IS NOT NULL
      AND email = lower(btrim(email))
      AND btrim(email) <> ''
    )
  ),
  CONSTRAINT users_password_hash_chk CHECK (
    (account_status = 'deleted' AND password_hash IS NULL)
    OR (
      account_status <> 'deleted'
      AND password_hash IS NOT NULL
      AND password_hash LIKE '$argon2id$%'
    )
  ),
  CONSTRAINT users_verified_metadata_chk CHECK (
    is_student_verified = FALSE
    OR (university_id IS NOT NULL AND verified_at IS NOT NULL)
  ),
  CONSTRAINT users_deleted_timestamp_chk CHECK (
    (account_status = 'deleted') = (deleted_at IS NOT NULL)
  )
);

  (role, account_status);

  (university_id)
  WHERE is_student_verified = TRUE;

-- ----------------------------------------------------------------------------
-- core.user_profiles
-- Location fuzzing: Stores city and approximate_district/campus only (zero raw lat/lng).
-- EXIF stripping: avatar_storage_key requires avatar_exif_stripped = TRUE.
-- ----------------------------------------------------------------------------
CREATE TABLE core.user_profiles (
  user_id UUID PRIMARY KEY REFERENCES core.users (id) ON DELETE CASCADE,
  first_name TEXT NOT NULL CHECK (btrim(first_name) <> '' AND char_length(first_name) <= 80),
  last_name TEXT NOT NULL CHECK (btrim(last_name) <> '' AND char_length(last_name) <= 80),
  name_display_mode core.name_display_mode NOT NULL DEFAULT 'initials',
  age SMALLINT NOT NULL CHECK (age BETWEEN 18 AND 99),
  degree_level core.degree_level NOT NULL,
  home_university_id UUID,
  home_university_name TEXT NOT NULL CHECK (btrim(home_university_name) <> '' AND char_length(home_university_name) <= 160),
  home_city TEXT NOT NULL CHECK (btrim(home_city) <> '' AND char_length(home_city) <= 120),
  host_university_id UUID,
  host_university_name TEXT CHECK (host_university_name IS NULL OR (btrim(host_university_name) <> '' AND char_length(host_university_name) <= 160)),
  host_city TEXT CHECK (host_city IS NULL OR (btrim(host_city) <> '' AND char_length(host_city) <= 120)),
  approximate_district TEXT CHECK (approximate_district IS NULL OR (btrim(approximate_district) <> '' AND char_length(approximate_district) <= 160)),
  goals core.goal_interest[] NOT NULL DEFAULT ARRAY[]::core.goal_interest[] CHECK (cardinality(goals) <= 6),
  languages TEXT[] NOT NULL DEFAULT ARRAY['en']::TEXT[] CHECK (cardinality(languages) BETWEEN 1 AND 10),
  avatar_storage_key TEXT UNIQUE,
  avatar_exif_stripped BOOLEAN NOT NULL DEFAULT FALSE,
  home_phone_encrypted TEXT NOT NULL CHECK (home_phone_encrypted ~ '^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$'),
  secondary_emergency_phone_encrypted TEXT CHECK (
    secondary_emergency_phone_encrypted IS NULL
    OR secondary_emergency_phone_encrypted ~ '^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$'
  ),
  learning_agreement_status core.learning_agreement_status NOT NULL DEFAULT 'deferred',
  is_available_for_matching BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_profiles_avatar_exif_chk CHECK (
    avatar_storage_key IS NULL OR avatar_exif_stripped = TRUE
  )
);

  (host_city)
  WHERE is_available_for_matching = TRUE AND host_city IS NOT NULL;

  (home_city)
  WHERE is_available_for_matching = TRUE;

  USING GIN (goals);

-- ----------------------------------------------------------------------------
-- core.consent_logs
-- Append-only KVKK/GDPR consent ledger:
-- (user_id, consent_type, policy_version, is_granted, timestamp)
-- ----------------------------------------------------------------------------
CREATE TABLE core.consent_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  consent_type core.consent_type NOT NULL,
  policy_version TEXT NOT NULL CHECK (btrim(policy_version) <> '' AND char_length(policy_version) <= 64),
  is_granted BOOLEAN NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT now()
);

  (user_id, consent_type, timestamp DESC);

-- ----------------------------------------------------------------------------
-- core.refresh_tokens
-- Rotating refresh token families; stores SHA-256 digests only (never raw tokens).
-- ----------------------------------------------------------------------------
CREATE TABLE core.refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash BYTEA NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_token_id UUID REFERENCES core.refresh_tokens (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT refresh_tokens_expiry_chk CHECK (expires_at > created_at)
);

  (user_id);

  (family_id);

  (expires_at)
  WHERE revoked_at IS NULL;

-- ----------------------------------------------------------------------------
-- core.match_requests
-- Instant or 7-day continuous background matching requests for incoming students.
-- ----------------------------------------------------------------------------
CREATE TABLE core.match_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incoming_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  host_city TEXT NOT NULL CHECK (btrim(host_city) <> '' AND char_length(host_city) <= 120),
  host_university_id UUID,
  preferred_goals core.goal_interest[] NOT NULL DEFAULT ARRAY[]::core.goal_interest[] CHECK (cardinality(preferred_goals) <= 6),
  status core.match_request_status NOT NULL DEFAULT 'searching',
  last_evaluated_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '7 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT match_requests_expiry_chk CHECK (expires_at > created_at)
);

  (incoming_user_id)
  WHERE status = 'searching';

  (host_city, expires_at)
  WHERE status = 'searching';

-- ----------------------------------------------------------------------------
-- core.matches
-- Mutual acceptance unlocks chat. Stores rounded_distance_km only (zero raw coordinates).
-- ----------------------------------------------------------------------------
CREATE TABLE core.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_request_id UUID NOT NULL REFERENCES core.match_requests (id) ON DELETE CASCADE,
  incoming_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  local_buddy_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  status core.match_status NOT NULL DEFAULT 'proposed',
  incoming_decision core.match_decision,
  incoming_decided_at TIMESTAMPTZ,
  local_buddy_decision core.match_decision,
  local_buddy_decided_at TIMESTAMPTZ,
  rounded_distance_km SMALLINT CHECK (rounded_distance_km IS NULL OR rounded_distance_km BETWEEN 0 AND 500),
  matched_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  ended_by_user_id UUID REFERENCES core.users (id) ON DELETE SET NULL,
  proposal_expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_request_id, local_buddy_user_id),
  CONSTRAINT matches_distinct_users_chk CHECK (incoming_user_id <> local_buddy_user_id),
  CONSTRAINT matches_incoming_decision_ts_chk CHECK ((incoming_decision IS NULL) = (incoming_decided_at IS NULL)),
  CONSTRAINT matches_local_decision_ts_chk CHECK ((local_buddy_decision IS NULL) = (local_buddy_decided_at IS NULL)),
  CONSTRAINT matches_mutual_accept_chk CHECK (
    status <> 'accepted_mutual'
    OR (
      incoming_decision = 'accept'
      AND local_buddy_decision = 'accept'
      AND matched_at IS NOT NULL
    )
  ),
  CONSTRAINT matches_proposal_expiry_chk CHECK (proposal_expires_at > created_at)
);

  (incoming_user_id, local_buddy_user_id)
  WHERE status IN ('proposed', 'accepted_by_incoming', 'accepted_by_local', 'accepted_mutual');

  (incoming_user_id, status, updated_at DESC);

  (local_buddy_user_id, status, updated_at DESC);

-- ----------------------------------------------------------------------------
-- core.messages
-- Chat messages unlocked after mutual match acceptance. Supports voluntary
-- expiring location shares with explicit per-action consent.
-- ----------------------------------------------------------------------------
CREATE TABLE core.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES core.matches (id) ON DELETE CASCADE,
  sender_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  message_type core.message_type NOT NULL DEFAULT 'text',
  body TEXT CHECK (body IS NULL OR char_length(body) BETWEEN 1 AND 2000),
  shared_location_label TEXT CHECK (shared_location_label IS NULL OR char_length(shared_location_label) BETWEEN 1 AND 160),
  location_consent_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  location_expires_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT messages_text_body_chk CHECK (
    message_type <> 'text' OR body IS NOT NULL
  ),
  CONSTRAINT messages_location_share_chk CHECK (
    message_type <> 'location_share'
    OR (
      shared_location_label IS NOT NULL
      AND location_consent_confirmed = TRUE
      AND location_expires_at IS NOT NULL
      AND location_expires_at > created_at
    )
  )
);

  (match_id, created_at DESC);

  (sender_user_id);

-- ----------------------------------------------------------------------------
-- core.buddy_ratings
-- Post-match ratings for local buddy history.
-- ----------------------------------------------------------------------------
CREATE TABLE core.buddy_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL UNIQUE REFERENCES core.matches (id) ON DELETE CASCADE,
  rater_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  rated_buddy_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  score SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment TEXT CHECK (comment IS NULL OR char_length(btrim(comment)) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT buddy_ratings_distinct_users_chk CHECK (rater_user_id <> rated_buddy_user_id)
);

  (rated_buddy_user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- core.push_tokens
-- Device push tokens for background match notifications; purged on hard delete.
-- ----------------------------------------------------------------------------
CREATE TABLE core.push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  expo_push_token TEXT NOT NULL UNIQUE CHECK (btrim(expo_push_token) <> ''),
  platform core.push_platform NOT NULL,
  device_id TEXT NOT NULL CHECK (btrim(device_id) <> '' AND char_length(device_id) <= 128),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

  (user_id)
  WHERE is_active = TRUE;

-- ============================================================================
-- 2. MODERATION SCHEMA (Isolated for Admin Panel & Safety)
-- ============================================================================

CREATE TYPE moderation.report_reason AS ENUM (
  'harassment',
  'spam',
  'inappropriate_content',
  'impersonation',
  'safety_threat',
  'underage',
  'other'
);

CREATE TYPE moderation.report_status AS ENUM (
  'open',
  'in_review',
  'resolved_action_taken',
  'dismissed'
);

CREATE TYPE moderation.flag_severity AS ENUM (
  'low',
  'medium',
  'high',
  'critical'
);

CREATE TYPE moderation.flag_status AS ENUM (
  'active',
  'cleared'
);

CREATE TYPE moderation.ban_type AS ENUM (
  'temporary',
  'permanent'
);

CREATE TYPE moderation.sos_status AS ENUM (
  'active',
  'acknowledged',
  'resolved',
  'false_alarm'
);

CREATE TYPE moderation.audit_action AS ENUM (
  'report_assigned',
  'report_resolved',
  'report_dismissed',
  'flag_created',
  'flag_cleared',
  'user_banned',
  'user_unbanned',
  'sos_acknowledged',
  'sos_resolved',
  'emergency_phone_disclosed'
);

-- ----------------------------------------------------------------------------
-- moderation.user_reports
-- ----------------------------------------------------------------------------
CREATE TABLE moderation.user_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE RESTRICT,
  reported_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE RESTRICT,
  match_id UUID REFERENCES core.matches (id) ON DELETE SET NULL,
  reason moderation.report_reason NOT NULL,
  details TEXT CHECK (details IS NULL OR char_length(btrim(details)) <= 2000),
  status moderation.report_status NOT NULL DEFAULT 'open',
  assigned_admin_id UUID REFERENCES core.users (id) ON DELETE SET NULL,
  resolution_notes TEXT CHECK (resolution_notes IS NULL OR char_length(btrim(resolution_notes)) <= 2000),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_reports_distinct_users_chk CHECK (reporter_user_id <> reported_user_id),
  CONSTRAINT user_reports_resolved_ts_chk CHECK (
    (status IN ('resolved_action_taken', 'dismissed')) = (resolved_at IS NOT NULL)
  )
);

  (status, created_at ASC);

  (reported_user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- moderation.user_flags
-- Tracks user blocks, safety watches, and risk flags.
-- ----------------------------------------------------------------------------
CREATE TABLE moderation.user_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE RESTRICT,
  flagged_by_user_id UUID REFERENCES core.users (id) ON DELETE SET NULL,
  flag_type TEXT NOT NULL CHECK (flag_type IN ('user_block', 'automated_abuse', 'verification_review', 'safety_watch')),
  severity moderation.flag_severity NOT NULL DEFAULT 'medium',
  status moderation.flag_status NOT NULL DEFAULT 'active',
  reason TEXT NOT NULL CHECK (btrim(reason) <> '' AND char_length(reason) <= 1000),
  cleared_by_admin_id UUID REFERENCES core.users (id) ON DELETE SET NULL,
  cleared_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_flags_cleared_ts_chk CHECK (
    (status = 'cleared') = (cleared_at IS NOT NULL)
  )
);

  (user_id, severity)
  WHERE status = 'active';

  (flagged_by_user_id, user_id)
  WHERE flag_type = 'user_block' AND status = 'active';

-- ----------------------------------------------------------------------------
-- moderation.user_bans
-- ----------------------------------------------------------------------------
CREATE TABLE moderation.user_bans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE RESTRICT,
  banned_by_admin_id UUID NOT NULL REFERENCES core.users (id) ON DELETE RESTRICT,
  ban_type moderation.ban_type NOT NULL,
  reason TEXT NOT NULL CHECK (btrim(reason) <> '' AND char_length(reason) <= 1000),
  source_report_id UUID REFERENCES moderation.user_reports (id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by_admin_id UUID REFERENCES core.users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT user_bans_temp_expiry_chk CHECK (
    (ban_type = 'temporary') = (expires_at IS NOT NULL)
  ),
  CONSTRAINT user_bans_expiry_future_chk CHECK (
    expires_at IS NULL OR expires_at > created_at
  ),
  CONSTRAINT user_bans_revoked_actor_chk CHECK (
    (revoked_at IS NULL) = (revoked_by_admin_id IS NULL)
  )
);

  (user_id)
  WHERE revoked_at IS NULL;

  (created_at DESC);

-- ----------------------------------------------------------------------------
-- moderation.sos_alerts
-- ----------------------------------------------------------------------------
CREATE TABLE moderation.sos_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  triggered_by_user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE RESTRICT,
  match_id UUID REFERENCES core.matches (id) ON DELETE SET NULL,
  approximate_city TEXT NOT NULL CHECK (btrim(approximate_city) <> '' AND char_length(approximate_city) <= 120),
  approximate_district TEXT CHECK (approximate_district IS NULL OR char_length(btrim(approximate_district)) <= 160),
  note TEXT CHECK (note IS NULL OR char_length(btrim(note)) <= 1000),
  status moderation.sos_status NOT NULL DEFAULT 'active',
  acknowledged_by_admin_id UUID REFERENCES core.users (id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  resolved_by_admin_id UUID REFERENCES core.users (id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sos_alerts_ack_actor_chk CHECK (
    (acknowledged_at IS NULL) = (acknowledged_by_admin_id IS NULL)
  ),
  CONSTRAINT sos_alerts_resolved_actor_chk CHECK (
    (resolved_at IS NULL) = (resolved_by_admin_id IS NULL)
  )
);

  (status, created_at DESC)
  WHERE status IN ('active', 'acknowledged');

  (triggered_by_user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- moderation.moderation_audit_logs
-- Immutable append-only ledger of all staff moderation actions.
-- ----------------------------------------------------------------------------
CREATE TABLE moderation.moderation_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_admin_id UUID NOT NULL REFERENCES core.users (id) ON DELETE RESTRICT,
  target_user_id UUID REFERENCES core.users (id) ON DELETE RESTRICT,
  action moderation.audit_action NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('user', 'report', 'flag', 'ban', 'sos_alert')),
  entity_id UUID NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

  (actor_admin_id, created_at DESC);

  (target_user_id, created_at DESC);

  (entity_type, entity_id);

-- ============================================================================
-- 3. ANALYTICS SCHEMA (Isolated Reporting & Metrics — ZERO RAW PII)
-- ============================================================================

CREATE TYPE analytics.match_event_type AS ENUM (
  'request_created',
  'match_proposed',
  'match_accepted_mutual',
  'match_declined',
  'match_expired',
  'match_unmatched'
);

CREATE TYPE analytics.verification_outcome AS ENUM (
  'initiated',
  'verified',
  'failed',
  'inconclusive',
  'expired'
);

-- ----------------------------------------------------------------------------
-- analytics.match_events (Append-only, anonymized, zero user IDs or PII)
-- ----------------------------------------------------------------------------
CREATE TABLE analytics.match_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type analytics.match_event_type NOT NULL,
  host_city TEXT NOT NULL CHECK (btrim(host_city) <> '' AND char_length(host_city) <= 120),
  host_university_id UUID,
  rounded_distance_km SMALLINT CHECK (rounded_distance_km IS NULL OR rounded_distance_km BETWEEN 0 AND 500),
  time_to_match_seconds INTEGER CHECK (time_to_match_seconds IS NULL OR time_to_match_seconds >= 0),
  shared_goal_count SMALLINT NOT NULL DEFAULT 0 CHECK (shared_goal_count BETWEEN 0 AND 6),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

  (host_city, occurred_at DESC);

  (event_type, occurred_at DESC);

-- ----------------------------------------------------------------------------
-- analytics.verification_metrics (Append-only, anonymized, zero user IDs or PII)
-- ----------------------------------------------------------------------------
CREATE TABLE analytics.verification_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role core.user_role NOT NULL,
  provider TEXT NOT NULL DEFAULT 'studid' CHECK (provider IN ('studid')),
  outcome analytics.verification_outcome NOT NULL,
  university_id UUID,
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

  (outcome, occurred_at DESC);

  (role, occurred_at DESC);

-- ----------------------------------------------------------------------------
-- Read-Only Reporting Views (Consumed by Web Admin Panel)
-- ----------------------------------------------------------------------------
CREATE VIEW analytics.v_daily_match_funnel AS
SELECT
  date_trunc('day', occurred_at) AS event_day,
  host_city,
  event_type,
  count(*) AS event_count,
  avg(time_to_match_seconds)::NUMERIC(12, 2) AS avg_time_to_match_seconds,
  avg(rounded_distance_km)::NUMERIC(6, 2) AS avg_rounded_distance_km
FROM analytics.match_events
GROUP BY date_trunc('day', occurred_at), host_city, event_type;

CREATE VIEW analytics.v_daily_verification_summary AS
SELECT
  date_trunc('day', occurred_at) AS event_day,
  role,
  provider,
  outcome,
  count(*) AS attempt_count,
  avg(duration_ms)::NUMERIC(12, 2) AS avg_duration_ms
FROM analytics.verification_metrics
GROUP BY date_trunc('day', occurred_at), role, provider, outcome;

CREATE VIEW analytics.v_moderation_queue_summary AS
SELECT
  (SELECT count(*) FROM moderation.user_reports WHERE status = 'open') AS open_reports,
  (SELECT count(*) FROM moderation.user_reports WHERE status = 'in_review') AS in_review_reports,
  (SELECT count(*) FROM moderation.user_bans WHERE revoked_at IS NULL) AS active_bans,
  (SELECT count(*) FROM moderation.sos_alerts WHERE status IN ('active', 'acknowledged')) AS active_sos_alerts;

COMMIT;
