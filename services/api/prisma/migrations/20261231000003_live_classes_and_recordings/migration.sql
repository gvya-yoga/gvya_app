-- Phase 7: Jitsi Live Classes, Participant Tracking, Events, Recordings & Access Logs
-- All timestamps are TIMESTAMPTZ (UTC). Signing secrets are NEVER stored in PostgreSQL.

-- 1. Extend existing LiveRoomStatus enum safely
ALTER TYPE "live_room_status" ADD VALUE IF NOT EXISTS 'ENDED';
ALTER TYPE "live_room_status" ADD VALUE IF NOT EXISTS 'CANCELLED';

-- 2. New enums
CREATE TYPE "live_event_source" AS ENUM (
  'JITSI_WEBHOOK',
  'INSTRUCTOR_ACTION',
  'CLIENT_REPORTED'
);

CREATE TYPE "live_room_event_type" AS ENUM (
  'ROOM_CREATED',
  'ROOM_OPENED',
  'TOKEN_ISSUED',
  'PARTICIPANT_JOINED',
  'PARTICIPANT_LEFT',
  'PARTICIPANT_REJOINED',
  'ROOM_ENDED',
  'ROOM_CANCELLED'
);

CREATE TYPE "recording_status" AS ENUM (
  'PENDING',
  'PROCESSING',
  'READY',
  'FAILED',
  'EXPIRED',
  'DELETED'
);

CREATE TYPE "recording_access_scope" AS ENUM (
  'BOOKED_CUSTOMERS_ONLY',
  'ACTIVE_MEMBERS',
  'INSTRUCTOR_ADMIN_ONLY'
);

-- 3. Extend live_rooms table
ALTER TABLE "live_rooms"
  ADD COLUMN "provider" VARCHAR(32) NOT NULL DEFAULT 'JITSI',
  ADD COLUMN "host_user_id" UUID,
  ADD COLUMN "recording_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "recording_consent_notice" TEXT,
  ADD COLUMN "opened_at_utc" TIMESTAMPTZ(6),
  ADD COLUMN "ended_at_utc" TIMESTAMPTZ(6);

