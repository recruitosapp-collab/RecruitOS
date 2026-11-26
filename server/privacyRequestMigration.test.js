import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync(new URL('../supabase/migrations/20261126183500_recruitos_privacy_request_persistence.sql', import.meta.url), 'utf8')
const lower = sql.toLowerCase()

test('privacy requests and events are tenant-scoped with a composite foreign key', () => {
  assert.match(sql, /primary key\s*\(tenant_id,\s*request_id\)/i)
  assert.match(sql, /primary key\s*\(tenant_id,\s*event_id\)/i)
  assert.match(sql, /foreign key\s*\(tenant_id,\s*request_id\)[\s\S]*references public\.privacy_requests\(tenant_id,\s*request_id\)/i)
  assert.match(sql, /references public\.agencies\(id\)/i)
})

test('both privacy tables enable RLS and deny direct browser/service-role table access', () => {
  assert.match(lower, /alter table public\.privacy_requests enable row level security/)
  assert.match(lower, /alter table public\.privacy_request_events enable row level security/)
  assert.match(lower, /revoke all on table public\.privacy_requests from public,\s*anon,\s*authenticated,\s*service_role/)
  assert.match(lower, /revoke all on table public\.privacy_request_events from public,\s*anon,\s*authenticated,\s*service_role/)
})

test('request events have an append-only mutation trigger', () => {
  assert.match(lower, /before update or delete on public\.privacy_request_events/)
  assert.match(lower, /raise exception 'recruitos privacy request events are append-only'/)
})

test('create and transition functions use SECURITY DEFINER with a fixed search path', () => {
  for (const name of ['recruitos_create_privacy_request', 'recruitos_transition_privacy_request', 'recruitos_get_privacy_request', 'recruitos_list_privacy_requests']) {
    const start = lower.indexOf('function public.' + name)
    assert.notEqual(start, -1, name + ' is missing')
    const fragment = lower.slice(start, start + 500)
    assert.match(fragment, /security definer/)
    assert.match(fragment, /set search_path = public, pg_temp/)
  }
})

test('create locks the tenant and inserts request plus initial event in one RPC', () => {
  assert.match(lower, /perform 1 from public\.agencies where id = p_tenant_id for update/)
  assert.match(lower, /insert into public\.privacy_requests/)
  assert.match(lower, /insert into public\.privacy_request_events/)
  assert.match(lower, /p_event->>'type' <> 'request_received'/)
})

test('transition uses a row lock, optimistic version and immutable request scope', () => {
  assert.match(lower, /where tenant_id = p_tenant_id and request_id = p_request_id\s+for update/)
  assert.match(lower, /if v_current\.version <> p_expected_version then\s+return jsonb_build_object\('saved', false, 'reason', 'conflict'/)
  assert.match(lower, /privacy request identity and scope are immutable/)
  assert.match(lower, /version = version \+ 1/)
})

test('event replay is idempotent only when the existing event metadata matches', () => {
  assert.match(lower, /select \* into v_existing_event[\s\S]*from public\.privacy_request_events/)
  assert.match(lower, /v_existing_event\.event_type = v_event_type/)
  assert.match(lower, /v_existing_event\.changed_fields = v_changed/)
  assert.match(lower, /return jsonb_build_object\('saved', true, 'duplicate', true/)
  assert.match(lower, /v_existing\.payload - array\[[\s\S]*v_existing_event\.request_id/)
})

test('transition events must account for every mutable state field', () => {
  assert.match(lower, /privacy event changed_fields do not match the state delta/)
  assert.match(lower, /'verificationmethod' = any\(v_changed\)/)
  assert.match(lower, /'fulfilmentaction' = any\(v_changed\)/)
  assert.match(lower, /'deliverymode' = any\(v_changed\)/)
})

test('identity, hold, fulfilment and erasure references change only under their matching event', () => {
  assert.match(lower, /identity evidence can only change in an identity verification event/)
  assert.match(lower, /legal hold can only change in a legal hold event/)
  assert.match(lower, /fulfilment evidence can only change in a fulfilment event/)
  assert.match(lower, /erasure plan references can only be invalidated by a legal hold/)
  assert.match(lower, /jsonb_typeof\(p_request->'legalhold'->'active'\) is distinct from 'boolean'/)
})

test('legal holds cannot be silently removed and block erasure fulfilment', () => {
  assert.match(lower, /legal hold cannot be removed without a release event/)
  assert.match(lower, /active legal hold prevents erasure fulfilment/)
  assert.match(lower, /erasure fulfilment requires the separately persisted and approved erasure-plan workflow/)
})

test('list summaries omit subject and requester references and enforce bounded pagination', () => {
  const listStart = lower.indexOf('function public.recruitos_list_privacy_requests')
  const list = lower.slice(listStart)
  assert.match(list, /p_limit not between 1 and 100/)
  assert.match(list, /p_offset not between 0 and 100000/)
  assert.match(list, /'eventcount'/)
  assert.equal(list.includes("'subjectref'"), false)
  assert.equal(list.includes("'requesterref'"), false)
})

test('only service_role can execute the four data RPCs', () => {
  for (const signature of [
    'recruitos_create_privacy_request(uuid, jsonb, jsonb)',
    'recruitos_transition_privacy_request(uuid, text, bigint, jsonb, jsonb)',
    'recruitos_get_privacy_request(uuid, text)',
    'recruitos_list_privacy_requests(uuid, text, integer, integer)',
  ]) {
    assert.ok(lower.includes('revoke all on function public.' + signature + ' from public, anon, authenticated, service_role'))
    assert.ok(lower.includes('grant execute on function public.' + signature + ' to service_role'))
  }
})

test('migration does not execute destructive cleanup or apply itself to a database', () => {
  assert.doesNotMatch(lower, /\b(drop table|truncate table|delete from public\.privacy_)/)
  assert.match(lower, /this migration is intentionally not applied/)
})
