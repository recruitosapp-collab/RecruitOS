-- Read-only preflight for the candidate document registry migration.
-- Run after the candidate registry migration in a disposable non-production database.
with document_rows as (
  select ws.tenant_id, item.document
  from public.workspace_stores ws
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end
  ) as item(document)
  where ws.store_key = 'documents'
    and item.document->>'type' = 'Candidate CV'
),
candidate_rows as (
  select ws.tenant_id, item.candidate
  from public.workspace_stores ws
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(ws.payload->'candidates') = 'array' then ws.payload->'candidates' else '[]'::jsonb end
  ) as item(candidate)
  where ws.store_key = 'workspace'
),
resolved as (
  select
    d.tenant_id,
    d.document->>'id' as document_id,
    d.document->>'title' as title,
    coalesce(
      case when d.document->>'relatedRecordType' = 'Candidates' then d.document->>'relatedRecordId' end,
      d.document->>'candidateId',
      case when jsonb_typeof(d.document->'candidateIds') = 'array'
        and jsonb_array_length(d.document->'candidateIds') = 1
        then d.document->'candidateIds'->>0 end
    ) as candidate_record_id,
    d.document->>'privateFileKey' as private_file_key,
    d.document->>'contentSha256' as content_sha256,
    d.document->>'mimeType' as mime_type,
    case when coalesce(d.document->>'fileSize', '') ~ '^[0-9]{1,8}$' then (d.document->>'fileSize')::bigint else null end as file_size,
    d.document,
    (
      select count(*)
      from candidate_rows c
      where c.tenant_id = d.tenant_id
        and lower(trim(c.candidate->>'name')) in (
          lower(trim(coalesce(d.document->>'candidate', ''))),
          lower(trim(coalesce(d.document->>'relatedTo', '')))
        )
    ) as legacy_name_matches
  from document_rows d
),
issues as (
  select tenant_id, document_id, 'missing_document_id'::text as issue
  from resolved where nullif(trim(document_id), '') is null
  union all
  select tenant_id, document_id, 'missing_or_ambiguous_candidate_link'
  from resolved where nullif(trim(candidate_record_id), '') is null
    and legacy_name_matches <> 1
  union all
  select r.tenant_id, r.document_id, 'candidate_not_in_workspace'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from candidate_rows c
      where c.tenant_id = r.tenant_id and c.candidate->>'id' = r.candidate_record_id
    )
  union all
  select r.tenant_id, r.document_id, 'candidate_registry_row_missing'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from public.candidates c
      where c.tenant_id = r.tenant_id and c.candidate_record_id = r.candidate_record_id
    )
  union all
  select tenant_id, document_id, 'private_storage_key_missing_or_invalid'
  from resolved
  where private_file_key is null
    or private_file_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}
  union all
  select tenant_id, document_id, 'private_file_metadata_incomplete'
  from resolved
  where private_file_key is not null and (file_size is null or mime_type is null)
  union all
  select tenant_id, document_id, 'missing_or_invalid_sha256'
  from resolved
  where content_sha256 is null or content_sha256 !~* '^[0-9a-f]{64}
  union all
  select tenant_id, document_id, 'duplicate_document_id'
  from resolved
  where document_id in (
    select document_id from resolved group by tenant_id, document_id having count(*) > 1
  )
  union all
  select tenant_id, document_id, 'duplicate_private_storage_key'
  from resolved
  where private_file_key is not null
    and private_file_key in (
      select private_file_key from resolved where private_file_key is not null
      group by tenant_id, private_file_key having count(*) > 1
    )
)
select tenant_id, document_id, issue
from issues
order by tenant_id, document_id, issue;

