-- Atomic tenant membership upsert with seat-limit enforcement.
create or replace function public.recruitos_sync_tenant_membership(
  p_tenant_id uuid,
  p_app_user_id uuid,
  p_email text,
  p_role_code text,
  p_status text
)
returns table (tenant_id uuid, app_user_id uuid, email text, role_code text, status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.platform_tenants%rowtype;
  v_plan public.platform_plans%rowtype;
  v_existing public.platform_tenant_memberships%rowtype;
  v_active_count integer;
  v_pending_invites integer;
begin
  select * into v_tenant from public.platform_tenants where id=p_tenant_id for update;
  if not found then raise exception 'tenant not found' using errcode='P0002'; end if;
  if v_tenant.status <> 'active' then raise exception 'tenant is not active' using errcode='55000'; end if;
  if p_email is null or p_email <> lower(trim(p_email)) or p_email !~ '^\S+@\S+\.\S+$'
    or p_role_code not in ('owner','admin','recruiter','viewer')
    or p_status not in ('active','disabled') then
    raise exception 'invalid membership arguments' using errcode='22023';
  end if;

  select * into v_plan from public.platform_plans where code=v_tenant.plan_code and active=true;
  if not found then raise exception 'tenant plan is unavailable' using errcode='55000'; end if;
  select * into v_existing from public.platform_tenant_memberships
    where tenant_id=p_tenant_id and app_user_id=p_app_user_id for update;

  if p_status='active' and (v_existing.id is null or v_existing.status <> 'active') and v_plan.seat_limit is not null then
    select count(*) into v_active_count from public.platform_tenant_memberships where tenant_id=p_tenant_id and status='active';
    select count(*) into v_pending_invites from public.platform_tenant_invitations where tenant_id=p_tenant_id and status='pending' and expires_at>now();
    if v_active_count + v_pending_invites >= v_plan.seat_limit then raise exception 'tenant seat limit reached' using errcode='P0001'; end if;
  end if;

  insert into public.platform_tenant_memberships(tenant_id,app_user_id,email,role_code,status)
  values(p_tenant_id,p_app_user_id,p_email,p_role_code,p_status)
  on conflict (tenant_id,app_user_id) do update
    set email=excluded.email,role_code=excluded.role_code,status=excluded.status,updated_at=now();

  return query select m.tenant_id,m.app_user_id,m.email,m.role_code,m.status
    from public.platform_tenant_memberships m where m.tenant_id=p_tenant_id and m.app_user_id=p_app_user_id;
end;
$$;

revoke all on function public.recruitos_sync_tenant_membership(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_sync_tenant_membership(uuid,uuid,text,text,text) to service_role;
