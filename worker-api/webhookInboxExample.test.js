import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import {
  createPostgresWebhookInbox,
  processRecruitOSWebhook,
} from '../examples/webhooks/inbox-handler.mjs';

const NOW_MS = Date.parse('2026-11-29T05:30:00.000Z');
const SECRET = 'recruitos-inbox-test-secret-' + 'z'.repeat(24);
const EVENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DELIVERY_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CONSUMER_ID = 'erp-prod';

function signedInput() {
  const timestamp = String(Math.floor(NOW_MS / 1000));
  const event = {
    id: EVENT_ID,
    type: 'invoice.status_changed',
    created_at: '2026-11-29T05:29:00.000Z',
    data: { invoice_id: 'invoice-1', status: 'Issued' },
  };
  const rawBody = Buffer.from(JSON.stringify(event), 'utf8');
  const signature = createHmac('sha256', SECRET)
    .update(Buffer.from(timestamp + '.' + DELIVERY_ID + '.', 'utf8'))
    .update(rawBody)
    .digest('hex');
  return {
    rawBody,
    headers: {
      'x-recruitos-signature': 't=' + timestamp + ',v1=' + signature,
      'x-recruitos-delivered-at': timestamp,
      'x-recruitos-event-id': EVENT_ID,
      'x-recruitos-delivery-id': DELIVERY_ID,
      'x-recruitos-attempt': '1',
    },
    secret: SECRET,
    now: () => NOW_MS,
  };
}

function resign(input) {
  const timestamp = input.headers['x-recruitos-delivered-at'];
  const deliveryId = input.headers['x-recruitos-delivery-id'];
  const signature = createHmac('sha256', input.secret)
    .update(Buffer.from(timestamp + '.' + deliveryId + '.', 'utf8'))
    .update(input.rawBody)
    .digest('hex');
  input.headers['x-recruitos-signature'] = 't=' + timestamp + ',v1=' + signature;
  return input;
}

function fakePool({ insertRowCount = 1, updateRowCount = 1, failRollback = false } = {}) {
  const statements = [];
  let released = 0;
  const client = {
    async query(statement, values = []) {
      statements.push({ statement, values });
      if (statement === 'ROLLBACK' && failRollback) throw new Error('rollback transport failure');
      const normalized = statement.trimStart();
      if (normalized.startsWith('INSERT INTO recruitos_receiver_webhook_inbox')) {
        return insertRowCount === 1
          ? { rowCount: 1, rows: [{ event_id: EVENT_ID }] }
          : { rowCount: 0, rows: [] };
      }
      if (normalized.startsWith('UPDATE recruitos_receiver_webhook_inbox')) {
        return updateRowCount === 1
          ? { rowCount: 1, rows: [{ event_id: EVENT_ID }] }
          : { rowCount: 0, rows: [] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() { released += 1; },
  };
  return {
    statements,
    client,
    get released() { return released; },
    pool: { async connect() { return client; } },
  };
}

test('processes a verified event in one PostgreSQL transaction and commits the inbox marker with business writes', async () => {
  const fake = fakePool();
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: CONSUMER_ID });
  let processed = 0;
  const result = await processRecruitOSWebhook({
    ...signedInput(),
    inbox,
    processEvent: async ({ event, eventId, deliveryId, tx }) => {
      processed += 1;
      assert.equal(event.id, eventId);
      assert.equal(eventId, EVENT_ID);
      assert.equal(deliveryId, DELIVERY_ID);
      await tx.query('INSERT INTO consumer_event_log (event_id) VALUES ($1)', [eventId]);
    },
  });

  assert.equal(result.status, 'processed');
  assert.equal(processed, 1);
  assert.equal(fake.statements.length, 5);
  assert.equal(fake.statements[0].statement, 'BEGIN');
  assert.match(fake.statements[1].statement, /^\s*INSERT INTO recruitos_receiver_webhook_inbox/i);
  assert.equal(fake.statements[2].statement, 'INSERT INTO consumer_event_log (event_id) VALUES ($1)');
  assert.match(fake.statements[3].statement, /^\s*UPDATE recruitos_receiver_webhook_inbox/i);
  assert.equal(fake.statements[4].statement, 'COMMIT');
  assert.equal(fake.statements[1].values[0], CONSUMER_ID);
  assert.equal(fake.statements[1].values[1], EVENT_ID);
  assert.equal(fake.statements[1].values[2], DELIVERY_ID);
  assert.equal(fake.released, 1);
});

test('acknowledges a duplicate event without repeating its business side effect', async () => {
  const fake = fakePool({ insertRowCount: 0 });
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: CONSUMER_ID });
  let processed = 0;
  const result = await processRecruitOSWebhook({
    ...signedInput(),
    inbox,
    processEvent: async () => { processed += 1; },
  });

  assert.equal(result.status, 'duplicate');
  assert.equal(result.eventId, EVENT_ID);
  assert.equal(result.deliveryId, DELIVERY_ID);
  assert.equal(processed, 0);
  assert.equal(fake.statements.length, 3);
  assert.equal(fake.statements[0].statement, 'BEGIN');
  assert.match(fake.statements[1].statement, /^\s*INSERT INTO recruitos_receiver_webhook_inbox/i);
  assert.equal(fake.statements[2].statement, 'COMMIT');
  assert.match(fake.statements[1].statement, /ON CONFLICT DO NOTHING/i);
  assert.equal(fake.released, 1);
});

