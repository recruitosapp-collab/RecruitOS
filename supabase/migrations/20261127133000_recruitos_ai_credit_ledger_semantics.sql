-- Enforce append-only AI credit event direction/bucket semantics and bounded amounts for every new write.
-- Existing history is deliberately not rewritten or validated in this migration.
do $migration$
begin
  if pg_catalog.to_regclass('public.ai_credit_ledger') is null then
    raise exception 'public.ai_credit_ledger must exist before semantic constraints are installed';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.ai_credit_ledger'::regclass
      and conname = 'ai_credit_ledger_event_semantics_check'
  ) then
    alter table public.ai_credit_ledger
      add constraint ai_credit_ledger_event_semantics_check
      check (
        entry_type is not null
        and bucket is not null
        and credits_delta is not null
        and credits_delta <> 0
        and credits_delta between -1000000 and 1000000
        and (
          (entry_type = 'included_grant' and bucket = 'included' and credits_delta > 0)
          or (entry_type = 'purchase' and bucket = 'purchased' and credits_delta > 0)
          or (entry_type = 'usage' and credits_delta < 0)
          or (entry_type = 'expiration' and bucket in ('included', 'purchased', 'admin') and credits_delta < 0)
          or (entry_type = 'admin_adjustment' and bucket = 'admin')
          -- Refunds may restore credits or reverse an unused purchase; direction
          -- is retained explicitly rather than inferred from the event label.
          or entry_type = 'refund'
        )
      ) not valid;
  end if;
end;
$migration$;

comment on constraint ai_credit_ledger_event_semantics_check on public.ai_credit_ledger is
  'New ledger writes must use bounded non-zero safe integer credits (-1,000,000..1,000,000), positive grants/purchases, negative usage/expiry, admin adjustments in the admin bucket, and explicit signed refunds. Existing rows require separate read-only reconciliation before VALIDATE CONSTRAINT.';
