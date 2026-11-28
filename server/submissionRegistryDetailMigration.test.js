import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const url=new URL('../supabase/migrations/20261129030000_recruitos_submission_registry_detail_read.sql',import.meta.url);
test('submission detail RPC is tenant-scoped, SECURITY DEFINER and service-role only',async()=>{
 const sql=await readFile(url,'utf8');
 assert.match(sql,/recruitos_get_submission_registry_record\s*\(\s*p_tenant_id uuid/i);
 assert.match(sql,/security definer/i);assert.match(sql,/set search_path=pg_catalog,pg_temp/i);
 assert.match(sql,/auth\.role\(\).*service_role/is);assert.match(sql,/where s\.tenant_id=p_tenant_id/i);
 assert.match(sql,/where e\.tenant_id=p_tenant_id/i);assert.match(sql,/p_include_candidate_pii/i);
 assert.match(sql,/candidateName/i);assert.match(sql,/revoke all on function public\.recruitos_get_submission_registry_record/i);
 assert.match(sql,/grant execute on function public\.recruitos_get_submission_registry_record[\s\S]*to service_role/i);
});
test('submission detail RPC reconciles all source submissions and pipeline events',async()=>{
 const sql=await readFile(url,'utf8');assert.match(sql,/v_workspace_count=v_registry_count/i);
 assert.match(sql,/v_event_count=v_registry_event_count/i);assert.match(sql,/projection_ready/i);assert.match(sql,/limit 50/i);
});
