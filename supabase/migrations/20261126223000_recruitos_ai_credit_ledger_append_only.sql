-- Preserve the append-only assumption used by exact-count, ordered backup pagination.
-- Runtime roles may read/append ledger entries, but cannot rewrite or remove history.

do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null then
    raise exception 'public.ai_credit_ledger must exist before append-only hardening';
  end if;
end;
$migration$;

create or replace function public.recruitos_ai_credit_ledger_reject_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $function$
begin
  raise exception 'AI credit ledger is append-only; record a compensating entry instead of changing history'
    using errcode = '55000';
end;
$function$;

drop trigger if exists recruitos_ai_credit_ledger_append_only on public.ai_credit_ledger;
create trigger recruitos_ai_credit_ledger_append_only
before update or delete on public.ai_credit_ledger
for each row
execute function public.recruitos_ai_credit_ledger_reject_mutation();

alter table public.ai_credit_ledger enable row level security;

-- Re-establish the complete runtime privilege contract explicitly. TRUNCATE,
-- UPDATE, DELETE, REFERENCES and TRIGGER remain unavailable to runtime roles.
revoke all privileges on table public.ai_credit_ledger
  from public, anon, authenticated, service_role;
grant select, insert on table public.ai_credit_ledger to service_role;

-- The trigger is attached by the migration owner; callers cannot invoke its
-- implementation directly as an RPC.
revoke all privileges on function public.recruitos_ai_credit_ledger_reject_mutation()
  from public, anon, authenticated, service_role;

comment on table public.ai_credit_ledger is
  'Append-only tenant-scoped AI credit ledger. Runtime service_role may SELECT and INSERT only; UPDATE/DELETE are rejected by a trigger and TRUNCATE is not granted.';

comment on function public.recruitos_ai_credit_ledger_reject_mutation() is
  'Rejects UPDATE and DELETE against immutable AI credit history; write compensating ledger entries instead.';
