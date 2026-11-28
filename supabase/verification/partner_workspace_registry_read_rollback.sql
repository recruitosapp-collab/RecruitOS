-- Rollback helper for disposable RecruitOS staging only; never run against production/shared Supabase.
begin;
drop function if exists public.recruitos_list_partner_workspace_registry(uuid,text,text,text,integer,integer);
drop index if exists public.workspace_stores_partner_search_gin_idx;
commit;
