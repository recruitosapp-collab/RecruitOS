-- Re-check active owner membership for every owner-only integration route, including role discovery.
-- The existing assertion remains private to the management RPCs; this narrow wrapper
-- exposes only a boolean result to the Worker service role.
create or replace function public.recruitos_verify_integration_owner(
  p_tenant_id uuid,
  p_actor_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
begin
  if p_tenant_id is null or p_actor_id is null then
    return false;
  end if;

  perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_id);
  return true;
exception
  when insufficient_privilege then
    return false;
end;
$function$;

revoke all on function public.recruitos_verify_integration_owner(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitos_verify_integration_owner(uuid, uuid)
  to service_role;

comment on function public.recruitos_verify_integration_owner(uuid, uuid)
  is 'Worker-only active workspace owner membership check for RecruitOS integration management routes; returns no identity data.';
