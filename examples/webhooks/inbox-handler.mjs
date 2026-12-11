import {
  RecruitOSWebhookVerificationError,
  verifyRecruitOSWebhook,
} from './node-receiver.mjs';

const INSERT_INBOX_SQL = `
  INSERT INTO recruitos_receiver_webhook_inbox
    (consumer_id, event_id, delivery_id, event_type, event_created_at, received_at)
  VALUES ($1, $2, $3, $4, $5, $6)
  ON CONFLICT DO NOTHING
  RETURNING event_id
`;

const MARK_PROCESSED_SQL = `
  UPDATE recruitos_receiver_webhook_inbox
     SET processed_at = $4
   WHERE consumer_id = $1
     AND event_id = $2
     AND delivery_id = $3
     AND processed_at IS NULL
  RETURNING event_id
`;

const CONSUMER_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function validQueryResult(result, expectedRows) {
  return result
    && result.rowCount === expectedRows
    && Array.isArray(result.rows)
    && result.rows.length === expectedRows;
}

/**
 * Build a transaction adapter for a node-postgres-compatible Pool.
 *
 * The pool is supplied by the receiving application; this example adds no
 * dependency to RecruitOS. The configured consumerId scopes deduplication to
 * one receiving integration and must never come from request data.
 */
export function createPostgresWebhookInbox({ pool, consumerId } = {}) {
  const id = String(consumerId || '').trim();
  if (!pool || typeof pool.connect !== 'function') {
    throw new TypeError('A PostgreSQL pool with connect() is required.');
  }
  if (!CONSUMER_ID.test(id)) {
    throw new TypeError('A valid server-configured webhook consumerId is required.');
  }

  return Object.freeze({
    async transaction(work) {
      if (typeof work !== 'function') throw new TypeError('A transaction callback is required.');
      const client = await pool.connect();
      let begun = false;
      try {
        await client.query('BEGIN');
        begun = true;

        const tx = Object.freeze({
          // Use this same transaction client for application writes. External
          // network side effects belong in the consumer's own transactional
          // outbox, not inside processEvent.
          query: (statement, values = []) => client.query(statement, values),

          async insertInboxIfAbsent({
            eventId,
            deliveryId,
            eventType,
            eventCreatedAt,
            receivedAt,
          }) {
            const result = await client.query(INSERT_INBOX_SQL, [
              id, eventId, deliveryId, eventType, eventCreatedAt, receivedAt,
            ]);
            if (validQueryResult(result, 1)) return true;
            if (validQueryResult(result, 0)) return false;
            throw new Error('Webhook inbox insert returned an unexpected database result.');
          },

          async markInboxProcessed({ eventId, deliveryId, processedAt }) {
            const result = await client.query(MARK_PROCESSED_SQL, [
              id, eventId, deliveryId, processedAt,
            ]);
            if (!validQueryResult(result, 1)) {
              throw new Error('Webhook inbox completion did not update exactly one row.');
            }
          },
        });

        const result = await work(tx);
        await client.query('COMMIT');
        begun = false;
        return result;
      } catch (error) {
        if (begun) {
          try { await client.query('ROLLBACK'); } catch { /* preserve the original failure */ }
        }
        throw error;
      } finally {
        client.release();
      }
    },
  });
}

/**
 * Verify, durably deduplicate and process one RecruitOS webhook.
 *
 * The inbox insert, processEvent database effects and processed marker all
 * share one PostgreSQL transaction. If processEvent throws, the transaction
 * rolls back so a later RecruitOS retry can safely try again. A duplicate
 * event or delivery commits no business side effect and returns status
 * "duplicate", which the HTTP handler should acknowledge with 2xx.
 */
export async function processRecruitOSWebhook({
  rawBody,
  headers,
  secret,
  inbox,
  processEvent,
  now = Date.now,
} = {}) {
  if (!inbox || typeof inbox.transaction !== 'function') {
    throw new TypeError('A durable transactional webhook inbox is required.');
  }
  if (typeof processEvent !== 'function') {
    throw new TypeError('A webhook event processor is required.');
  }
  if (typeof now !== 'function') throw new TypeError('A clock function is required.');

  const verified = verifyRecruitOSWebhook({ rawBody, headers, secret, now });
  const eventCreatedAtMs = Date.parse(verified.event.created_at);
  const receivedAtMs = Number(now());
  if (!Number.isFinite(eventCreatedAtMs) || !Number.isFinite(receivedAtMs)
    || Math.abs(eventCreatedAtMs) > 8.64e15 || Math.abs(receivedAtMs) > 8.64e15) {
    throw new RecruitOSWebhookVerificationError();
  }

  const eventCreatedAt = new Date(eventCreatedAtMs).toISOString();
  const receivedAt = new Date(receivedAtMs).toISOString();

  return inbox.transaction(async (tx) => {
    if (!tx || typeof tx.insertInboxIfAbsent !== 'function'
      || typeof tx.markInboxProcessed !== 'function') {
      throw new TypeError('The inbox transaction adapter is incomplete.');
    }

    const inserted = await tx.insertInboxIfAbsent({
      eventId: verified.eventId,
      deliveryId: verified.deliveryId,
      eventType: verified.event.type,
      eventCreatedAt,
      receivedAt,
    });

    if (inserted === false) {
      return Object.freeze({
        status: 'duplicate',
        eventId: verified.eventId,
        deliveryId: verified.deliveryId,
        attempt: verified.attempt,
      });
    }
    if (inserted !== true) throw new Error('The inbox adapter returned an invalid claim result.');

    await processEvent({
      event: verified.event,
      eventId: verified.eventId,
      deliveryId: verified.deliveryId,
      attempt: verified.attempt,
      tx,
    });

    await tx.markInboxProcessed({
      eventId: verified.eventId,
      deliveryId: verified.deliveryId,
      processedAt: new Date(Number(now())).toISOString(),
    });

    return Object.freeze({
      status: 'processed',
      eventId: verified.eventId,
      deliveryId: verified.deliveryId,
      attempt: verified.attempt,
    });
  });
}
