-- DISPOSABLE-STAGING ONLY. Never run against production or a shared tenant database.
drop function if exists public.recruitos_get_interview_registry_record(uuid, text, boolean);
