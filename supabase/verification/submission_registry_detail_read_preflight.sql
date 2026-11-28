-- Read-only preflight for the source-only Submission detail migration.
select to_regclass('public.agencies') is not null as agencies_present,
 to_regclass('public.workspace_stores') is not null as workspace_store_present,
 to_regclass('public.submissions') is not null as submissions_present,
 to_regclass('public.pipeline_events') is not null as pipeline_events_present,
 to_regclass('public.candidates') is not null as candidates_present,
 to_regprocedure('public.recruitos_record_candidate_pipeline(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)') is not null as pipeline_writer_present,
 to_regprocedure('public.recruitos_list_submission_registry(uuid,text,text,text,text,text,text,integer,integer)') is not null as list_reader_present;