test('rejects an invalid event creation timestamp before opening a database transaction', async () => {
  const fake = fakePool();
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: CONSUMER_ID });
  const input = signedInput();
  const event = JSON.parse(input.rawBody.toString('utf8'));
  event.created_at = 'not-a-timestamp';
  input.rawBody = Buffer.from(JSON.stringify(event), 'utf8');
  resign(input);

  await assert.rejects(
    processRecruitOSWebhook({
      ...input,
      inbox,
      processEvent: async () => {},
    }),
    /verification failed/i,
  );
  assert.equal(fake.statements.length, 0);
  assert.equal(fake.released, 0);
});

test('rolls back the inbox insert when the consumer business handler fails', async () => {
  const fake = fakePool();
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: CONSUMER_ID });
  await assert.rejects(
    processRecruitOSWebhook({
      ...signedInput(),
      inbox,
      processEvent: async () => { throw new Error('consumer write failed'); },
    }),
    /consumer write failed/,
  );
  assert.equal(fake.statements.at(-1).statement, 'ROLLBACK');
  assert.equal(fake.statements.some((item) => item.statement === 'COMMIT'), false);
  assert.equal(fake.released, 1);
});

test('rolls back when the processed marker does not update exactly one inbox row', async () => {
  const fake = fakePool({ updateRowCount: 0 });
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: CONSUMER_ID });
  await assert.rejects(
    processRecruitOSWebhook({
      ...signedInput(),
      inbox,
      processEvent: async () => {},
    }),
    /completion did not update exactly one row/,
  );
  assert.equal(fake.statements.at(-1).statement, 'ROLLBACK');
  assert.equal(fake.statements.some((item) => item.statement === 'COMMIT'), false);
  assert.equal(fake.released, 1);
});

test('preserves the original processing error if rollback itself fails', async () => {
  const fake = fakePool({ failRollback: true });
  const inbox = createPostgresWebhookInbox({ pool: fake.pool, consumerId: CONSUMER_ID });
  await assert.rejects(
    processRecruitOSWebhook({
      ...signedInput(),
      inbox,
      processEvent: async () => { throw new Error('original business failure'); },
    }),
    /original business failure/,
  );
  assert.equal(fake.released, 1);
});

test('requires a server-configured consumer ID and a connect-capable PostgreSQL pool', () => {
  assert.throws(() => createPostgresWebhookInbox({ consumerId: CONSUMER_ID }), /PostgreSQL pool/);
  assert.throws(() => createPostgresWebhookInbox({ pool: { connect() {} }, consumerId: 'bad id' }), /consumerId/);
  assert.throws(() => createPostgresWebhookInbox({ pool: { connect() {} }, consumerId: '' }), /consumerId/);
});

test('receiver inbox schema enforces event and delivery uniqueness without storing payloads or secrets', () => {
  const sql = readFileSync(new URL('../examples/webhooks/postgres-inbox.sql', import.meta.url), 'utf8');
  assert.match(sql, /PRIMARY KEY\s*\(consumer_id,\s*event_id\)/i);
  assert.match(sql, /UNIQUE\s*\(consumer_id,\s*delivery_id\)/i);
  const tableDefinition = sql.slice(sql.indexOf('CREATE TABLE'));
  assert.doesNotMatch(tableDefinition, /^\s*(?:payload|raw_body|signature|secret_ciphertext)\s+/im);
});