-- Summary: every candidate CV should have one explicit candidate ID before backfill.
select ws.tenant_id, count(*) as candidate_cv_count
from public.workspace_stores ws
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end
) as item(document)
where ws.store_key = 'documents' and item.document->>'type' = 'Candidate CV'
group by ws.tenant_id
order by ws.tenant_id;
 then (d.document->>'fileSize')::bigint else null end as file_size,
    d.document,
    (
      select count(*)
      from candidate_rows c
      where c.tenant_id = d.tenant_id
        and lower(trim(c.candidate->>'name')) in (
          lower(trim(coalesce(d.document->>'candidate', ''))),
          lower(trim(coalesce(d.document->>'relatedTo', '')))
        )
    ) as legacy_name_matches
  from document_rows d
),
issues as (
  select tenant_id, document_id, 'missing_document_id'::text as issue
  from resolved where nullif(trim(document_id), '') is null
  union all
  select tenant_id, document_id, 'missing_or_ambiguous_candidate_link'
  from resolved where nullif(trim(candidate_record_id), '') is null
    and legacy_name_matches <> 1
  union all
  select r.tenant_id, r.document_id, 'candidate_not_in_workspace'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from candidate_rows c
      where c.tenant_id = r.tenant_id and c.candidate->>'id' = r.candidate_record_id
    )
  union all
  select r.tenant_id, r.document_id, 'candidate_registry_row_missing'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from public.candidates c
      where c.tenant_id = r.tenant_id and c.candidate_record_id = r.candidate_record_id
    )
  union all
  select tenant_id, document_id, 'private_storage_key_missing_or_invalid'
  from resolved
  where private_file_key is not null
    and private_file_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  union all
  select tenant_id, document_id, 'private_file_metadata_incomplete'
  from resolved
  where private_file_key is not null and (file_size is null or mime_type is null)
  union all
  select tenant_id, document_id, 'missing_or_invalid_sha256'
  from resolved
  where content_sha256 is not null and content_sha256 !~* '^[0-9a-f]{64}$'
  union all
  select tenant_id, document_id, 'duplicate_document_id'
  from resolved
  where document_id in (
    select document_id from resolved group by tenant_id, document_id having count(*) > 1
  )
  union all
  select tenant_id, document_id, 'duplicate_private_storage_key'
  from resolved
  where private_file_key is not null
    and private_file_key in (
      select private_file_key from resolved where private_file_key is not null
      group by tenant_id, private_file_key having count(*) > 1
    )
)
select tenant_id, document_id, issue
from issues
order by tenant_id, document_id, issue;

-- Summary: every candidate CV should have one explicit candidate ID before backfill.
select tenant_id, count(*) as candidate_cv_count
from document_rows
group by tenant_id
order by tenant_id;

  union all
  select tenant_id, document_id, 'private_file_metadata_incomplete'
  from resolved
  where private_file_key is not null and (file_size is null or mime_type is null)
  union all
  select tenant_id, document_id, 'missing_or_invalid_sha256'
  from resolved
  where content_sha256 is not null and content_sha256 !~* '^[0-9a-f]{64}$'
  union all
  select tenant_id, document_id, 'duplicate_document_id'
  from resolved
  where document_id in (
    select document_id from resolved group by tenant_id, document_id having count(*) > 1
  )
  union all
  select tenant_id, document_id, 'duplicate_private_storage_key'
  from resolved
  where private_file_key is not null
    and private_file_key in (
      select private_file_key from resolved where private_file_key is not null
      group by tenant_id, private_file_key having count(*) > 1
    )
)
select tenant_id, document_id, issue
from issues
order by tenant_id, document_id, issue;

