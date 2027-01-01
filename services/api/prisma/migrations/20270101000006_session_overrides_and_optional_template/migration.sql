-- Phase 8.2: Allow custom standalone sessions (nullable template_id) and per-session
-- title/description/category/level overrides so editing a session never mutates its template.

ALTER TABLE "class_sessions"
  ALTER COLUMN "template_id" DROP NOT NULL,
  ADD COLUMN "title" VARCHAR(180),
  ADD COLUMN "description" TEXT,
  ADD COLUMN "category" VARCHAR(80),
  ADD COLUMN "level" "class_level";

ALTER TABLE "class_sessions"
  DROP CONSTRAINT IF EXISTS "class_sessions_template_id_fkey";

ALTER TABLE "class_sessions"
  ADD CONSTRAINT "class_sessions_template_id_fkey"
    FOREIGN KEY ("template_id") REFERENCES "class_templates"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
