import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261129140000_recruitos_partner_lifecycle_webhooks.sql', import.meta.url), 'utf8');

function functionBody(name) {
  const start = migration.toLowerCase().indexOf('create or replace function public.' + name.toLowerCase());
  assert.notEqual(start, -1, 'missing function ' + name);
  const end = migration.indexOf('$function$;', start);
  assert.notEqual(end, -1, 'unterminated function ' + name);
  return migration.slice(start, end);
}

test('partner lifecycle events are registered in the database constraint, enqueue RPC and subscription RPC', () => {
  for (const type of [
    'recruiter.created', 'recruiter.status_changed', 'recruiter.archived',
    'vendor.created', 'vendor.status_changed', 'vendor.archived',
  ]) {
    assert.ok((migration.match(new RegExp(type.replaceAll('.', '\\.'), 'g')) || []).length >= 3, type);
  }
});

test('partner webhook public projection excludes contact, tax and free-text fields', () => {
  const body = functionBody('recruitos_partner_public_projection');
  for (const forbidden of ['email', 'phone', 'gstin', 'address', 'notes', 'contactName', 'actorId']) {
    assert.equal(body.toLowerCase().includes(forbidden.toLowerCase()), false, forbidden);
  }
  for (const allowed of ['recruiterCode', 'specialties', 'target', 'vendorCode', 'companyName', 'commissionPercent']) {
    assert.ok(body.includes(allowed), allowed);
  }
  assert.ok(body.includes("jsonb_array_elements(p_record->'specialties')"), 'specialty objects are filtered out');
  assert.ok(body.includes("jsonb_typeof(p_record->'target') in ('number', 'string')"), 'target must be scalar');
  assert.ok(body.includes("jsonb_typeof(p_record->'commissionPercent') in ('number', 'string')"), 'commission must be scalar');
});

test('partner events use deterministic tenant/resource idempotency and same-transaction enqueue', () => {
  const body = functionBody('recruitos_emit_partner_workspace_changes');
  assert.ok(body.includes("'partner-ws:'"));
  assert.ok(body.includes('md5('));
  assert.ok(body.includes('public.recruitos_enqueue_webhook_event'));
  assert.ok(body.includes('recruiter.archived'));
  assert.ok(body.includes('vendor.archived'));
  assert.ok(body.includes("v_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}

test('workspace outbox trigger replaces generic partner events with precise lifecycle classification', () => {
  const body = functionBody('recruitos_workspace_webhook_outbox_trigger');
  assert.ok(body.includes("'recruiters'"));
  assert.ok(body.includes("'vendors'"));
  assert.ok(body.includes('recruitos_emit_partner_workspace_changes'));
  assert.equal(body.includes("'Recruiter', 'recruiter.updated'"), false);
  assert.equal(body.includes("'Vendor', 'vendor.updated'"), false);
});

test('partner trigger functions pin search_path and are not executable by application roles', () => {
  const projection = functionBody('recruitos_partner_public_projection');
  assert.ok(projection.includes('language sql'));
  assert.ok(projection.includes('set search_path = pg_catalog, pg_temp'));
  for (const name of ['recruitos_emit_partner_workspace_changes', 'recruitos_workspace_webhook_outbox_trigger']) {
    const body = functionBody(name);
    assert.ok(body.includes('security definer'), name);
    assert.ok(body.includes('set search_path = pg_catalog, pg_temp'), name);
  }
  assert.ok(migration.includes('revoke all on function public.recruitos_emit_partner_workspace_changes'));
  assert.ok(migration.includes('revoke all on function public.recruitos_workspace_webhook_outbox_trigger'));
});
"), 'resource IDs are validated');
});

test('workspace outbox trigger replaces generic partner events with precise lifecycle classification', () => {
  const body = functionBody('recruitos_workspace_webhook_outbox_trigger');
  assert.ok(body.includes("'recruiters'"));
  assert.ok(body.includes("'vendors'"));
  assert.ok(body.includes('recruitos_emit_partner_workspace_changes'));
  assert.equal(body.includes("'Recruiter', 'recruiter.updated'"), false);
  assert.equal(body.includes("'Vendor', 'vendor.updated'"), false);
});

test('partner trigger functions pin search_path and are not executable by application roles', () => {
  const projection = functionBody('recruitos_partner_public_projection');
  assert.ok(projection.includes('language sql'));
  assert.ok(projection.includes('set search_path = pg_catalog, pg_temp'));
  for (const name of ['recruitos_emit_partner_workspace_changes', 'recruitos_workspace_webhook_outbox_trigger']) {
    const body = functionBody(name);
    assert.ok(body.includes('security definer'), name);
    assert.ok(body.includes('set search_path = pg_catalog, pg_temp'), name);
  }
  assert.ok(migration.includes('revoke all on function public.recruitos_emit_partner_workspace_changes'));
  assert.ok(migration.includes('revoke all on function public.recruitos_workspace_webhook_outbox_trigger'));
});