ALTER TABLE "live_rooms"
  ADD CONSTRAINT "live_rooms_host_user_id_fkey"
    FOREIGN KEY ("host_user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "live_rooms_status_idx" ON "live_rooms"("status");

-- 4. live_participant_sessions table (tracks join/leave/reconnect intervals)
CREATE TABLE "live_participant_sessions" (
  "id" UUID NOT NULL,
  "live_room_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "booking_id" UUID,
  "role" "user_role" NOT NULL,
  "client_event_id" VARCHAR(128),
  "source" "live_event_source" NOT NULL DEFAULT 'CLIENT_REPORTED',
  "joined_at_utc" TIMESTAMPTZ(6) NOT NULL,
  "left_at_utc" TIMESTAMPTZ(6),
  "duration_seconds" INTEGER,
  "created_at_utc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "live_participant_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "live_participant_sessions_live_room_id_fkey"
    FOREIGN KEY ("live_room_id") REFERENCES "live_rooms"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "live_participant_sessions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "live_participant_sessions_booking_id_fkey"
    FOREIGN KEY ("booking_id") REFERENCES "bookings"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "chk_live_participant_duration_non_negative"
    CHECK ("duration_seconds" IS NULL OR "duration_seconds" >= 0),
  CONSTRAINT "chk_live_participant_left_after_join"
    CHECK ("left_at_utc" IS NULL OR "left_at_utc" >= "joined_at_utc")
);

CREATE INDEX "live_participant_sessions_live_room_id_user_id_idx"
  ON "live_participant_sessions"("live_room_id", "user_id");
CREATE INDEX "live_participant_sessions_live_room_id_joined_at_utc_idx"
  ON "live_participant_sessions"("live_room_id", "joined_at_utc");
CREATE INDEX "live_participant_sessions_booking_id_idx"
  ON "live_participant_sessions"("booking_id");

-- Idempotent event deduplication per room
CREATE UNIQUE INDEX "uq_live_participant_room_client_event"
  ON "live_participant_sessions"("live_room_id", "client_event_id")
  WHERE "client_event_id" IS NOT NULL;

-- 5. live_room_events (append-only lifecycle & event log)
CREATE TABLE "live_room_events" (
  "id" UUID NOT NULL,
  "live_room_id" UUID NOT NULL,
  "user_id" UUID,
  "event_type" "live_room_event_type" NOT NULL,
  "source" "live_event_source" NOT NULL,
  "external_event_id" VARCHAR(128),
  "metadata_json" JSONB NOT NULL,
  "occurred_at_utc" TIMESTAMPTZ(6) NOT NULL,
  "created_at_utc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "live_room_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "live_room_events_live_room_id_fkey"
    FOREIGN KEY ("live_room_id") REFERENCES "live_rooms"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "live_room_events_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "live_room_events_external_event_id_key"
  ON "live_room_events"("external_event_id");
CREATE INDEX "live_room_events_live_room_id_occurred_at_utc_idx"
  ON "live_room_events"("live_room_id", "occurred_at_utc");
CREATE INDEX "live_room_events_user_id_occurred_at_utc_idx"
  ON "live_room_events"("user_id", "occurred_at_utc");

CREATE TRIGGER "trg_live_room_events_immutable"
  BEFORE UPDATE OR DELETE ON "live_room_events"
  FOR EACH ROW EXECUTE FUNCTION "gvya_prevent_mutation"();

-- 6. class_recordings
CREATE TABLE "class_recordings" (
  "id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  "live_room_id" UUID,
  "storage_object_id" UUID,
  "title" VARCHAR(200) NOT NULL,
  "description" TEXT,
  "status" "recording_status" NOT NULL DEFAULT 'PENDING',
  "access_scope" "recording_access_scope" NOT NULL DEFAULT 'BOOKED_CUSTOMERS_ONLY',
  "duration_seconds" INTEGER,
  "failure_reason" TEXT,
  "recorded_at_utc" TIMESTAMPTZ(6),
  "available_from_utc" TIMESTAMPTZ(6),
  "expires_at_utc" TIMESTAMPTZ(6),
  "retention_days" INTEGER,
  "created_by_user_id" UUID,
  "created_at_utc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at_utc" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "class_recordings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "class_recordings_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "class_sessions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "class_recordings_live_room_id_fkey"
    FOREIGN KEY ("live_room_id") REFERENCES "live_rooms"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "class_recordings_storage_object_id_fkey"
    FOREIGN KEY ("storage_object_id") REFERENCES "storage_objects"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "class_recordings_created_by_user_id_fkey"
    FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "chk_class_recordings_duration_non_negative"
    CHECK ("duration_seconds" IS NULL OR "duration_seconds" >= 0),
  CONSTRAINT "chk_class_recordings_retention_positive"
    CHECK ("retention_days" IS NULL OR "retention_days" > 0),
  CONSTRAINT "chk_class_recordings_window"
    CHECK ("expires_at_utc" IS NULL OR "available_from_utc" IS NULL OR "expires_at_utc" > "available_from_utc")
);

CREATE UNIQUE INDEX "class_recordings_storage_object_id_key"
  ON "class_recordings"("storage_object_id");
CREATE INDEX "class_recordings_session_id_status_idx"
  ON "class_recordings"("session_id", "status");
CREATE INDEX "class_recordings_status_available_from_utc_expires_at_utc_idx"
  ON "class_recordings"("status", "available_from_utc", "expires_at_utc");

-- 7. recording_access_logs (append-only audit log for signed playback access)
CREATE TABLE "recording_access_logs" (
  "id" UUID NOT NULL,
  "recording_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "granted" BOOLEAN NOT NULL,
  "deny_reason" VARCHAR(128),
  "signed_url_expires_at_utc" TIMESTAMPTZ(6),
  "request_id" VARCHAR(128),
  "created_at_utc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "recording_access_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recording_access_logs_recording_id_fkey"
    FOREIGN KEY ("recording_id") REFERENCES "class_recordings"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "recording_access_logs_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "recording_access_logs_recording_id_created_at_utc_idx"
  ON "recording_access_logs"("recording_id", "created_at_utc");
CREATE INDEX "recording_access_logs_user_id_created_at_utc_idx"
  ON "recording_access_logs"("user_id", "created_at_utc");

CREATE TRIGGER "trg_recording_access_logs_immutable"
  BEFORE UPDATE OR DELETE ON "recording_access_logs"
  FOR EACH ROW EXECUTE FUNCTION "gvya_prevent_mutation"();
