-- READ ONLY. Run only against the disposable PostgreSQL branch after migrations
-- 20261128160000, 20261128161000, 20261128162000 and 20261129182000 have been reviewed and applied.
-- Returns metadata/counts only; never selects API hashes, encrypted secrets or event payloads.

with expected_tables(table_name) as (
  values
    ('recruitos_public_api_keys'),
    ('recruitos_public_api_rate_limits'),
    ('recruitos_integration_audit_events'),
    ('recruitos_webhook_subscriptions'),
    ('recruitos_webhook_events'),
    ('recruitos_webhook_deliveries'),
    ('recruitos_webhook_delivery_attempts')
)
select
  e.table_name,
  c.oid is not null as exists,
  coalesce(c.relrowsecurity, false) as rls_enabled,
  coalesce((
    select count(*) from pg_policies p
    where p.schemaname = 'public' and p.tablename = e.table_name
  ), 0) as browser_policy_count,
  case when c.oid is null then null else has_table_privilege('service_role', c.oid, 'SELECT') end as service_role_direct_select
from expected_tables e
left join pg_class c on c.relname = e.table_name and c.relnamespace = 'public'::regnamespace
order by e.table_name;

with expected_functions(function_name) as (
  values
    ('recruitos_assert_integration_owner'),
    ('recruitos_create_public_api_key'),
    ('recruitos_list_public_api_keys'),
    ('recruitos_rotate_public_api_key'),
    ('recruitos_revoke_public_api_key'),
    ('recruitos_authenticate_public_api_credential'),
    ('recruitos_issue_oauth_access_token'),
    ('recruitos_revoke_oauth_tokens_for_client'),
    ('recruitos_consume_public_api_rate_limit'),
    ('recruitos_create_webhook_subscription'),
    ('recruitos_list_webhook_subscriptions'),
    ('recruitos_rotate_webhook_secret'),
    ('recruitos_revoke_webhook_subscription'),
    ('recruitos_enqueue_webhook_event'),
    ('recruitos_claim_due_webhook_deliveries'),
    ('recruitos_complete_webhook_delivery'),
    ('recruitos_list_webhook_deliveries'),
    ('recruitos_flatten_workspace_submissions'),
    ('recruitos_emit_webhook_array_changes'),
    ('recruitos_workspace_webhook_outbox_trigger'),
    ('recruitos_revoke_integrations_on_membership_change')
)
select
  e.function_name,
  p.oid is not null as exists,
  coalesce(p.prosecdef, false) as security_definer,
  coalesce(p.proconfig @> array['search_path=pg_catalog, pg_temp'], false) as pinned_search_path,
  case when p.oid is null then null else has_function_privilege('service_role', p.oid, 'EXECUTE') end as service_role_execute,
  case when p.oid is null then null else has_function_privilege('authenticated', p.oid, 'EXECUTE') end as authenticated_execute,
  case when p.oid is null then null else has_function_privilege('anon', p.oid, 'EXECUTE') end as anon_execute
from expected_functions e
left join pg_proc p on p.proname = e.function_name and p.pronamespace = 'public'::regnamespace
order by e.function_name;

select
  (select count(*) > 0 from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relname = 'workspace_stores' and t.tgname = 'recruitos_workspace_webhook_outbox' and not t.tgisinternal) as workspace_outbox_trigger_present,
  (select count(*) > 0 from pg_proc p where p.proname = 'recruitos_revoke_integrations_on_membership_change' and p.pronamespace = 'public'::regnamespace) as membership_revocation_trigger_function_present,
  (select count(*) from pg_trigger t
   join pg_class c on c.oid = t.tgrelid
   where c.relname = 'workspace_stores' and t.tgname = 'recruitos_workspace_webhook_outbox' and not t.tgisinternal) as workspace_outbox_trigger_count,
  (select count(*) from pg_trigger t
   join pg_class c on c.oid = t.tgrelid
   where c.relname = 'workspace_memberships' and t.tgname = 'recruitos_revoke_integrations_on_membership_change' and not t.tgisinternal) as membership_revocation_trigger_count;

select
  (select count(*) from public.recruitos_public_api_keys where credential_type = 'api_key') as api_client_key_count,
  (select count(*) from public.recruitos_public_api_keys where credential_type = 'oauth_access_token') as oauth_access_token_count,
  (select count(*) from public.recruitos_webhook_subscriptions) as webhook_subscription_count,
  (select count(*) from public.recruitos_webhook_events) as webhook_event_count,
  (select count(*) from public.recruitos_webhook_deliveries) as webhook_delivery_count,
  (select count(*) from public.recruitos_webhook_delivery_attempts) as webhook_attempt_count,
  (select count(*) from public.recruitos_integration_audit_events) as integration_audit_count;

select version
from supabase_migrations.schema_migrations
where version in ('20261128160000', '20261128161000', '20261128162000', '20261129182000')
order by version;

-- Environment isolation contract: the subscription environment column and claim RPC argument must exist.
select
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recruitos_webhook_subscriptions'
      and column_name = 'environment' and data_type = 'text' and is_nullable = 'NO'
  ) as webhook_environment_column_present;

select
  p.proname,
  pg_get_function_arguments(p.oid) as arguments
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('recruitos_create_webhook_subscription', 'recruitos_claim_due_webhook_deliveries')
order by p.proname, arguments;


-- OAuth token/client binding: tokens must reference an active API client row.
select
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recruitos_public_api_keys'
      and column_name = 'client_key_id' and data_type = 'uuid'
  ) as oauth_client_key_column_present,
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.recruitos_public_api_keys'::regclass
      and conname = 'recruitos_public_api_keys_client_binding_check'
  ) as oauth_client_key_check_present,
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.recruitos_public_api_keys'::regclass
      and tgname = 'recruitos_revoke_oauth_tokens_on_client_revoke'
      and not tgisinternal
  ) as oauth_parent_revocation_trigger_present;
