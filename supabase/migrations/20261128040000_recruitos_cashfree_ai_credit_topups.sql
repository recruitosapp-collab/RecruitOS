-- RecruitOS Cashfree AI credit top-ups.
-- Draft only: apply and concurrency-test only in disposable non-production PostgreSQL staging.
-- Package prices/credit quantities are intentionally not seeded; commercial approval is still required.

do $migration$
begin
  if pg_catalog.to_regclass('public.cashfree_order_intents') is null
    or pg_catalog.to_regclass('public.cashfree_webhook_events') is null
    or pg_catalog.to_regclass('public.ai_credit_ledger') is null
    or pg_catalog.to_regclass('public.ai_credit_reservation_allocations') is null
    or pg_catalog.to_regprocedure('public.recruitos_assert_subscription_owner(uuid,text)') is null
    or pg_catalog.to_regprocedure('public.recruitos_ai_credit_grant_available(uuid,uuid)') is null then
    raise exception 'Apply subscription, Cashfree and AI credit FIFO migrations before top-up migration';
  end if;
end;
$migration$;

create table if not exists public.ai_credit_topup_package_versions (
  id uuid primary key default gen_random_uuid(),
  package_code text not null check (package_code ~ '^[a-z0-9][a-z0-9_-]{1,47}$'),
  version integer not null check (version > 0),
  credits integer not null check (credits between 1 and 1000000),
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  currency text not null default 'INR' check (currency = 'INR'),
  validity_days integer not null check (validity_days between 1 and 3650),
  status text not null default 'draft' check (status in ('draft','published','retired')),
  effective_at timestamptz not null,
  published_at timestamptz,
  created_at timestamptz not null default statement_timestamp(),
  unique (package_code, version)
);

create table if not exists public.cashfree_ai_credit_topup_order_intents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  actor_id text not null,
  order_id text not null unique check (order_id ~ '^rco_[0-9a-f-]{36}$'),
  package_version_id uuid not null references public.ai_credit_topup_package_versions(id) on delete restrict,
  package_code text not null,
  package_version integer not null,
  credits integer not null check (credits between 1 and 1000000),
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  currency text not null default 'INR' check (currency = 'INR'),
  validity_days integer not null check (validity_days between 1 and 3650),
  idempotency_key text not null check (length(btrim(idempotency_key)) between 8 and 128),
  provider_order_id text unique,
  payment_id text,
  status text not null default 'intent' check (status in ('intent','provider_created','paid','failed','expired')),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, idempotency_key),
  unique (tenant_id, order_id)
);

create table if not exists public.ai_credit_purchases (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  actor_id text not null,
  order_id text not null,
  package_version_id uuid not null references public.ai_credit_topup_package_versions(id) on delete restrict,
  package_code text not null,
  package_version integer not null,
  credits integer not null check (credits between 1 and 1000000),
  amount_paise bigint not null check (amount_paise between 1 and 1000000000),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded','expired')),
  payment_id text,
  ledger_entry_id uuid,
  expires_at timestamptz,
  invoice_reference text,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, id),
  unique (tenant_id, order_id),
  unique (ledger_entry_id),
  foreign key (tenant_id, order_id)
    references public.cashfree_ai_credit_topup_order_intents(tenant_id, order_id) on delete restrict,
  foreign key (tenant_id, ledger_entry_id)
    references public.ai_credit_ledger(tenant_id, id) on delete restrict
);

create table if not exists public.ai_credit_purchase_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.agencies(id) on delete restrict,
  purchase_id uuid not null,
  event_key text not null check (length(btrim(event_key)) between 8 and 160),
  event_type text not null check (event_type in ('intent_created','payment_failed','payment_user_dropped','paid')),
  payment_id text,
  payload_sha256 text check (payload_sha256 is null or payload_sha256 ~ '^[0-9a-f]{64}$'),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default statement_timestamp(),
  unique (tenant_id, event_key),
  foreign key (tenant_id, purchase_id) references public.ai_credit_purchases(tenant_id, id) on delete restrict
);

create index if not exists ai_credit_topup_package_published_idx
  on public.ai_credit_topup_package_versions (effective_at, package_code, version)
  where status = 'published';
