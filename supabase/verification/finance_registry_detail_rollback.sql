-- DISPOSABLE STAGING ONLY. This removes the finance detail read RPC.
drop function if exists public.recruitos_get_finance_workspace_record(uuid,text,text);
