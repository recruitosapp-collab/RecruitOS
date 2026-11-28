-- Read-only preflight. Run against a disposable database before applying the interview detail migration.
select
  to_regclass('public.agencies') as agencies_table,
  to_regclass('public.workspace_stores') as workspace_stores_table,
  to_regclass('public.interviews') as interviews_table,
  to_regclass('public.interview_events') as interview_events_table,
  to_regprocedure('public.recruitos_get_interview_registry_record(uuid,text,boolean)') as detail_rpc_before_apply;