create index if not exists cashfree_ai_credit_topup_tenant_status_idx
  on public.cashfree_ai_credit_topup_order_intents (tenant_id, status, created_at desc);
create index if not exists ai_credit_purchases_tenant_status_idx
  on public.ai_credit_purchases (tenant_id, status, created_at desc);

alter table public.ai_credit_topup_package_versions enable row level security;
alter table public.ai_credit_topup_package_versions force row level security;
alter table public.cashfree_ai_credit_topup_order_intents enable row level security;
alter table public.cashfree_ai_credit_topup_order_intents force row level security;
alter table public.ai_credit_purchases enable row level security;
alter table public.ai_credit_purchases force row level security;
alter table public.ai_credit_purchase_events enable row level security;
alter table public.ai_credit_purchase_events force row level security;
revoke all on public.ai_credit_topup_package_versions from public, anon, authenticated, service_role;
revoke all on public.cashfree_ai_credit_topup_order_intents from public, anon, authenticated, service_role;
revoke all on public.ai_credit_purchases from public, anon, authenticated, service_role;
revoke all on public.ai_credit_purchase_events from public, anon, authenticated, service_role;

create or replace function public.recruitos_guard_ai_credit_topup_package_version()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'published'
      and row(new.package_code, new.version, new.credits, new.amount_paise, new.currency, new.validity_days, new.effective_at, new.published_at)
        is distinct from
          row(old.package_code, old.version, old.credits, old.amount_paise, old.currency, old.validity_days, old.effective_at, old.published_at) then
      raise exception 'Published AI credit package versions are immutable' using errcode = '55000';
    end if;
    if old.status = 'published' and new.status not in ('published','retired') then
      raise exception 'Published AI credit package version cannot be reopened' using errcode = '55000';
    end if;
  end if;
  if new.status = 'published' then
    if new.effective_at is null or new.credits < 1 or new.amount_paise < 1 or new.validity_days < 1 then
      raise exception 'Published AI credit package version is incomplete' using errcode = '23514';
    end if;
    new.published_at := coalesce(new.published_at, statement_timestamp());
  end if;
  return new;
end;
$$;
revoke all on function public.recruitos_guard_ai_credit_topup_package_version() from public, anon, authenticated, service_role;
drop trigger if exists ai_credit_topup_package_version_guard on public.ai_credit_topup_package_versions;
create trigger ai_credit_topup_package_version_guard
before insert or update on public.ai_credit_topup_package_versions
for each row execute function public.recruitos_guard_ai_credit_topup_package_version();

create or replace function public.recruitos_reject_ai_credit_purchase_event_mutation()
returns trigger language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'AI credit purchase events are append-only' using errcode = '55000';
end;
$$;
revoke all on function public.recruitos_reject_ai_credit_purchase_event_mutation() from public, anon, authenticated, service_role;
drop trigger if exists ai_credit_purchase_events_append_only on public.ai_credit_purchase_events;
create trigger ai_credit_purchase_events_append_only
before update or delete on public.ai_credit_purchase_events
for each row execute function public.recruitos_reject_ai_credit_purchase_event_mutation();

create or replace function public.recruitos_guard_ai_credit_purchase_ledger_link()
returns trigger language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare v_entry public.ai_credit_ledger%rowtype;
begin
  if new.ledger_entry_id is null then
    if new.status = 'paid' then raise exception 'Paid AI credit purchase requires a ledger grant' using errcode = '23514'; end if;
    return new;
  end if;
  select * into v_entry from public.ai_credit_ledger l
    where l.id = new.ledger_entry_id and l.tenant_id = new.tenant_id;
  if not found or v_entry.entry_type <> 'purchase' or v_entry.bucket <> 'purchased'
    or v_entry.credits_delta <> new.credits or v_entry.expires_at is distinct from new.expires_at then
    raise exception 'AI credit purchase ledger grant does not match purchase snapshot' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.recruitos_guard_ai_credit_purchase_ledger_link() from public, anon, authenticated, service_role;
