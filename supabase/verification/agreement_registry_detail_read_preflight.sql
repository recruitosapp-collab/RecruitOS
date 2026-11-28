-- Read-only prerequisite check. Run before the agreement detail migration in disposable staging.
select
  to_regclass('public.agencies') is not null as agencies_exists,
  to_regclass('public.workspace_stores') is not null as workspace_stores_exists,
  to_regclass('public.agreements') is not null as agreements_exists,
  to_regclass('public.agreement_versions') is not null as agreement_versions_exists,
  to_regclass('public.agreement_events') is not null as agreement_events_exists,
  to_regprocedure('public.recruitos_agreement_minor_units(text)') is not null as agreement_money_helper_exists;
