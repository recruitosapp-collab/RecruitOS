import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const url=new URL('../supabase/migrations/20261129040000_recruitos_submission_webhook_outbox.sql',import.meta.url);
test('pipeline trigger emits registered submission lifecycle events transactionally',async()=>{
 const sql=await readFile(url,'utf8');assert.match(sql,/after insert on public\.pipeline_events/i);
 assert.match(sql,/new\.action='submitted'/i);assert.match(sql,/new\.action='stage_changed'/i);
 assert.match(sql,/submission\.created/i);assert.match(sql,/submission\.stage_changed/i);
 assert.match(sql,/pipeline-event:/i);assert.match(sql,/set search_path=pg_catalog,pg_temp/i);
});
test('submission outbox deduplicates both write orderings and excludes notes and actors from payloads',async()=>{
 const sql=await readFile(url,'utf8');assert.match(sql,/idempotency_key='pipeline-event:'/i);
 assert.match(sql,/created_at=transaction_timestamp\(\)/i);assert.match(sql,/attempt_count=0/i);
 assert.match(sql,/delete from public\.recruitos_webhook_events/i);assert.match(sql,/recruitos_emit_submission_workspace_changes/i);
 assert.doesNotMatch(sql,/jsonb_build_object\([^;]{0,700}'actor_id'|jsonb_build_object\([^;]{0,700}'notes'/i);
});