drop trigger if exists ai_credit_purchase_ledger_link_guard on public.ai_credit_purchases;
create trigger ai_credit_purchase_ledger_link_guard
before insert or update of tenant_id, status, credits, ledger_entry_id, expires_at on public.ai_credit_purchases
for each row execute function public.recruitos_guard_ai_credit_purchase_ledger_link();

create or replace function public.recruitos_cashfree_create_ai_credit_topup_intent(
  p_tenant_id uuid, p_actor_id text, p_package_version_id uuid, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_package public.ai_credit_topup_package_versions%rowtype;
  v_subscription public.subscriptions%rowtype;
  v_existing public.cashfree_ai_credit_topup_order_intents%rowtype;
  v_purchase public.ai_credit_purchases%rowtype;
  v_order_id text;
begin
  if p_tenant_id is null or p_package_version_id is null
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' then
    raise exception 'Invalid AI credit top-up intent' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);

  select * into v_existing from public.cashfree_ai_credit_topup_order_intents o
    where o.tenant_id = p_tenant_id and o.idempotency_key = p_idempotency_key for update;
  if found then
    if v_existing.actor_id <> p_actor_id or v_existing.package_version_id <> p_package_version_id then
      raise exception 'AI credit top-up idempotency conflict' using errcode = '23505';
    end if;
    if v_existing.status in ('paid','failed','expired') then
      raise exception 'AI credit top-up order is terminal; use a new idempotency key' using errcode = '23514';
    end if;
    select * into v_purchase from public.ai_credit_purchases p
      where p.tenant_id = p_tenant_id and p.order_id = v_existing.order_id;
    if not found then raise exception 'AI credit purchase intent is inconsistent' using errcode = '23514'; end if;
    return jsonb_build_object(
      'ok', true, 'duplicate', true, 'orderId', v_existing.order_id,
      'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency,
      'credits', v_existing.credits, 'validityDays', v_existing.validity_days, 'status', v_existing.status
    );
  end if;

  select * into v_subscription from public.subscriptions s
    where s.tenant_id = p_tenant_id for share;
  if not found or not (
    v_subscription.status = 'free'
    or (v_subscription.status = 'trialing'
      and v_subscription.trial_started_at <= statement_timestamp()
      and v_subscription.trial_ends_at > statement_timestamp())
    or (v_subscription.status = 'active'
      and v_subscription.current_period_start <= statement_timestamp()
      and v_subscription.current_period_end > statement_timestamp())
    or (v_subscription.status in ('past_due','grace_period')
      and v_subscription.grace_ends_at > statement_timestamp())
  ) then
    raise exception 'An active subscription entitlement is required for AI credit top-up' using errcode = '23514';
  end if;

  select * into v_package from public.ai_credit_topup_package_versions p
    where p.id = p_package_version_id and p.status = 'published'
      and p.effective_at <= statement_timestamp();
  if not found then raise exception 'Published AI credit top-up package is unavailable' using errcode = 'P0002'; end if;

  v_order_id := 'rco_' || gen_random_uuid()::text;
  insert into public.cashfree_ai_credit_topup_order_intents (
    tenant_id, actor_id, order_id, package_version_id, package_code, package_version,
    credits, amount_paise, currency, validity_days, idempotency_key
  ) values (
    p_tenant_id, p_actor_id, v_order_id, v_package.id, v_package.package_code, v_package.version,
    v_package.credits, v_package.amount_paise, v_package.currency, v_package.validity_days, p_idempotency_key
  ) returning * into v_existing;

  insert into public.ai_credit_purchases (
    tenant_id, actor_id, order_id, package_version_id, package_code, package_version,
    credits, amount_paise, currency, status
  ) values (
    p_tenant_id, p_actor_id, v_order_id, v_package.id, v_package.package_code, v_package.version,
    v_package.credits, v_package.amount_paise, v_package.currency, 'pending'
  ) returning * into v_purchase;

  insert into public.ai_credit_purchase_events (tenant_id, purchase_id, event_key, event_type, metadata)
  values (p_tenant_id, v_purchase.id, 'intent:' || v_order_id, 'intent_created',
    jsonb_build_object('packageCode', v_package.package_code, 'packageVersion', v_package.version,
      'credits', v_package.credits, 'amountPaise', v_package.amount_paise, 'validityDays', v_package.validity_days));

  return jsonb_build_object(
    'ok', true, 'duplicate', false, 'orderId', v_existing.order_id,
    'amountPaise', v_existing.amount_paise, 'currency', v_existing.currency,
    'credits', v_existing.credits, 'validityDays', v_existing.validity_days, 'status', v_existing.status
  );
