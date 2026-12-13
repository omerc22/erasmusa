-- ============================================================================
-- Migration 002: Phase 7 Safety Match Block Status (`core.match_status`)
-- Target: AWS RDS PostgreSQL (apply manually after review; never auto-applied)
-- ============================================================================

ALTER TYPE core.match_status ADD VALUE IF NOT EXISTS 'blocked';
