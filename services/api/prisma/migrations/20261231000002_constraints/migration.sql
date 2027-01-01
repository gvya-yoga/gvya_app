-- Custom PostgreSQL-specific constraints & partial indexes that Prisma DSL cannot express.
-- Apply after `20261231000001_init`.

-- 1. Academy configuration invariants
ALTER TABLE "academy_configs"
  ADD CONSTRAINT "chk_academy_configs_max_bookings_positive"
    CHECK ("max_bookings_per_week" > 0),
  ADD CONSTRAINT "chk_academy_configs_booking_open_non_negative"
    CHECK ("booking_open_days_ahead" IS NULL OR "booking_open_days_ahead" >= 0),
  ADD CONSTRAINT "chk_academy_configs_booking_close_non_negative"
    CHECK ("booking_close_minutes_before" IS NULL OR "booking_close_minutes_before" >= 0),
  ADD CONSTRAINT "chk_academy_configs_cancel_cutoff_non_negative"
    CHECK ("cancel_free_cutoff_minutes" IS NULL OR "cancel_free_cutoff_minutes" >= 0),
  ADD CONSTRAINT "chk_academy_configs_jitsi_open_non_negative"
    CHECK ("jitsi_join_open_minutes_before" IS NULL OR "jitsi_join_open_minutes_before" >= 0),
  ADD CONSTRAINT "chk_academy_configs_jitsi_close_non_negative"
    CHECK ("jitsi_join_close_minutes_after" IS NULL OR "jitsi_join_close_minutes_after" >= 0);

-- 2. Membership plans & validity windows
ALTER TABLE "membership_plans"
  ADD CONSTRAINT "chk_membership_plans_duration_positive"
    CHECK ("duration_days" > 0),
  ADD CONSTRAINT "chk_membership_plans_credits_positive"
    CHECK ("total_credits" IS NULL OR "total_credits" > 0),
  ADD CONSTRAINT "chk_membership_plans_price_non_negative"
    CHECK ("price_minor" >= 0);

ALTER TABLE "user_memberships"
  ADD CONSTRAINT "chk_user_memberships_valid_window"
    CHECK ("valid_to_utc" > "valid_from_utc");

ALTER TABLE "membership_credit_ledger"
  ADD CONSTRAINT "chk_credit_ledger_delta_nonzero"
    CHECK ("delta" <> 0);

-- 3. Class templates & scheduled sessions
ALTER TABLE "class_templates"
  ADD CONSTRAINT "chk_class_templates_duration_positive"
    CHECK ("default_duration_minutes" > 0),
  ADD CONSTRAINT "chk_class_templates_capacity_positive"
    CHECK ("default_capacity" > 0);

ALTER TABLE "class_sessions"
  ADD CONSTRAINT "chk_class_sessions_time_range"
    CHECK ("ends_at_utc" > "starts_at_utc"),
  ADD CONSTRAINT "chk_class_sessions_capacity_positive"
    CHECK ("capacity" > 0);

-- 4. Booking duplicate prevention (partial unique index — BR-012)
CREATE UNIQUE INDEX "uq_bookings_active_user_session"
  ON "bookings" ("user_id", "session_id")
  WHERE "status" IN ('CONFIRMED', 'ATTENDED');

-- 5. Payment & refund monetary invariants (minor units, integer >= 0 / > 0)
ALTER TABLE "payment_orders"
  ADD CONSTRAINT "chk_payment_orders_amount_non_negative"
    CHECK ("amount_minor" >= 0);

ALTER TABLE "payment_transactions"
  ADD CONSTRAINT "chk_payment_transactions_amount_non_negative"
    CHECK ("amount_minor" >= 0);

ALTER TABLE "refunds"
  ADD CONSTRAINT "chk_refunds_amount_positive"
    CHECK ("amount_minor" > 0);

-- 6. Storage object size non-negative
ALTER TABLE "storage_objects"
  ADD CONSTRAINT "chk_storage_objects_size_non_negative"
    CHECK ("size_bytes" >= 0);

-- 7. Append-only protection for audit_events, payment_webhook_events & membership_credit_ledger
CREATE OR REPLACE FUNCTION "gvya_prevent_mutation"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % operations are prohibited.', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_audit_events_immutable"
  BEFORE UPDATE OR DELETE ON "audit_events"
  FOR EACH ROW EXECUTE FUNCTION "gvya_prevent_mutation"();

CREATE TRIGGER "trg_credit_ledger_immutable"
  BEFORE UPDATE OR DELETE ON "membership_credit_ledger"
  FOR EACH ROW EXECUTE FUNCTION "gvya_prevent_mutation"();
