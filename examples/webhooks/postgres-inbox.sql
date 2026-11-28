-- Receiver-side example schema. Apply this to the webhook consumer's own
-- PostgreSQL database, NOT to RecruitOS Supabase.
--
-- consumer_id is a server-configured integration identifier. Never take it
-- from an HTTP header, query parameter or webhook payload.
CREATE TABLE IF NOT EXISTS recruitos_receiver_webhook_inbox (
  consumer_id text NOT NULL
    CHECK (length(btrim(consumer_id)) BETWEEN 1 AND 128),
  event_id uuid NOT NULL,
  delivery_id uuid NOT NULL,
  event_type text NOT NULL
    CHECK (length(btrim(event_type)) BETWEEN 1 AND 128),
  event_created_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  processed_at timestamptz,
  CONSTRAINT recruitos_receiver_webhook_inbox_pk
    PRIMARY KEY (consumer_id, event_id),
  CONSTRAINT recruitos_receiver_webhook_inbox_delivery_uk
    UNIQUE (consumer_id, delivery_id)
);

-- Deliberately no payload/body/signature/secret columns. The business effect
-- should be applied in the same transaction as the inbox insert, or written
-- to the consumer's own transactional outbox in that transaction.
