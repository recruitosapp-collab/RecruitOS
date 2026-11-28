# RecruitOS webhook receiver reference (Node.js)

This example verifies RecruitOS webhook signatures using Node.js built-ins only. It is a receiver-side reference implementation; it does not create a listener, persist replay state, or process business actions for your application.

## Files

- Verifier: [`examples/webhooks/node-receiver.mjs`](../examples/webhooks/node-receiver.mjs)
- Regression tests: [`worker-api/webhookReceiverExample.test.js`](../worker-api/webhookReceiverExample.test.js)

## Capture the raw body first

Do not run JSON/body-parsing middleware before verification. The signature covers the exact UTF-8 bytes sent by RecruitOS. In an HTTP handler, retain the raw `Buffer` and pass it with the original request headers:

```js
import { verifyRecruitOSWebhook } from './examples/webhooks/node-receiver.mjs';

const verified = verifyRecruitOSWebhook({
  rawBody,                  // Buffer captured before JSON parsing
  headers: request.headers, // Node IncomingMessage headers or a Headers object
  secret: process.env.RECRUITOS_WEBHOOK_SECRET,
});

console.log({
  eventId: verified.eventId,
  deliveryId: verified.deliveryId,
  eventType: verified.event.type,
  attempt: verified.attempt,
});
```

Never log the raw body, signing secret, signature header, or candidate/client payload. The example throws one generic verification error so malformed input does not reveal which check failed.

## Replay and idempotency

Signature verification and the five-minute timestamp window authenticate a recent delivery; they do not replace durable deduplication.

Use a persistent inbox table with unique constraints on both `event_id` and `delivery_id`. Insert the inbox row and apply the business side effect in one database transaction, or insert the inbox row and enqueue an internal job in the same transaction. A duplicate event/delivery should return a successful 2xx without repeating the side effect. Do not use an in-memory Set or process-local cache as the production replay store: it is not shared across instances and is lost on restart.

RecruitOS retries retain the same event and delivery IDs while generating a fresh timestamp and HMAC. Treat the event ID as the business idempotency key; the delivery ID identifies the delivery attempt lineage. If processing fails before the transaction commits, allow the sender retry to be processed again.

## Verification contract

The verifier enforces:

- HMAC-SHA256 over `<timestamp>.<delivery-id>.<exact-raw-body>`.
- Constant-time signature comparison using `timingSafeEqual`.
- Matching `X-RecruitOS-Delivered-At` and signature timestamp.
- A maximum absolute clock skew of five minutes.
- Canonical UUID event and delivery IDs.
- Attempt numbers 1 through 8.
- A JSON object whose `id` matches `X-RecruitOS-Event-Id`.
- A non-empty event type, string `created_at`, object `data`, and a maximum body size of 256 KiB.

After signature verification, continue to treat event data as untrusted input: validate the event type and each field against your own business rules before performing side effects.

Run the reference tests with:

```bash
node --test worker-api/webhookReceiverExample.test.js
```

This example does not change the RecruitOS Worker entrypoint, delivery behavior, database schema, credentials, subscriptions, or deployment configuration.
