-- DISPOSABLE STAGING ONLY. Confirm no Worker/API traffic is using this RPC first.
begin;
drop function if exists public.recruitos_get_agreement_registry_record(uuid,text);
commit;
-- No agreement rows, versions, events, webhook events or delivery history are deleted.
