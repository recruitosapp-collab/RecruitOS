import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../supabase/migrations/20261127114000_recruitos_ai_credit_backup_reservation_quiescence.sql', import.meta.url), 'utf8')
const postflight = await readFile(new URL('../supabase/verification/ai_credit_reservation_backup_postflight.sql', import.meta.url), 'utf8')

function functionBody(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = migration.match(new RegExp(`create or replace function public\\.${escaped}\\([\\s\\S]*?as \\$function\\$([\\s\\S]*?)\\$function\\$;`, 'i'))
  assert.ok(match, `${name} must be defined`)
  return match[1]
}

test('backup export holds the shared tenant lock before checking active reservations and taking the snapshot', () => {
  const body = functionBody('recruitos_export_ai_credit_ledger_for_backup')
  const lock = body.indexOf('pg_advisory_xact_lock')
  const active = body.indexOf('from public.ai_credit_reservations')
  const base = body.indexOf('recruitos_export_ai_credit_ledger(')
  assert.ok(lock >= 0 && active > lock && base > active)
  assert.match(body, /status = 'reserved'/)
  assert.match(body, /expires_at > pg_catalog\.statement_timestamp\(\)/)
  assert.match(body, /using errcode = '55000'/)
})

test('restore preflight and final import hold the shared lock and reject active reservations', () => {
  const body = functionBody('recruitos_import_ai_credit_ledger_for_restore')
  const lock = body.indexOf('pg_advisory_xact_lock')
  const active = body.indexOf('from public.ai_credit_reservations')
  const base = body.indexOf('recruitos_import_ai_credit_ledger(')
  assert.ok(lock >= 0 && active > lock && base > active)
  assert.match(body, /status = 'reserved'/)
  assert.match(body, /expires_at > pg_catalog\.statement_timestamp\(\)/)
  assert.match(body, /using errcode = '55000'/)
})

test('backup wrappers are invoker-only, fixed-path and service-role-only', () => {
  assert.equal((migration.match(/security invoker/gi) || []).length, 2)
  assert.equal((migration.match(/set search_path = pg_catalog, pg_temp/gi) || []).length, 2)
  assert.equal((migration.match(/grant execute on function public\.recruitos_(?:export_ai_credit_ledger_for_backup\(uuid, integer\)|import_ai_credit_ledger_for_restore\(uuid, jsonb\))\s+to service_role/gi) || []).length, 2)
  assert.equal((migration.match(/revoke all on function public\.recruitos_(?:export_ai_credit_ledger_for_backup\(uuid, integer\)|import_ai_credit_ledger_for_restore\(uuid, jsonb\))\s+from public, anon, authenticated/gi) || []).length, 2)
  assert.doesNotMatch(migration, /security definer/i)
})

test('read-only postflight checks both wrappers, grants, active-reservation guard and search paths', () => {
  assert.doesNotMatch(postflight, /^\s*(insert|update|delete|alter|create|drop|grant|revoke|truncate)\b/gim)
  for (const key of [
    'backup_export_exists', 'backup_restore_exists', 'service_can_export', 'service_can_restore',
    'anon_can_export', 'authenticated_can_restore', 'pinned_search_paths', 'security_invoker_only',
    'backup_export_checks_active_reservations', 'backup_restore_checks_active_reservations',
    'backup_export_calls_snapshot_rpc', 'backup_restore_calls_import_rpc',
  ]) assert.match(postflight, new RegExp(key))
})
