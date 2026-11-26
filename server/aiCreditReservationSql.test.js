import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migrationUrl = new URL('../supabase/migrations/20261126094000_recruitos_ai_credit_reservation_rpcs.sql', import.meta.url)
const verificationUrl = new URL('../supabase/verification/ai_credit_reservation_rpcs.sql', import.meta.url)
const spendMigrationUrl = new URL('../supabase/migrations/20261126214000_recruitos_ai_credit_bucket_spending.sql', import.meta.url)

test('cloud AI reservation migration adds append-only reservation ledger event types', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /'reservation',\s*'reservation_release'/)
  assert.match(sql, /credits_delta < 0/)
  assert.match(sql, /credits_delta > 0/)
  assert.match(sql, /ai_credit_ledger_generation_lookup_idx/)
  assert.match(sql, /not valid/i)
})

test('reserve RPC validates calendar month, explicit unlimited semantics and tenant serialization', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_reserve/)
  assert.ok(sql.includes('p_month is null'))
  assert.ok(sql.includes('p_month !~'))
  assert.ok(sql.includes('left(p_month, 4) = \'0000\''))
  assert.match(sql, /p_included_credits is not null and p_included_credits < 0/)
  assert.match(sql, /pg_advisory_xact_lock/)
  assert.match(sql, /ai-reservation:/)
  assert.match(sql, /included-grant:/)
  assert.match(sql, /'unmetered'/)
  assert.match(sql, /for update/i)
  assert.match(sql, /on conflict \(tenant_id, idempotency_key\) do nothing/i)
  assert.match(sql, /Purchased\/admin buckets are intentionally not spent/)
  assert.match(sql, /security invoker/i)
})

test('settlement and pre-success release are separate atomic ledger transitions', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_settle/)
  assert.match(sql, /recruitos_ai_credit_release/)
  assert.match(sql, /Released reservation when settling successful AI generation/)
  assert.match(sql, /Successful AI generation \(reservation settled\)/)
  assert.match(sql, /AI credit reservation was already released before settlement/)
  assert.match(sql, /A settled AI generation cannot be released as a pre-success failure/)
})

test('refund RPC requires explicit approval attribution and only refunds settled generations', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_refund/)
  assert.match(sql, /p_approved_by is null/)
  assert.match(sql, /p_approval_reference is null/)
  assert.match(sql, /Only a verified settled AI generation can be refunded/)
  assert.match(sql, /v_refund_reason/)
})

test('all cloud reservation RPCs are service-role-only', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  for (const name of [
    'recruitos_ai_credit_reserve',
    'recruitos_ai_credit_settle',
    'recruitos_ai_credit_release',
    'recruitos_ai_credit_refund',
  ]) {
    assert.match(sql, new RegExp('revoke execute on function public\\.' + name + '[\\s\\S]*?from public, anon, authenticated', 'i'))
    assert.match(sql, new RegExp('grant execute on function public\\.' + name + '[\\s\\S]*?to service_role', 'i'))
  }
})

test('verification query is read-only and checks RPC grants and ledger constraints', async () => {
  const sql = await readFile(verificationUrl, 'utf8')
  assert.match(sql, /to_regprocedure/)
  assert.match(sql, /has_function_privilege/)
  assert.match(sql, /pg_constraint/)
  assert.match(sql, /ai_credit_ledger_reservation_shape_check/)
  assert.doesNotMatch(sql, /^\s*(insert|update|delete|alter|create|drop|truncate)\b/im)
})

test('reserve RPC scopes included balance to the requested month and blocks zero-credit entitlements', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /if p_enforcement_enabled and p_included_credits = 0 then[\s\S]*?'blocked', true[\s\S]*?'availableCredits', 0/)
  assert.match(sql, /where tenant_id = p_tenant_id\s+and bucket = 'included'\s+and month = p_month\s+and \(expires_at is null or expires_at > now\(\)\)/)
})

test('duplicate settlement validates the complete approved refund ledger entry', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  const settle = sql.split('create or replace function public.recruitos_ai_credit_settle')[1]
    .split('create or replace function public.recruitos_ai_credit_release')[0]
  assert.match(settle, /if v_has_refund then[\s\S]*v_refund\.entry_type <> 'refund'/)
  assert.match(settle, /v_refund\.credits_delta <> -v_reservation\.credits_delta/)
  assert.match(settle, /v_refund\.bucket <> v_reservation\.bucket/)
  assert.match(settle, /v_refund\.month <> v_reservation\.month/)
  assert.match(settle, /v_refund\.task <> v_reservation\.task/)
  assert.match(settle, /v_refund\.reference_id <> p_generation_id/)
  assert.match(settle, /v_refund\.actor_id is null/)
  assert.match(settle, /approval-ref:/)
})


test('legacy monthly meter backfill is skipped when usage is already present in the tenant ledger', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  assert.match(sql, /p_prior_usage_credits > 0 and not exists \([\s\S]*?tenant_id = p_tenant_id and month = p_month and entry_type = 'usage'/)
})

