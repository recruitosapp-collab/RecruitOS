-- Defense-in-depth for legacy Cashfree SECURITY DEFINER functions found in the
-- applied Supabase ledger. The current source chain may not create these legacy
-- functions, so a clean replay skips them; an existing database hardens them.
-- No rows, grants, function bodies, or payment state are changed.
do $migration$
begin
  if pg_catalog.to_regprocedure('public.recruitos_add_cashfree_pending_payment(uuid,jsonb)') is not null then
    execute 'alter function public.recruitos_add_cashfree_pending_payment(uuid,jsonb) set search_path = pg_catalog, public, pg_temp';
  end if;

  if pg_catalog.to_regprocedure('public.recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb)') is not null then
    execute 'alter function public.recruitos_finalize_cashfree_payment(uuid,text,text,timestamptz,jsonb,jsonb) set search_path = pg_catalog, public, pg_temp';
  end if;
end;
$migration$;
