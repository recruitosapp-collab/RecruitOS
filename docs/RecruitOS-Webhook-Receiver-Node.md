# RecruitOS webhook receiver reference (Node.js)

This receiver-side reference includes exact-byte HMAC verification and a durable PostgreSQL inbox helper. It uses Node.js built-ins plus a node-postgres-compatible pool supplied by the receiving application; it adds no dependency to RecruitOS and does not create or configure any RecruitOS credential or subscription.

## Files

- Signature verifier: [`examples/webhooks/node-receiver.mjs`](../examples/webhooks/node-receiver.mjs)
- Transactional inbox processor: [`examples/webhooks/inbox-handler.mjs`](../examples/webhooks/inbox-handler.mjs)
- Consumer database schema: [`examples/webhooks/postgres-inbox.sql`](../examples/webhooks/postgres-inbox.sql)
- Verifier regression tests: [`worker-api/webhookReceiverExample.test.js`](../worker-api/webhookReceiverExample.test.js)
- Inbox regression tests: [`worker-api/webhookInboxExample.test.js`](../worker-api/webhookInboxExample.test.js)

## Capture the raw body first

Do not run JSON/body-parsing middleware before verification. The signature covers the exact UTF-8 bytes sent by RecruitOS. In an HTTP handler, retain the raw `Buffer` and pass it with the original request headers.

## Durable replay protection

Signature verification and the five-minute timestamp window authenticate a recent delivery; they do not replace durable deduplication. Do not use an in-memory `Set`, process-local cache or timestamp-only check as the production replay store.

The reference processor provides:

- `createPostgresWebhookInbox({ pool, consumerId })` for a node-postgres-compatible `Pool`.
- `processRecruitOSWebhook(...)` to verify the signature, insert an inbox row, invoke the business processor and mark the row processed in one PostgreSQL transaction.
- Unique keys on `(consumer_id, event_id)` and `(consumer_id, delivery_id)`. Either collision is acknowledged as a duplicate without repeating the business effect.
- Transaction rollback if the business processor or completion marker fails. A later RecruitOS retry can then process the event again.
- No storage of raw payload, signature, signing secret or response body.

Apply [`examples/webhooks/postgres-inbox.sql`](../examples/webhooks/postgres-inbox.sql) to the receiving application's own database, not to RecruitOS Supabase. The `consumerId` is a fixed server configuration value identifying this receiving integration. Never accept it from an HTTP header, query parameter or webhook payload.

### Example

The receiving application supplies its own PostgreSQL pool and application-specific event validation/SQL. All database effects in `processEvent` must use the supplied `tx` client so they commit or roll back with the inbox row. For non-database side effects, insert a job into the receiving application's own transactional outbox using that same `tx`; do not call an external service before the transaction commits.

```js
import { Pool } from 'pg';
import {
  createPostgresWebhookInbox,
  processRecruitOSWebhook,
} from './examples/webhooks/inbox-handler.mjs';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const inbox = createPostgresWebhookInbox({
  pool,
  consumerId: process.env.RECRUITOS_WEBHOOK_CONSUMER_ID,
});

const supportedEvents = new Set(['candidate.updated', 'submission.stage_changed']);

async function receiveRecruitOSWebhook(request, response, rawBody) {
  try {
    const result = await processRecruitOSWebhook({
      rawBody, // Buffer captured before JSON parsing
      headers: request.headers,
      secret: process.env.RECRUITOS_WEBHOOK_SECRET,
      inbox,
      processEvent: async ({ event, tx }) => {
        if (!supportedEvents.has(event.type)) {
          throw new Error('Unsupported RecruitOS event type.');
        }

        // Replace this with the consumer's own validated, parameterized SQL.
        // The same transaction client is used for the inbox and business write.
        await tx.query(
          'INSERT INTO consumer_event_log (event_id, event_type) VALUES ($1, $2)',
          [event.id, event.type],
        );
      },
    });

    // A duplicate is a successful acknowledgement; do not run the side effect again.
    return response.status(200).json({ received: true, duplicate: result.status === 'duplicate' });
  } catch {
    // Do not log secrets, signature headers or payloads. A non-2xx response
    // allows RecruitOS to retry after a rolled-back processing transaction.
    return response.status(503).json({ received: false });
  }
}
```

If processing fails before commit, the inbox insert and application writes roll back together. Return a non-2xx response so RecruitOS can retry. After a successful commit, acknowledge duplicates with 2xx.

RecruitOS retries retain the same event and delivery IDs while generating a fresh timestamp and HMAC. Event ID is the business idempotency key; delivery ID is an additional unique delivery-lineage guard.

## Verification contract

The verifier enforces:

- HMAC-SHA256 over `<timestamp>.<delivery-id>.<exact-raw-body>`.
- Constant-time signature comparison using `timingSafeEqual`.
- Matching `X-RecruitOS-Delivered-At` and signature timestamp.
- A maximum absolute clock skew of five minutes.
- Canonical UUID event and delivery IDs.
- Attempt numbers 1 through 8.
- A JSON object whose `id` matches `X-RecruitOS-Event-Id`.
- A non-empty event type, valid `created_at`, object `data`, and a maximum body size of 256 KiB.

After signature verification, continue to treat event data as untrusted input: validate the event type and each field against your own business rules before performing side effects.

Run the reference tests with:

```bash
node --test worker-api/webhookReceiverExample.test.js worker-api/webhookInboxExample.test.js
```

The PostgreSQL inbox schema is an example for a receiving application's database. It does not change RecruitOS migrations, the RecruitOS Worker entrypoint, credentials, subscriptions, delivery behavior or deployment configuration.
