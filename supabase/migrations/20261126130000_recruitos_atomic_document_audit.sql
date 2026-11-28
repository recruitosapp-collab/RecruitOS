-- Atomically persist candidate CV retention review changes and their audit events.
-- This is the reviewed prerequisite for the candidate consent-withdrawal workflow.
create or replace function public.recruitos_update_documents_with_audit(
  p_tenant_id uuid,
  p_expected_documents jsonb,
  p_documents jsonb,
  p_audit_events jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_current_documents jsonb;
  v_current_audit jsonb;
begin
  if p_tenant_id is null
     or jsonb_typeof(p_expected_documents) is distinct from 'array'
     or jsonb_typeof(p_documents) is distinct from 'array'
     or jsonb_typeof(p_audit_events) is distinct from 'array' then
    raise exception 'RecruitOS document transaction payloads must be arrays' using errcode = '22023';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for update;
  if not found then
    raise exception 'RecruitOS workspace not found' using errcode = 'P0002';
  end if;

  select payload into v_current_documents
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'documents'
  for update;

  if coalesce(v_current_documents, '[]'::jsonb) is distinct from p_expected_documents then
    return jsonb_build_object('saved', false, 'reason', 'conflict');
  end if;

  select payload into v_current_audit
  from public.workspace_stores
  where tenant_id = p_tenant_id and store_key = 'audit-events'
  for update;

  if v_current_audit is not null and jsonb_typeof(v_current_audit) is distinct from 'array' then
    raise exception 'RecruitOS audit store is invalid' using errcode = '22023';
  end if;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'documents', p_documents, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  insert into public.workspace_stores (tenant_id, store_key, payload, updated_at)
  values (p_tenant_id, 'audit-events', coalesce(v_current_audit, '[]'::jsonb) || p_audit_events, now())
  on conflict (tenant_id, store_key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;

  return jsonb_build_object('saved', true);
end;
$$;

revoke all on function public.recruitos_update_documents_with_audit(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_update_documents_with_audit(uuid, jsonb, jsonb, jsonb) to service_role;
