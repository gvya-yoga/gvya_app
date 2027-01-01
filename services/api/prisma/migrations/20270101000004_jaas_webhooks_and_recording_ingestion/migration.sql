-- Phase 7.1: 8x8 JaaS webhook durable ingestion, deduplication & recording ingestion metadata
-- All timestamps are TIMESTAMPTZ (UTC). Temporary JaaS download URLs and webhook secrets are NEVER stored.

-- 1. Extend live_room_event_type enum for JaaS lifecycle events
ALTER TYPE "live_room_event_type" ADD VALUE IF NOT EXISTS 'ROOM_DESTROYED';
ALTER TYPE "live_room_event_type" ADD VALUE IF NOT EXISTS 'RECORDING_UPLOADED';

-- 2. Add external_recording_id to class_recordings for idempotent RECORDING_UPLOADED ingestion
ALTER TABLE "class_recordings"
  ADD COLUMN "external_recording_id" VARCHAR(128);

CREATE UNIQUE INDEX "class_recordings_external_recording_id_key"
  ON "class_recordings"("external_recording_id");

-- 3. Durable JaaS webhook event ledger (supports deduplication, out-of-order replay & retry tracking)
CREATE TABLE "jaas_webhook_events" (
  "id" UUID NOT NULL,
  "provider" VARCHAR(32) NOT NULL DEFAULT 'JAAS',
  "provider_event_id" VARCHAR(128) NOT NULL,
  "event_type" VARCHAR(64) NOT NULL,
  "fqn" VARCHAR(255),
  "room_slug" VARCHAR(128),
  "jaas_session_id" VARCHAR(128),
  "live_room_id" UUID,
  "auth_verified" BOOLEAN NOT NULL,
  "auth_method" VARCHAR(64),
  "payload_json" JSONB NOT NULL,
  "processing_status" "webhook_processing_status" NOT NULL DEFAULT 'RECEIVED',
  "event_timestamp_utc" TIMESTAMPTZ(6),
  "error_message" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 1,
  "received_at_utc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at_utc" TIMESTAMPTZ(6),

  CONSTRAINT "jaas_webhook_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "jaas_webhook_events_live_room_id_fkey"
    FOREIGN KEY ("live_room_id") REFERENCES "live_rooms"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "jaas_webhook_events_provider_event_id_key"
  ON "jaas_webhook_events"("provider_event_id");
CREATE INDEX "jaas_webhook_events_processing_status_received_at_utc_idx"
  ON "jaas_webhook_events"("processing_status", "received_at_utc");
CREATE INDEX "jaas_webhook_events_live_room_id_event_timestamp_utc_idx"
  ON "jaas_webhook_events"("live_room_id", "event_timestamp_utc");
