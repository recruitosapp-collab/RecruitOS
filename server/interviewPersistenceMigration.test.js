import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
const sql=await readFile(new URL('../supabase/migrations/20261126150000_recruitos_interview_lifecycle_atomic.sql',import.meta.url),'utf8');
test('interview tables are tenant scoped and history is append only',()=>{assert.match(sql,/primary key\(tenant_id,interview_id\)/i);assert.match(sql,/primary key\(tenant_id,event_id\)/i);assert.match(sql,/foreign key\(tenant_id,interview_id\)/i);assert.match(sql,/enable row level security/i);assert.match(sql,/interview_events_append_only/i);});
test('candidate and interviewer UTC overlaps use half-open GiST exclusions',()=>{assert.match(sql,/create extension if not exists btree_gist/i);assert.match(sql,/interviews_candidate_schedule_no_overlap/i);assert.match(sql,/interviews_interviewer_schedule_no_overlap/i);assert.match(sql,/tstzrange\(start_at_utc,end_at_utc,'\[\)'\)/i);});
test('service role RPC composes pipeline and interview persistence',()=>{assert.match(sql,/recruitos_record_recruitment_workflow/i);assert.match(sql,/recruitos_record_candidate_pipeline/i);assert.match(sql,/security definer/i);assert.match(sql,/auth\.role\(\).*service_role/is);assert.match(sql,/insert into public\.interviews/i);assert.match(sql,/insert into public\.interview_events/i);});
