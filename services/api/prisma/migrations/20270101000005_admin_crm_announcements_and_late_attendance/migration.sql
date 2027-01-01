-- Phase 8: Admin CRM support (LATE attendance status & academy announcements)
-- Minimal additive migration; preserves all existing tables and constraints.

ALTER TYPE "attendance_status" ADD VALUE IF NOT EXISTS 'LATE';

CREATE TYPE "announcement_status" AS ENUM (
  'DRAFT',
  'SCHEDULED',
  'PUBLISHED',
  'UNPUBLISHED'
);

CREATE TYPE "announcement_audience" AS ENUM (
  'ALL_CUSTOMERS',
  'ACTIVE_MEMBERS',
  'INSTRUCTORS',
  'ALL_USERS'
);

CREATE TABLE "announcements" (
  "id" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "body" TEXT NOT NULL,
  "audience" "announcement_audience" NOT NULL DEFAULT 'ALL_CUSTOMERS',
  "status" "announcement_status" NOT NULL DEFAULT 'DRAFT',
  "scheduled_for_utc" TIMESTAMPTZ(6),
  "published_at_utc" TIMESTAMPTZ(6),
  "unpublished_at_utc" TIMESTAMPTZ(6),
  "queued_notifications_count" INTEGER NOT NULL DEFAULT 0,
  "created_by_user_id" UUID NOT NULL,
  "created_at_utc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at_utc" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "announcements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "announcements_created_by_user_id_fkey"
    FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "announcements_status_created_at_utc_idx"
  ON "announcements"("status", "created_at_utc");
CREATE INDEX "announcements_scheduled_for_utc_idx"
  ON "announcements"("scheduled_for_utc");
