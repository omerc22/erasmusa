-- ============================================================================
-- Migration 001: Studid SAML Verification Sessions & Entity Mapping
-- Target: AWS RDS PostgreSQL (apply manually after review; never auto-applied)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- core.university_entities
-- Persistent, consistent 1-to-1 mapping between Studid SAML `entityId` and
-- Erasmus Buddy's `university_id` (UUID).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS core.university_entities (
  university_id UUID PRIMARY KEY,
  entity_id TEXT NOT NULL UNIQUE CHECK (
    btrim(entity_id) <> '' AND char_length(entity_id) <= 512
  ),
  display_name TEXT NOT NULL CHECK (
    btrim(display_name) <> '' AND char_length(display_name) <= 200
  ),
  country_code TEXT CHECK (
    country_code IS NULL OR char_length(btrim(country_code)) BETWEEN 2 AND 8
  ),
  city TEXT CHECK (
    city IS NULL OR (btrim(city) <> '' AND char_length(city) <= 120)
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS university_entities_country_idx
  ON core.university_entities (country_code)
  WHERE country_code IS NOT NULL;

-- ----------------------------------------------------------------------------
-- core.studid_verifications
-- Tracks server-side Studid v2 verification attempts:
-- - `secret_token_encrypted` holds AES-256-GCM ciphertext ONLY while `pending`
--   and is wiped to NULL immediately when completed or expired.
-- - `callback_state_hash` binds the redirect callback via SHA-256 digest.
-- - Enforces ownership (`user_id`), 30m link validity, 60m session expiry,
--   one-time consumption, and duplicate institutional subject prevention.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS core.studid_verifications (
  verification_id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
  secret_token_encrypted TEXT CHECK (
    secret_token_encrypted IS NULL
    OR secret_token_encrypted ~ '^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$'
  ),
  callback_state_hash BYTEA NOT NULL UNIQUE CHECK (
    octet_length(callback_state_hash) = 32
  ),
  target_platform TEXT NOT NULL DEFAULT 'web' CHECK (
    target_platform IN ('ios', 'android', 'web')
  ),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN (
      'pending',
      'verified',
      'rejected_not_student',
      'rejected_test_session',
      'rejected_duplicate_subject',
      'failed',
      'expired'
    )
  ),
  entity_id TEXT CHECK (
    entity_id IS NULL OR (btrim(entity_id) <> '' AND char_length(entity_id) <= 512)
  ),
  university_id UUID REFERENCES core.university_entities (university_id),
  subject_digest BYTEA CHECK (
    subject_digest IS NULL OR octet_length(subject_digest) = 32
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  link_expires_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  CONSTRAINT studid_verifications_expiry_order_chk CHECK (
    link_expires_at > created_at AND expires_at >= link_expires_at
  ),
  CONSTRAINT studid_verifications_secret_wiped_chk CHECK (
    status = 'pending' OR secret_token_encrypted IS NULL
  ),
  CONSTRAINT studid_verifications_completed_ts_chk CHECK (
    (status <> 'pending') = (completed_at IS NOT NULL)
  ),
  CONSTRAINT studid_verifications_verified_fields_chk CHECK (
    status <> 'verified'
    OR (entity_id IS NOT NULL AND university_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS studid_verifications_user_created_idx
  ON core.studid_verifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS studid_verifications_pending_expires_idx
  ON core.studid_verifications (expires_at)
  WHERE status = 'pending';

-- Prevents a single persistent institutional SAML subject from verifying
-- multiple distinct Erasmus Buddy accounts (null transient IDs are excluded).
CREATE UNIQUE INDEX IF NOT EXISTS studid_verifications_verified_subject_uq
  ON core.studid_verifications (entity_id, subject_digest)
  WHERE status = 'verified' AND subject_digest IS NOT NULL;

COMMIT;
