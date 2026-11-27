-- RecruitOS production data-source inventory (read-only).
-- Run only as SELECTs. This script emits tenant fingerprints and SHA-256
-- checksums, never tenant UUIDs, user values, workspace payloads or file bytes.
-- A metadata manifest is not a restorable backup.

with store_meta as (
  select tenant_id,
         count(*)::int as store_count,
         jsonb_agg(
           jsonb_build_object(
             'store_key', store_key,
             'payload_bytes', pg_column_size(payload),
             'payload_sha256', encode(
               extensions.digest(convert_to(payload::text, 'UTF8'), 'sha256'),
               'hex'
             ),
             'updated_at', updated_at
           )
           order by store_key
         ) as stores
  from public.workspace_stores
  group by tenant_id
),
membership_meta as (
  select tenant_id,
         count(*)::int as membership_count,
         count(*) filter (where status = 'active')::int as active_membership_count
  from public.workspace_memberships
  group by tenant_id
),
session_meta as (
  select tenant_id, count(*)::int as durable_session_count
  from public.recruitos_sessions
  group by tenant_id
),
ledger_meta as (
  select tenant_id, count(*)::int as ledger_entry_count
  from public.ai_credit_ledger
  group by tenant_id
)
select
  encode(extensions.digest(convert_to(a.id::text, 'UTF8'), 'sha256'), 'hex')
    as tenant_sha256_fingerprint,
  coalesce(s.store_count, 0) as store_count,
  coalesce(m.membership_count, 0) as membership_count,
  coalesce(m.active_membership_count, 0) as active_membership_count,
  coalesce(x.durable_session_count, 0) as durable_session_count,
  coalesce(l.ledger_entry_count, 0) as ai_credit_ledger_entry_count,
  coalesce(s.stores, '[]'::jsonb) as store_manifest
from public.agencies a
left join store_meta s on s.tenant_id = a.id
left join membership_meta m on m.tenant_id = a.id
left join session_meta x on x.tenant_id = a.id
left join ledger_meta l on l.tenant_id = a.id
order by tenant_sha256_fingerprint;

-- Storage object metadata only. The checksum covers bucket/object names,
-- ETags and declared sizes, not object contents. Zero objects must not be
-- interpreted as proof that no Render/local/external files exist.
select
  b.id as bucket_id,
  b.public,
  count(o.id)::int as object_count,
  coalesce(
    sum(
      case when (o.metadata->>'size') ~ '^[0-9]+$'
        then (o.metadata->>'size')::bigint
        else 0
      end
    ),
    0
  )::bigint as metadata_bytes,
  count(*) filter (where nullif(o.metadata->>'eTag', '') is not null)::int as etag_count,
  encode(
    extensions.digest(
      convert_to(
        coalesce(
          string_agg(
            encode(
              extensions.digest(
                convert_to(
                  o.bucket_id || ':' || o.name || ':' ||
                  coalesce(o.metadata->>'eTag', '') || ':' ||
                  coalesce(o.metadata->>'size', ''),
                  'UTF8'
                ),
                'sha256'
              ),
              'hex'
            ),
            ''
            order by o.name
          ),
          ''
        ),
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  ) as object_metadata_manifest_sha256
from storage.buckets b
left join storage.objects o on o.bucket_id = b.id
group by b.id, b.public
order by b.id;
-- Workspace document pointers only; no document payload or file bytes are returned.
select
  encode(extensions.digest(convert_to(tenant_id::text, 'UTF8'), 'sha256'), 'hex')
    as tenant_sha256_fingerprint,
  store_key,
  jsonb_typeof(payload) as payload_type,
  case
    when jsonb_typeof(payload) = 'object'
      then coalesce(jsonb_typeof(payload->'documents') = 'array', false)
    else false
  end as has_documents_array,
  case
    when jsonb_typeof(payload->'documents') = 'array'
      then jsonb_array_length(payload->'documents')
    else 0
  end as embedded_document_count,
  case
    when jsonb_typeof(payload->'documents') = 'array'
      then (
        select count(*)::int
        from jsonb_array_elements(payload->'documents') as document_row
        where document_row ? 'fileData'
      )
    else 0
  end as embedded_filedata_count
from public.workspace_stores
where store_key in ('workspace', 'documents')
order by tenant_sha256_fingerprint, store_key;
