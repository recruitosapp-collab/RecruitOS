import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  createPostgresWebhookInbox,
  processRecruitOSWebhook,
} from '../examples/webhooks/inbox-handler.mjs';

const SECRET = 'recruitos-reference-secret-' + 'x'.repeat(24);
const NOW = Date.parse('2026-11-28T08:00:00.000Z');

function signedRequest({
  eventId = randomUUID(),
  deliveryId = randomUUID(),
  eventType = 'candidate.updated',
  createdAt = new Date(NOW).toISOString(),
  timestamp = Math.floor(NOW / 1000),
  data = { id: 'candidate-123', changed_fields: ['status'] },
} = {}) {
  const body = Buffer.from(JSON.stringify({
    id: eventId,
    type: eventType,
    created_at: createdAt,
    data,
  }));
  const signature = createHmac('sha256', SECRET)
    .update(Buffer.from(String(timestamp) + '.' + deliveryId + '.'))
    .update(body)
    .digest('hex');
  return {
    rawBody: body,
    headers: new Headers({
      'X-RecruitOS-Event-Id': eventId,
      'X-RecruitOS-Delivery-Id': deliveryId,
      'X-RecruitOS-Delivered-At': String(timestamp),
      'X-RecruitOS-Attempt': '1',
      'X-RecruitOS-Signature': 't=' + timestamp + ',v1=' + signature,
    }),
    eventId,
    deliveryId,
  };
}

function createFakePool() {
  const state = { inbox: [], effects: [] };
  const flags = { failMark: false };
  const metrics = { connections: 0, releases: 0, commits: 0, rollbacks: 0 };

  const pool = {
    async connect() {
      metrics.connections += 1;
      const working = {
        inbox: state.inbox.map((row) => ({ ...row })),
        effects: state.effects.map((row) => ({ ...row })),
      };
      return {
        async query(statement, values = []) {
          const sql = String(statement).trim().replace(/\s+/g, ' ');
          if (sql === 'BEGIN') return { rowCount: null, rows: [] };
          if (sql === 'COMMIT') {
            state.inbox = working.inbox;
            state.effects = working.effects;
            metrics.commits += 1;
            return { rowCount: null, rows: [] };
          }
          if (sql === 'ROLLBACK') {
            metrics.rollbacks += 1;
            return { rowCount: null, rows: [] };
          }
          if (sql.startsWith('INSERT INTO recruitos_receiver_webhook_inbox')) {
            const [consumerId, eventId, deliveryId, eventType, eventCreatedAt, receivedAt] = values;
            const duplicate = working.inbox.some((row) => row.consumerId === consumerId
              && (row.eventId === eventId || row.deliveryId === deliveryId));
            if (duplicate) return { rowCount: 0, rows: [] };
            working.inbox.push({
              consumerId, eventId, deliveryId, eventType, eventCreatedAt, receivedAt, processedAt: null,
            });
            return { rowCount: 1, rows: [{ event_id: eventId }] };
          }
          if (sql.startsWith('UPDATE recruitos_receiver_webhook_inbox')) {
            if (flags.failMark) return { rowCount: 0, rows: [] };
            const [consumerId, eventId, deliveryId, processedAt] = values;
            const row = working.inbox.find((item) => item.consumerId === consumerId
              && item.eventId === eventId && item.deliveryId === deliveryId && item.processedAt === null);
            if (!row) return { rowCount: 0, rows: [] };
            row.processedAt = processedAt;
            return { rowCount: 1, rows: [{ event_id: eventId }] };
          }
          if (sql.startsWith('INSERT INTO receiver_business_events')) {
            working.effects.push({ eventId: values[0], candidateId: values[1] });
            return { rowCount: 1, rows: [] };
          }
          throw new Error('Unexpected fake SQL statement.');
        },
        release() { metrics.releases += 1; },
      };
    },
  };
  return { pool, state, metrics, flags };
}

function processor() {
  return async ({ event, tx }) => {
    await tx.query(
      'INSERT INTO receiver_business_events (event_id, candidate_id) VALUES ($1, $2)',
      [event.id, event.data.id],
    );
  };
}

test('processes one signed event once and acknowledges a duplicate event ID', async () => {
  const fake = createFakePool();
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: 'recruitos-prod-main' });
  const first = signedRequest();
  const firstResult = await processRecruitOSWebhook({
    ...first, secret: SECRET, inbox, processEvent: processor(), now: () => NOW,
  });
  assert.equal(firstResult.status, 'processed');
  assert.equal(fake.state.inbox.length, 1);
  assert.ok(fake.state.inbox[0].processedAt);
  assert.equal(fake.state.effects.length, 1);

  // A second delivery ID for the same event is still a duplicate business event.
  const retry = signedRequest({ eventId: first.eventId, deliveryId: randomUUID() });
  const duplicateResult = await processRecruitOSWebhook({
    ...retry, secret: SECRET, inbox, processEvent: processor(), now: () => NOW,
  });
  assert.equal(duplicateResult.status, 'duplicate');
  assert.equal(fake.state.inbox.length, 1);
  assert.equal(fake.state.effects.length, 1);
  assert.equal(fake.metrics.commits, 2);
});

