-- Read-only prerequisite inventory for the finance detail RPC.
select to_regclass('public.agencies') as agencies_table,
       to_regclass('public.workspace_stores') as workspace_stores_table,
       to_regprocedure('public.recruitos_get_finance_workspace_record(uuid,text,text)') as finance_detail_rpc;