end;
$$;

create or replace function public.recruitos_cashfree_attach_ai_credit_topup_provider_order(
  p_tenant_id uuid, p_actor_id text, p_order_id text, p_provider_order_id text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_order public.cashfree_ai_credit_topup_order_intents%rowtype;
begin
  if p_tenant_id is null or p_order_id is null or p_order_id <> btrim(p_order_id)
    or p_provider_order_id is null or length(btrim(p_provider_order_id)) not between 1 and 128
    or p_provider_order_id <> btrim(p_provider_order_id) then
    raise exception 'Invalid AI credit top-up provider order reference' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  perform public.recruitos_assert_subscription_owner(p_tenant_id, p_actor_id);
  select * into v_order from public.cashfree_ai_credit_topup_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id and o.actor_id = p_actor_id for update;
  if not found then raise exception 'AI credit top-up order intent not found' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is not null and v_order.provider_order_id <> p_provider_order_id then
    raise exception 'AI credit top-up provider order ID conflict' using errcode = '23505';
  end if;
  if v_order.status in ('paid','failed','expired') then
    raise exception 'AI credit top-up order is terminal' using errcode = '23514';
  end if;
  update public.cashfree_ai_credit_topup_order_intents
    set provider_order_id = p_provider_order_id, status = 'provider_created', updated_at = statement_timestamp()
    where id = v_order.id returning * into v_order;
  return jsonb_build_object('ok', true, 'orderId', v_order.order_id,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_resolve_webhook_order(p_order_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_topup public.cashfree_ai_credit_topup_order_intents%rowtype;
  v_order public.cashfree_order_intents%rowtype;
begin
  if p_order_id is null or length(btrim(p_order_id)) not between 1 and 128 then
    raise exception 'Invalid Cashfree webhook order ID' using errcode = '22023';
  end if;
  select * into v_topup from public.cashfree_ai_credit_topup_order_intents o where o.order_id = p_order_id;
  if found then
    return jsonb_build_object('found', true, 'orderKind', 'ai_credit_topup', 'tenantId', v_topup.tenant_id,
      'orderId', v_topup.order_id, 'amountPaise', v_topup.amount_paise, 'currency', v_topup.currency,
      'providerOrderId', v_topup.provider_order_id, 'status', v_topup.status);
  end if;
  select * into v_order from public.cashfree_order_intents o where o.order_id = p_order_id;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'orderKind', 'subscription', 'tenantId', v_order.tenant_id,
    'orderId', v_order.order_id, 'amountPaise', v_order.amount_paise, 'currency', v_order.currency,
    'providerOrderId', v_order.provider_order_id, 'status', v_order.status);
end;
$$;

create or replace function public.recruitos_cashfree_apply_ai_credit_topup_payment_event(
  p_tenant_id uuid, p_order_id text, p_provider_event_key text, p_event_type text,
  p_payment_id text, p_amount_paise bigint, p_currency text, p_payload_sha256 text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_order public.cashfree_ai_credit_topup_order_intents%rowtype;
  v_purchase public.ai_credit_purchases%rowtype;
  v_existing public.cashfree_webhook_events%rowtype;
  v_entry public.ai_credit_ledger%rowtype;
  v_expiry timestamptz;
  v_outcome text := 'applied';
  v_purchase_event text;
  v_reason text;
begin
  if p_tenant_id is null or p_order_id is null or p_order_id <> btrim(p_order_id)
    or p_provider_event_key is null or length(btrim(p_provider_event_key)) not between 8 and 160
    or p_provider_event_key <> btrim(p_provider_event_key)
    or p_event_type is null or p_event_type not in ('PAYMENT_SUCCESS','PAYMENT_FAILED','PAYMENT_USER_DROPPED')
    or p_payment_id is null or length(btrim(p_payment_id)) not between 1 and 128
    or p_amount_paise is null or p_amount_paise <= 0 or p_currency is distinct from 'INR'
    or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid Cashfree AI credit top-up payment event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai-credit-ledger:' || p_tenant_id::text));
  select * into v_order from public.cashfree_ai_credit_topup_order_intents o
    where o.tenant_id = p_tenant_id and o.order_id = p_order_id for update;
  if not found then raise exception 'AI credit top-up order not found for tenant' using errcode = 'P0002'; end if;
  if v_order.provider_order_id is null then raise exception 'AI credit top-up provider order is not attached' using errcode = '23514'; end if;

  select * into v_existing from public.cashfree_webhook_events e
    where e.tenant_id = p_tenant_id and e.provider_event_key = p_provider_event_key;
  if found then
    if v_existing.order_id <> p_order_id or v_existing.event_type <> p_event_type
      or v_existing.payment_id <> p_payment_id or v_existing.amount_paise <> p_amount_paise
      or v_existing.payload_sha256 <> p_payload_sha256 then
      raise exception 'Cashfree AI credit top-up webhook idempotency conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('ok', true, 'duplicate', true, 'outcome', v_existing.outcome, 'orderStatus', v_order.status);
  end if;
  if p_amount_paise <> v_order.amount_paise or p_currency <> v_order.currency then
    raise exception 'Cashfree AI credit top-up amount/currency mismatch' using errcode = '23514';
  end if;

  select * into v_purchase from public.ai_credit_purchases p
    where p.tenant_id = p_tenant_id and p.order_id = p_order_id for update;
  if not found or v_purchase.credits <> v_order.credits
    or v_purchase.package_version_id <> v_order.package_version_id then
    raise exception 'AI credit purchase snapshot is inconsistent' using errcode = '23514';
  end if;

  if v_order.status = 'paid' then
    if v_order.payment_id is distinct from p_payment_id then
      raise exception 'Paid AI credit top-up has a different payment reference' using errcode = '23505';
    end if;
    if v_purchase.status <> 'paid' or v_purchase.ledger_entry_id is null then
      raise exception 'Paid AI credit top-up is missing its durable grant' using errcode = '23514';
    end if;
    v_outcome := 'ignored';
  elsif p_event_type = 'PAYMENT_SUCCESS' then
    if v_order.status = 'expired' or v_purchase.status in ('refunded','expired') then
      raise exception 'Expired or refunded AI credit top-up cannot be granted' using errcode = '23514';
    end if;
    v_expiry := statement_timestamp() + make_interval(days => v_order.validity_days);
    v_reason := 'Cashfree AI credit top-up ' || v_order.package_code || ' v' || v_order.package_version::text;
    select * into v_entry from public.ai_credit_ledger l
      where l.tenant_id = p_tenant_id and l.idempotency_key = 'cashfree-ai-topup:' || p_order_id
      for update;
    if found then
      if v_entry.entry_type <> 'purchase' or v_entry.bucket <> 'purchased'
        or v_entry.credits_delta <> v_order.credits or v_entry.expires_at is distinct from v_expiry
        or v_entry.reference_id is distinct from p_order_id or v_entry.actor_id is distinct from v_order.actor_id then
        raise exception 'Existing AI credit top-up ledger grant conflicts with order snapshot' using errcode = '23514';
      end if;
    else
      insert into public.ai_credit_ledger (
        tenant_id, entry_type, bucket, credits_delta, month, idempotency_key,
        reference_id, reason, actor_id, expires_at
      ) values (
        p_tenant_id, 'purchase', 'purchased', v_order.credits,
        to_char(statement_timestamp() at time zone 'UTC','YYYY-MM'),
        'cashfree-ai-topup:' || p_order_id, p_order_id, v_reason, v_order.actor_id, v_expiry
      ) returning * into v_entry;
    end if;

    update public.ai_credit_purchases set status = 'paid', payment_id = p_payment_id,
      ledger_entry_id = v_entry.id, expires_at = v_expiry, updated_at = statement_timestamp()
      where tenant_id = p_tenant_id and order_id = p_order_id returning * into v_purchase;
    update public.cashfree_ai_credit_topup_order_intents set status = 'paid', payment_id = p_payment_id,
      updated_at = statement_timestamp() where tenant_id = p_tenant_id and order_id = p_order_id
      returning * into v_order;
    v_purchase_event := 'cashfree:' || md5(p_provider_event_key);
    insert into public.ai_credit_purchase_events (
      tenant_id, purchase_id, event_key, event_type, payment_id, payload_sha256, metadata
    ) values (
      p_tenant_id, v_purchase.id, v_purchase_event, 'paid', p_payment_id, p_payload_sha256,
      jsonb_build_object('orderId', p_order_id, 'credits', v_order.credits,
        'amountPaise', p_amount_paise, 'expiresAt', v_expiry)
    );
    v_outcome := 'ai_credits_granted';
  else
    if v_order.status not in ('paid','expired') then
      update public.cashfree_ai_credit_topup_order_intents set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where tenant_id = p_tenant_id and order_id = p_order_id
        returning * into v_order;
      update public.ai_credit_purchases set status = 'failed', payment_id = p_payment_id,
        updated_at = statement_timestamp() where tenant_id = p_tenant_id and order_id = p_order_id
        returning * into v_purchase;
      v_purchase_event := 'cashfree:' || md5(p_provider_event_key);
      insert into public.ai_credit_purchase_events (
        tenant_id, purchase_id, event_key, event_type, payment_id, payload_sha256, metadata
      ) values (
        p_tenant_id, v_purchase.id, v_purchase_event,
        case when p_event_type = 'PAYMENT_FAILED' then 'payment_failed' else 'payment_user_dropped' end,
        p_payment_id, p_payload_sha256,
        jsonb_build_object('orderId', p_order_id, 'eventType', p_event_type)
      );
    else
      v_outcome := 'ignored';
    end if;
  end if;

  insert into public.cashfree_webhook_events (
    tenant_id, order_id, provider_event_key, event_type, payment_id,
    amount_paise, currency, payload_sha256, outcome
  ) values (
    p_tenant_id, p_order_id, p_provider_event_key, p_event_type, p_payment_id,
    p_amount_paise, p_currency, p_payload_sha256,
    case when v_outcome = 'ignored' then 'ignored' else 'applied' end
  );
  return jsonb_build_object('ok', true, 'duplicate', false, 'outcome', v_outcome,
    'orderStatus', v_order.status, 'credits', v_order.credits);
end;
$$;

revoke all on function public.recruitos_cashfree_create_ai_credit_topup_intent(uuid,text,uuid,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_attach_ai_credit_topup_provider_order(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_resolve_webhook_order(text) from public, anon, authenticated;
revoke all on function public.recruitos_cashfree_apply_ai_credit_topup_payment_event(uuid,text,text,text,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.recruitos_cashfree_create_ai_credit_topup_intent(uuid,text,uuid,text) to service_role;
grant execute on function public.recruitos_cashfree_attach_ai_credit_topup_provider_order(uuid,text,text,text) to service_role;
grant execute on function public.recruitos_cashfree_resolve_webhook_order(text) to service_role;
grant execute on function public.recruitos_cashfree_apply_ai_credit_topup_payment_event(uuid,text,text,text,text,bigint,text,text) to service_role;

comment on table public.ai_credit_topup_package_versions is
  'Immutable, reviewed AI credit top-up package versions. No package prices or credits are seeded by the migration.';
comment on table public.cashfree_ai_credit_topup_order_intents is
  'Tenant-scoped Cashfree sandbox AI credit top-up order intents with immutable package/price/credit/expiry snapshots.';
comment on table public.ai_credit_purchases is
  'Tenant-scoped Cashfree AI credit purchases. Purchased credits are immutable; remaining credits are derived from the append-only grant ledger and reservation allocations. Invoice reference is populated only by the approved invoice integration.';
comment on table public.ai_credit_purchase_events is
  'Append-only metadata-only audit of AI credit top-up intent, payment failure and verified grant events.';