test('a reused delivery ID cannot be attached to a different event', async () => {
  const fake = createFakePool();
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: 'recruitos-prod-main' });
  const first = signedRequest();
  await processRecruitOSWebhook({ ...first, secret: SECRET, inbox, processEvent: processor(), now: () => NOW });

  const collision = signedRequest({ eventId: randomUUID(), deliveryId: first.deliveryId });
  const result = await processRecruitOSWebhook({
    ...collision, secret: SECRET, inbox, processEvent: processor(), now: () => NOW,
  });
  assert.equal(result.status, 'duplicate');
  assert.equal(fake.state.inbox.length, 1);
  assert.equal(fake.state.effects.length, 1);
});

test('business failure rolls back inbox and side effects so a sender retry can process', async () => {
  const fake = createFakePool();
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: 'recruitos-prod-main' });
  const request = signedRequest();

  await assert.rejects(processRecruitOSWebhook({
    ...request,
    secret: SECRET,
    inbox,
    processEvent: async ({ event, tx }) => {
      await tx.query(
        'INSERT INTO receiver_business_events (event_id, candidate_id) VALUES ($1, $2)',
        [event.id, event.data.id],
      );
      throw new Error('simulated business transaction failure');
    },
    now: () => NOW,
  }), /simulated business transaction failure/);

  assert.equal(fake.state.inbox.length, 0);
  assert.equal(fake.state.effects.length, 0);
  assert.equal(fake.metrics.rollbacks, 1);

  const retry = await processRecruitOSWebhook({
    ...request, secret: SECRET, inbox, processEvent: processor(), now: () => NOW,
  });
  assert.equal(retry.status, 'processed');
  assert.equal(fake.state.inbox.length, 1);
  assert.equal(fake.state.effects.length, 1);
});

test('rejects an invalid event timestamp before opening a database transaction', async () => {
  const fake = createFakePool();
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: 'recruitos-prod-main' });
  const request = signedRequest({ createdAt: 'not-a-date' });
  await assert.rejects(processRecruitOSWebhook({
    ...request, secret: SECRET, inbox, processEvent: processor(), now: () => NOW,
  }), { code: 'RECRUITOS_WEBHOOK_VERIFICATION_FAILED' });
  assert.equal(fake.metrics.connections, 0);
});

test('a failed processed marker rolls back the inbox claim and business write', async () => {
  const fake = createFakePool();
  fake.flags.failMark = true;
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: 'recruitos-prod-main' });
  const request = signedRequest();

  await assert.rejects(processRecruitOSWebhook({
    ...request, secret: SECRET, inbox, processEvent: processor(), now: () => NOW,
  }), /completion did not update exactly one row/);
  assert.equal(fake.state.inbox.length, 0);
  assert.equal(fake.state.effects.length, 0);
  assert.equal(fake.metrics.rollbacks, 1);
  assert.equal(fake.metrics.releases, 1);

  fake.flags.failMark = false;
  const retry = await processRecruitOSWebhook({
    ...request, secret: SECRET, inbox, processEvent: processor(), now: () => NOW,
  });
  assert.equal(retry.status, 'processed');
  assert.equal(fake.state.inbox.length, 1);
  assert.equal(fake.state.effects.length, 1);
});

test('deduplication is isolated by the server-configured consumer ID', async () => {
  const fake = createFakePool();
  const primary = createPostgresWebhookInbox({ pool: fake.pool, consumerId: 'consumer-primary' });
  const secondary = createPostgresWebhookInbox({ pool: fake.pool, consumerId: 'consumer-secondary' });
  const request = signedRequest();

  const first = await processRecruitOSWebhook({
    ...request, secret: SECRET, inbox: primary, processEvent: processor(), now: () => NOW,
  });
  const second = await processRecruitOSWebhook({
    ...request, secret: SECRET, inbox: secondary, processEvent: processor(), now: () => NOW,
  });
  assert.equal(first.status, 'processed');
  assert.equal(second.status, 'processed');
  assert.equal(fake.state.inbox.length, 2);
  assert.deepEqual(fake.state.inbox.map((row) => row.consumerId).sort(), [
    'consumer-primary', 'consumer-secondary',
  ]);
  assert.equal(fake.state.effects.length, 2);
});

test('requires a server-configured consumer ID and a PostgreSQL pool', () => {
  assert.throws(() => createPostgresWebhookInbox({ consumerId: 'receiver' }), /pool/);
  assert.throws(() => createPostgresWebhookInbox({ pool: { connect() {} }, consumerId: '../tenant' }), /consumerId/);
  assert.throws(() => createPostgresWebhookInbox({ pool: { connect() {} }, consumerId: '' }), /consumerId/);
});

test('PostgreSQL schema has unique event and delivery keys and stores no payload or secret', async () => {
  const sql = await readFile(new URL('../examples/webhooks/postgres-inbox.sql', import.meta.url), 'utf8');
  assert.match(sql, /PRIMARY KEY\s*\(consumer_id,\s*event_id\)/i);
  assert.match(sql, /UNIQUE\s*\(consumer_id,\s*delivery_id\)/i);
  const columns = sql.match(/CREATE TABLE IF NOT EXISTS recruitos_receiver_webhook_inbox\\s*\\(([\\s\\S]*?)\\);/i)?.[1] || '';\n  assert.ok(columns, 'expected the inbox table definition');\n  assert.doesNotMatch(columns, /\\b(?:raw_body|payload_json|signature|secret_ciphertext)\\b/i);
});
