-- RecruitOS data-migration chunk envelope v2.
-- Bind ciphertext to its tenant/job/kind/index/checksum context with AES-GCM AAD.
-- Source-only until both data-migration migrations are validated in disposable PostgreSQL.

do $migration_preflight$
begin
  if exists (
    select 1
    from public.data_migration_job_chunks
    where jsonb_typeof(payload) is distinct from 'object'
       or payload->>'encryptionVersion' is distinct from '2'
       or payload->>'algorithm' is distinct from 'AES-256-GCM'
       or coalesce(payload->>'encoding', '') not in ('base64', 'json')
       or coalesce(payload->>'iv', '') !~ '^[A-Za-z0-9+/]{16}$'
       or coalesce(payload->>'ciphertext', '') !~ '^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$'
       or length(coalesce(payload->>'ciphertext', '')) < 24
  ) then
    raise exception 'RecruitOS data migration contains legacy or invalid chunk envelopes; re-export/recreate jobs before enabling envelope v2'
      using errcode = '55000';
  end if;
end;
$migration_preflight$;

alter table public.data_migration_job_chunks
  add constraint data_migration_job_chunks_envelope_v2_check
  check (
    jsonb_typeof(payload) = 'object'
    and payload->>'encryptionVersion' = '2'
    and payload->>'algorithm' = 'AES-256-GCM'
    and coalesce(payload->>'encoding', '') in ('base64', 'json')
    and coalesce(payload->>'iv', '') ~ '^[A-Za-z0-9+/]{16}$'
    and coalesce(payload->>'ciphertext', '') ~ '^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$'
    and length(coalesce(payload->>'ciphertext', '')) >= 24
  );

comment on constraint data_migration_job_chunks_envelope_v2_check
  on public.data_migration_job_chunks is
  'Only canonical version-2 AES-256-GCM envelopes are accepted; Worker AAD binds tenant/job/kind/index/checksum/encoding.';
