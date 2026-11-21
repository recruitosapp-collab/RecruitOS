-- Tenant-scoped in-app notifications.
create table if not exists public.platform_tenant_notifications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.platform_tenants(id) on delete restrict,
  recipient_app_user_id uuid not null,
  category text not null check (category in ('team','interview','requirement','candidate','billing','system')),
  title text not null check (length(trim(title)) between 1 and 160),
  message text not null check (length(trim(message)) between 1 and 1000),
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists platform_tenant_notifications_inbox_idx
  on public.platform_tenant_notifications(tenant_id,recipient_app_user_id,created_at desc);
create index if not exists platform_tenant_notifications_unread_idx
  on public.platform_tenant_notifications(tenant_id,recipient_app_user_id,created_at desc)
  where read_at is null;

alter table public.platform_tenant_notifications enable row level security;
revoke all on public.platform_tenant_notifications from public, anon, authenticated;
grant select,insert,update,delete on public.platform_tenant_notifications to service_role;

create or replace function public.recruitos_create_tenant_notification(
  p_tenant_id uuid,
  p_recipient_app_user_id uuid,
  p_category text,
  p_title text,
  p_message text,
  p_data jsonb
)
returns public.platform_tenant_notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant public.platform_tenants%rowtype;
  v_notification public.platform_tenant_notifications%rowtype;
begin
  select * into v_tenant from public.platform_tenants where id=p_tenant_id;
  if not found or v_tenant.status <> 'active' then raise exception 'tenant not active' using errcode='55000'; end if;
  if p_recipient_app_user_id is null or p_category not in ('team','interview','requirement','candidate','billing','system')
    or p_title is null or length(trim(p_title)) not between 1 and 160
    or p_message is null or length(trim(p_message)) not between 1 and 1000
    or p_data is null or jsonb_typeof(p_data)<>'object' then
    raise exception 'invalid notification payload' using errcode='22023';
  end if;
  if not exists (select 1 from public.platform_tenant_memberships where tenant_id=p_tenant_id and app_user_id=p_recipient_app_user_id and status='active') then
    raise exception 'recipient is not an active tenant member' using errcode='42501';
  end if;
  insert into public.platform_tenant_notifications(tenant_id,recipient_app_user_id,category,title,message,data)
  values(p_tenant_id,p_recipient_app_user_id,p_category,trim(p_title),trim(p_message),p_data)
  returning * into v_notification;
  return v_notification;
end;
$$;

revoke all on function public.recruitos_create_tenant_notification(uuid,uuid,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.recruitos_create_tenant_notification(uuid,uuid,text,text,text,jsonb) to service_role;
