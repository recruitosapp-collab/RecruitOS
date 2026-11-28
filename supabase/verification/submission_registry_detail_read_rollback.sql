-- DISPOSABLE STAGING ONLY. Never run against shared or production RecruitOS databases.
drop function if exists public.recruitos_get_submission_registry_record(uuid,text,boolean);