-- Summary: every candidate CV should have one explicit candidate ID before backfill.
select ws.tenant_id, count(*) as candidate_cv_count
from public.workspace_stores ws
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end
) as item(document)
where ws.store_key = 'documents' and item.document->>'type' = 'Candidate CV'
group by ws.tenant_id
order by ws.tenant_id;
 then (d.document->>'fileSize')::bigint else null end as file_size,
    d.document,
    (
      select count(*)
      from candidate_rows c
      where c.tenant_id = d.tenant_id
        and lower(trim(c.candidate->>'name')) in (
          lower(trim(coalesce(d.document->>'candidate', ''))),
          lower(trim(coalesce(d.document->>'relatedTo', '')))
        )
    ) as legacy_name_matches
  from document_rows d
),
issues as (
  select tenant_id, document_id, 'missing_document_id'::text as issue
  from resolved where nullif(trim(document_id), '') is null
  union all
  select tenant_id, document_id, 'missing_or_ambiguous_candidate_link'
  from resolved where nullif(trim(candidate_record_id), '') is null
    and legacy_name_matches <> 1
  union all
  select r.tenant_id, r.document_id, 'candidate_not_in_workspace'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from candidate_rows c
      where c.tenant_id = r.tenant_id and c.candidate->>'id' = r.candidate_record_id
    )
  union all
  select r.tenant_id, r.document_id, 'candidate_registry_row_missing'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from public.candidates c
      where c.tenant_id = r.tenant_id and c.candidate_record_id = r.candidate_record_id
    )
  union all
  select tenant_id, document_id, 'private_storage_key_missing_or_invalid'
  from resolved
  where private_file_key is not null
    and private_file_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  union all
  select tenant_id, document_id, 'private_file_metadata_incomplete'
  from resolved
  where private_file_key is not null and (file_size is null or mime_type is null)
  union all
  select tenant_id, document_id, 'missing_or_invalid_sha256'
  from resolved
  where content_sha256 is not null and content_sha256 !~* '^[0-9a-f]{64}$'
  union all
  select tenant_id, document_id, 'duplicate_document_id'
  from resolved
  where document_id in (
    select document_id from resolved group by tenant_id, document_id having count(*) > 1
  )
  union all
  select tenant_id, document_id, 'duplicate_private_storage_key'
  from resolved
  where private_file_key is not null
    and private_file_key in (
      select private_file_key from resolved where private_file_key is not null
      group by tenant_id, private_file_key having count(*) > 1
    )
)
select tenant_id, document_id, issue
from issues
order by tenant_id, document_id, issue;

-- Summary: every candidate CV should have one explicit candidate ID before backfill.
select tenant_id, count(*) as candidate_cv_count
from document_rows
group by tenant_id
order by tenant_id;

  union all
  select tenant_id, document_id, 'duplicate_document_id'
  from resolved
  where document_id in (
    select document_id from resolved group by tenant_id, document_id having count(*) > 1
  )
  union all
  select tenant_id, document_id, 'duplicate_private_storage_key'
  from resolved
  where private_file_key is not null
    and private_file_key in (
      select private_file_key from resolved where private_file_key is not null
      group by tenant_id, private_file_key having count(*) > 1
    )
)
select tenant_id, document_id, issue
from issues
order by tenant_id, document_id, issue;

-- Summary: every candidate CV should have one explicit candidate ID before backfill.
select ws.tenant_id, count(*) as candidate_cv_count
from public.workspace_stores ws
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end
) as item(document)
where ws.store_key = 'documents' and item.document->>'type' = 'Candidate CV'
group by ws.tenant_id
order by ws.tenant_id;
 then (d.document->>'fileSize')::bigint else null end as file_size,
    d.document,
    (
      select count(*)
      from candidate_rows c
      where c.tenant_id = d.tenant_id
        and lower(trim(c.candidate->>'name')) in (
          lower(trim(coalesce(d.document->>'candidate', ''))),
          lower(trim(coalesce(d.document->>'relatedTo', '')))
        )
    ) as legacy_name_matches
  from document_rows d
),
issues as (
  select tenant_id, document_id, 'missing_document_id'::text as issue
  from resolved where nullif(trim(document_id), '') is null
  union all
  select tenant_id, document_id, 'missing_or_ambiguous_candidate_link'
  from resolved where nullif(trim(candidate_record_id), '') is null
    and legacy_name_matches <> 1
  union all
  select r.tenant_id, r.document_id, 'candidate_not_in_workspace'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from candidate_rows c
      where c.tenant_id = r.tenant_id and c.candidate->>'id' = r.candidate_record_id
    )
  union all
  select r.tenant_id, r.document_id, 'candidate_registry_row_missing'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from public.candidates c
      where c.tenant_id = r.tenant_id and c.candidate_record_id = r.candidate_record_id
    )
  union all
  select tenant_id, document_id, 'private_storage_key_missing_or_invalid'
  from resolved
  where private_file_key is not null
    and private_file_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  union all
  select tenant_id, document_id, 'private_file_metadata_incomplete'
  from resolved
  where private_file_key is not null and (file_size is null or mime_type is null)
  union all
  select tenant_id, document_id, 'missing_or_invalid_sha256'
  from resolved
  where content_sha256 is not null and content_sha256 !~* '^[0-9a-f]{64}$'
  union all
  select tenant_id, document_id, 'duplicate_document_id'
  from resolved
  where document_id in (
    select document_id from resolved group by tenant_id, document_id having count(*) > 1
  )
  union all
  select tenant_id, document_id, 'duplicate_private_storage_key'
  from resolved
  where private_file_key is not null
    and private_file_key in (
      select private_file_key from resolved where private_file_key is not null
      group by tenant_id, private_file_key having count(*) > 1
    )
)
select tenant_id, document_id, issue
from issues
order by tenant_id, document_id, issue;