test('reservation retry and refund validation verify linked event types and human approval attribution', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  const reserve = sql.split('create or replace function public.recruitos_ai_credit_reserve')[1]
    .split('create or replace function public.recruitos_ai_credit_settle')[0]
  const settle = sql.split('create or replace function public.recruitos_ai_credit_settle')[1]
    .split('create or replace function public.recruitos_ai_credit_release')[0]
  const refund = sql.split('create or replace function public.recruitos_ai_credit_refund')[1]
    .split('revoke execute on function public.recruitos_ai_credit_reserve')[0]
  assert.match(reserve, /v_refund\.actor_id is null/)
  assert.match(reserve, /position\('\s*\[approval-ref: '/)
  assert.match(settle, /v_release\.entry_type <> 'reservation_release'/)
  assert.match(refund, /v_usage\.entry_type <> 'usage'/)
  assert.match(refund, /v_release\.entry_type <> 'reservation_release'/)
})


test('pre-success reservation release requires a human approval actor and reference', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  const reserve = sql.split('create or replace function public.recruitos_ai_credit_reserve')[1]
    .split('create or replace function public.recruitos_ai_credit_settle')[0]
  const settle = sql.split('create or replace function public.recruitos_ai_credit_settle')[1]
    .split('create or replace function public.recruitos_ai_credit_release')[0]
  const release = sql.split('create or replace function public.recruitos_ai_credit_release')[1]
    .split('create or replace function public.recruitos_ai_credit_refund')[0]
  assert.match(reserve, /p_actor_id is null/)
  assert.match(reserve, /v_reservation\.actor_id is distinct from p_actor_id/)
  assert.match(settle, /p_actor_id is null/)
  assert.match(settle, /v_reservation\.actor_id is distinct from p_actor_id/)
  assert.match(release, /p_approved_by is null/)
  assert.match(release, /p_approval_reference is null/)
  assert.match(release, /v_release_reason/)
  assert.match(release, /v_release\.actor_id = trim\(p_approved_by\)/)
})

test('read-only staging verification checks the updated release signature and approval attribution', async () => {
  const sql = await readFile(verificationUrl, 'utf8')
  assert.match(sql, /recruitos_ai_credit_release\(uuid,text,text,text,text\)/)
  assert.match(sql, /unapproved_pre_success_releases/)
  assert.doesNotMatch(sql, /^\s*(insert|update|delete|alter|create|drop|truncate)\b/im)
})

test('reserve and settle require the same actor who created the reservation', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  const reserve = sql.split('create or replace function public.recruitos_ai_credit_reserve')[1]
    .split('create or replace function public.recruitos_ai_credit_settle')[0]
  const settle = sql.split('create or replace function public.recruitos_ai_credit_settle')[1]
    .split('create or replace function public.recruitos_ai_credit_release')[0]
  assert.match(reserve, /p_actor_id is null/)
  assert.match(reserve, /v_reservation\.actor_id is distinct from p_actor_id/)
  assert.match(settle, /p_actor_id is null/)
  assert.match(settle, /v_reservation\.actor_id is distinct from p_actor_id/)
})


test('follow-up reservation migration spends included, admin, then purchased credits', async () => {
  const sql = await readFile(spendMigrationUrl, 'utf8')
  const reserve = sql.split('create or replace function public.recruitos_ai_credit_reserve')[1]
  assert.ok(reserve)
  const included = reserve.indexOf('elsif v_included_balance >= p_credits')
  const admin = reserve.indexOf('elsif v_admin_balance >= p_credits')
  const purchased = reserve.indexOf('elsif v_purchased_balance >= p_credits')
  assert.ok(included >= 0 && included < admin && admin < purchased)
  assert.match(reserve, /bucket = 'included'[\s\S]*month = p_month/)
  assert.match(reserve, /bucket = 'admin'[\s\S]*expires_at is null/)
  assert.match(reserve, /bucket = 'purchased'[\s\S]*expires_at is null/)
  assert.match(reserve, /p_included_credits is null then[\s\S]*v_bucket := 'unmetered'/)
  assert.match(reserve, /elsif p_enforcement_enabled then[\s\S]*'blocked', true/)
  assert.doesNotMatch(reserve, /p_enforcement_enabled and p_included_credits = 0/)
  assert.match(sql, /revoke execute on function public\.recruitos_ai_credit_reserve[\s\S]*from public, anon, authenticated/i)
  assert.match(sql, /grant execute on function public\.recruitos_ai_credit_reserve[\s\S]*to service_role/i)
})

test('follow-up spend policy leaves expiring non-included lots untouched and does not create purchases', async () => {
  const sql = await readFile(spendMigrationUrl, 'utf8')
  const reserve = sql.split('create or replace function public.recruitos_ai_credit_reserve')[1]
  assert.match(reserve, /and bucket = 'admin'[\s\S]*and expires_at is null/)
  assert.match(reserve, /and bucket = 'purchased'[\s\S]*and expires_at is null/)
  assert.match(sql, /does not create purchases/i)
  assert.doesNotMatch(sql, /insert into public\.ai_credit_ledger[\s\S]*'purchase'/i)
})
