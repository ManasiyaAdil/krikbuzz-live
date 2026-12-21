-- Additive Phase 4 migration: distinguish voided predictions and persist actual_bucket.
-- Safe and non-destructive: preserves all existing tables and rows.
ALTER TYPE "PredictionStatus" ADD VALUE IF NOT EXISTS 'voided';
ALTER TABLE "predictions" ADD COLUMN IF NOT EXISTS "actual_bucket" "PredictionBucket";