-- Summary: every candidate CV should have one explicit candidate ID before backfill.
select tenant_id, count(*) as candidate_cv_count
from document_rows
group by tenant_id
order by tenant_id;

  union all
  select tenant_id, document_id, 'private_file_metadata_incomplete'
  from resolved
  where private_file_key is not null and (file_size is null or mime_type is null)
  union all
  select tenant_id, document_id, 'missing_or_invalid_sha256'
  from resolved
  where content_sha256 is not null and content_sha256 !~* '^[0-9a-f]{64}$'
  union all
  select tenant_id, document_id, 'duplicate_document_id'
  from resolved
  where document_id in (
    select document_id from resolved group by tenant_id, document_id having count(*) > 1
  )
  union all
  select tenant_id, document_id, 'duplicate_private_storage_key'
  from resolved
  where private_file_key is not null
    and private_file_key in (
      select private_file_key from resolved where private_file_key is not null
      group by tenant_id, private_file_key having count(*) > 1
    )
)
select tenant_id, document_id, issue
from issues
order by tenant_id, document_id, issue;

-- Summary: every candidate CV should have one explicit candidate ID before backfill.
select ws.tenant_id, count(*) as candidate_cv_count
from public.workspace_stores ws
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(ws.payload) = 'array' then ws.payload else '[]'::jsonb end
) as item(document)
where ws.store_key = 'documents' and item.document->>'type' = 'Candidate CV'
group by ws.tenant_id
order by ws.tenant_id;
 then (d.document->>'fileSize')::bigint else null end as file_size,
    d.document,
    (
      select count(*)
      from candidate_rows c
      where c.tenant_id = d.tenant_id
        and lower(trim(c.candidate->>'name')) in (
          lower(trim(coalesce(d.document->>'candidate', ''))),
          lower(trim(coalesce(d.document->>'relatedTo', '')))
        )
    ) as legacy_name_matches
  from document_rows d
),
issues as (
  select tenant_id, document_id, 'missing_document_id'::text as issue
  from resolved where nullif(trim(document_id), '') is null
  union all
  select tenant_id, document_id, 'missing_or_ambiguous_candidate_link'
  from resolved where nullif(trim(candidate_record_id), '') is null
    and legacy_name_matches <> 1
  union all
  select r.tenant_id, r.document_id, 'candidate_not_in_workspace'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from candidate_rows c
      where c.tenant_id = r.tenant_id and c.candidate->>'id' = r.candidate_record_id
    )
  union all
  select r.tenant_id, r.document_id, 'candidate_registry_row_missing'
  from resolved r
  where r.candidate_record_id is not null
    and not exists (
      select 1 from public.candidates c
      where c.tenant_id = r.tenant_id and c.candidate_record_id = r.candidate_record_id
    )
  union all
  select tenant_id, document_id, 'private_storage_key_missing_or_invalid'
  from resolved
  where private_file_key is not null
    and private_file_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  union all
  select tenant_id, document_id, 'private_file_metadata_incomplete'
  from resolved
  where private_file_key is not null and (file_size is null or mime_type is null)
  union all
  select tenant_id, document_id, 'missing_or_invalid_sha256'
  from resolved
  where content_sha256 is not null and content_sha256 !~* '^[0-9a-f]{64}$'
  union all
  select tenant_id, document_id, 'duplicate_document_id'
  from resolved
  where document_id in (
    select document_id from resolved group by tenant_id, document_id having count(*) > 1
  )
  union all
  select tenant_id, document_id, 'duplicate_private_storage_key'
  from resolved
  where private_file_key is not null
    and private_file_key in (
      select private_file_key from resolved where private_file_key is not null
      group by tenant_id, private_file_key having count(*) > 1
    )
)
select tenant_id, document_id, issue
from issues
order by tenant_id, document_id, issue;

-- Summary: every candidate CV should have one explicit candidate ID before backfill.
select tenant_id, count(*) as candidate_cv_count
from document_rows
group by tenant_id
order by tenant_id;
