-- Bounded single-agreement detail read. Reconcile the complete tenant ID set,
-- exact source snapshot, immutable version history and append-only approval events
-- before returning a minimized commercial projection.
do $preflight$
begin
  if to_regclass('public.agencies') is null
    or to_regclass('public.workspace_stores') is null
    or to_regclass('public.agreements') is null
    or to_regclass('public.agreement_versions') is null
    or to_regclass('public.agreement_events') is null
    or to_regprocedure('public.recruitos_agreement_minor_units(text)') is null then
    raise exception 'RecruitOS agreement detail prerequisites are missing';
  end if;
end;
$preflight$;

create or replace function public.recruitos_get_agreement_registry_record(
  p_tenant_id uuid,
  p_agreement_id text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_legacy jsonb;
  v_source jsonb;
  v_versions jsonb;
  v_history jsonb;
  v_legacy_count integer;
  v_legacy_unique integer;
  v_relational_count integer;
  v_version_count integer;
  v_event_count integer;
  v_current_version integer;
  v_agreement public.agreements%rowtype;
  v_versions_out jsonb;
  v_history_out jsonb;
  v_record jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'Service role is required for agreement detail reads.';
  end if;
  if p_tenant_id is null
    or p_agreement_id is null
    or char_length(p_agreement_id) not between 1 and 120
    or p_agreement_id <> btrim(p_agreement_id)
    or p_agreement_id ~ '[[:cntrl:]]'
    or position('/' in p_agreement_id) > 0
    or position(chr(92) in p_agreement_id) > 0 then
    raise exception using errcode = '22023', message = 'Agreement detail query is invalid.';
  end if;

  perform 1 from public.agencies where id = p_tenant_id for share;
  if not found then
    raise exception using errcode = '23503', message = 'Agreement detail tenant does not exist.';
  end if;

  select ws.payload #> '{workspaceData,Agreements}'
    into v_legacy
    from public.workspace_stores ws
   where ws.tenant_id = p_tenant_id and ws.store_key = 'workspace'
   for share;

  if not found or jsonb_typeof(v_legacy) is distinct from 'array' then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;
  if jsonb_array_length(v_legacy) > 10000 then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select count(*)::integer,
         count(distinct nullif(btrim(item.value->>'id'), ''))::integer
    into v_legacy_count, v_legacy_unique
    from jsonb_array_elements(v_legacy) as item(value);

  if v_legacy_count <> v_legacy_unique
    or exists (
      select 1 from jsonb_array_elements(v_legacy) as item(value)
      where jsonb_typeof(item.value) is distinct from 'object'
        or nullif(btrim(item.value->>'id'), '') is null
    )
    or exists (
      select lower(btrim(item.value->>'recordCode'))
      from jsonb_array_elements(v_legacy) as item(value)
      where nullif(btrim(item.value->>'recordCode'), '') is not null
      group by lower(btrim(item.value->>'recordCode'))
      having count(*) > 1
    ) then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select count(*)::integer into v_relational_count
  from public.agreements a
  where a.tenant_id = p_tenant_id;

  if v_relational_count <> v_legacy_count
    or exists (
      select 1 from public.agreements a
      where a.tenant_id = p_tenant_id
        and not exists (
          select 1 from jsonb_array_elements(v_legacy) as item(value)
          where nullif(btrim(item.value->>'id'), '') = a.agreement_id
        )
    )
    or exists (
      select 1 from jsonb_array_elements(v_legacy) as item(value)
      where not exists (
        select 1 from public.agreements a
        where a.tenant_id = p_tenant_id
          and a.agreement_id = nullif(btrim(item.value->>'id'), '')
      )
    ) then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select item.value into v_source
  from jsonb_array_elements(v_legacy) as item(value)
  where nullif(btrim(item.value->>'id'), '') = p_agreement_id
  limit 1;

  if not found then
    return jsonb_build_object('projection_ready', true, 'record', null);
  end if;

  select * into v_agreement
  from public.agreements a
  where a.tenant_id = p_tenant_id and a.agreement_id = p_agreement_id
  for share;

  if not found
    or v_agreement.source_snapshot is distinct from v_source
    or v_agreement.agreement_code is distinct from nullif(btrim(v_source->>'recordCode'), '')
    or v_agreement.client_id is distinct from nullif(btrim(v_source->>'clientId'), '')
    or v_agreement.agreement_name is distinct from nullif(btrim(v_source->>'agreement'), '')
    or v_agreement.agreement_type is distinct from nullif(btrim(v_source->>'type'), '')
    or v_agreement.status is distinct from coalesce(nullif(btrim(v_source->>'status'), ''), 'Draft')
    or v_agreement.currency is distinct from upper(coalesce(nullif(btrim(v_source->>'currency'), ''), 'INR'))
    or v_agreement.fee_model is distinct from nullif(btrim(v_source->>'feeModel'), '')
    or v_agreement.fee_rate_basis_points is distinct from round(coalesce(nullif(v_source->>'feeRate', '')::numeric, 0) * 100)::integer
    or v_agreement.fixed_fee_minor is distinct from public.recruitos_agreement_minor_units(v_source->>'fixedFee')
    or v_agreement.retainer_amount_minor is distinct from public.recruitos_agreement_minor_units(v_source->>'retainerAmount')
    or v_agreement.shortlist_amount_minor is distinct from public.recruitos_agreement_minor_units(v_source->>'shortlistAmount')
    or v_agreement.completion_amount_minor is distinct from public.recruitos_agreement_minor_units(v_source->>'completionAmount')
    or v_agreement.staffing_rate_minor is distinct from public.recruitos_agreement_minor_units(v_source->>'staffingRate')
    or v_agreement.staffing_unit is distinct from coalesce(v_source->>'staffingUnit', '')
    or v_agreement.payment_terms is distinct from coalesce(v_source->>'paymentTerms', '')
    or v_agreement.replacement_days is distinct from coalesce(nullif(v_source->>'replacementDays', '')::integer, 0)
    or v_agreement.notice_period is distinct from coalesce(v_source->>'noticePeriod', '')
    or v_agreement.effective_date is distinct from nullif(v_source->>'startDate', '')::date
    or v_agreement.expiry_date is distinct from nullif(v_source->>'endDate', '')::date
    or v_agreement.annual_value_minor is distinct from public.recruitos_agreement_minor_units(v_source->>'value')
    or v_agreement.client_name_snapshot is distinct from coalesce(v_source->>'client', '')
    or v_agreement.client_address_snapshot is distinct from coalesce(v_source->>'clientAddress', '')
    or v_agreement.client_gstin_snapshot is distinct from coalesce(v_source->>'clientGstin', '')
    or v_agreement.approved_at is distinct from nullif(v_source->>'approvedAt', '')::timestamptz
    or v_agreement.approved_by is distinct from coalesce(nullif(trim(v_source->>'approvedById'), ''), nullif(trim(v_source->>'approvedBy'), ''))
    or (nullif(v_source->>'createdAt', '') is not null and v_agreement.created_at is distinct from nullif(v_source->>'createdAt', '')::timestamptz)
    or (nullif(v_source->>'createdBy', '') is not null and v_agreement.created_by is distinct from nullif(v_source->>'createdBy', ''))
    or (nullif(v_source->>'updatedAt', '') is not null and v_agreement.updated_at is distinct from nullif(v_source->>'updatedAt', '')::timestamptz)
    or (nullif(v_source->>'updatedBy', '') is not null and v_agreement.updated_by is distinct from nullif(v_source->>'updatedBy', '')) then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  v_versions := coalesce(v_source->'versions', '[]'::jsonb);
  v_history := coalesce(v_source->'approvalHistory', '[]'::jsonb);
  if jsonb_typeof(v_versions) = 'null' then v_versions := '[]'::jsonb; end if;
  if jsonb_typeof(v_history) = 'null' then v_history := '[]'::jsonb; end if;
  if jsonb_typeof(v_versions) is distinct from 'array'
    or jsonb_typeof(v_history) is distinct from 'array' then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;
  if jsonb_array_length(v_versions) > 1000 or jsonb_array_length(v_history) > 1000 then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select coalesce(max((item.value->>'version')::integer), 0)
    into v_current_version
  from jsonb_array_elements(v_versions) as item(value);
  if v_current_version = 0 then v_current_version := 1; end if;
  if v_agreement.current_version <> v_current_version then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select count(*)::integer into v_version_count
  from public.agreement_versions av
  where av.tenant_id = p_tenant_id and av.agreement_id = p_agreement_id;

  if jsonb_array_length(v_versions) = 0 then
    if v_version_count <> 1 or not exists (
      select 1 from public.agreement_versions av
      where av.tenant_id = p_tenant_id and av.agreement_id = p_agreement_id
        and av.version_no = 1 and av.source_snapshot = '{"legacy":true}'::jsonb
    ) then
      return jsonb_build_object('projection_ready', false, 'record', null);
    end if;
  else
    if v_version_count <> jsonb_array_length(v_versions)
      or exists (
        select 1 from jsonb_array_elements(v_versions) as item(value)
        where nullif(item.value->>'version', '') is null
          or not exists (
            select 1 from public.agreement_versions av
            where av.tenant_id = p_tenant_id
              and av.agreement_id = p_agreement_id
              and av.version_no = (item.value->>'version')::integer
              and av.terms_snapshot is not distinct from item.value->'terms'
              and av.source_snapshot is not distinct from item.value
          )
      ) then
      return jsonb_build_object('projection_ready', false, 'record', null);
    end if;
  end if;

  select count(*)::integer into v_event_count
  from public.agreement_events ae
  where ae.tenant_id = p_tenant_id and ae.agreement_id = p_agreement_id;

  if v_event_count <> jsonb_array_length(v_history)
    or exists (
      select 1 from jsonb_array_elements(v_history) as item(value)
      where nullif(item.value->>'status', '') is null
        or not exists (
          select 1 from public.agreement_events ae
          where ae.tenant_id = p_tenant_id
            and ae.agreement_id = p_agreement_id
            and ae.event_type = left(item.value->>'status', 80)
            and ae.event_snapshot is not distinct from item.value
        )
    ) then
    return jsonb_build_object('projection_ready', false, 'record', null);
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'version_no', version_rows.version_no,
      'status', version_rows.status,
      'created_at', version_rows.created_at,
      'terms', jsonb_build_object(
        'agreement', version_rows.terms_snapshot->'agreement',
        'type', version_rows.terms_snapshot->'type',
        'fee_model', version_rows.terms_snapshot->'feeModel',
        'fee_rate', version_rows.terms_snapshot->'feeRate',
        'fixed_fee', version_rows.terms_snapshot->'fixedFee',
        'retainer_amount', version_rows.terms_snapshot->'retainerAmount',
        'shortlist_amount', version_rows.terms_snapshot->'shortlistAmount',
        'completion_amount', version_rows.terms_snapshot->'completionAmount',
        'staffing_rate', version_rows.terms_snapshot->'staffingRate',
        'staffing_unit', version_rows.terms_snapshot->'staffingUnit',
        'payment_terms', version_rows.terms_snapshot->'paymentTerms',
        'replacement_days', version_rows.terms_snapshot->'replacementDays',
        'notice_period', version_rows.terms_snapshot->'noticePeriod',
        'start_date', nullif(version_rows.terms_snapshot->>'startDate', ''),
        'end_date', nullif(version_rows.terms_snapshot->>'endDate', ''),
        'annual_value', version_rows.terms_snapshot->'value',
        'currency', version_rows.terms_snapshot->'currency',
        'status', to_jsonb(coalesce(nullif(version_rows.terms_snapshot->>'status', ''), version_rows.status))
      )
    ) order by version_rows.version_no asc
  ), '[]'::jsonb)
  into v_versions_out
  from (
    select av.version_no, av.status, av.created_at, av.terms_snapshot
    from public.agreement_versions av
    where av.tenant_id = p_tenant_id and av.agreement_id = p_agreement_id
    order by av.version_no desc
    limit 50
  ) version_rows;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'event_id', history_rows.event_id::text,
      'status', history_rows.event_type,
      'occurred_at', history_rows.occurred_at
    ) order by history_rows.occurred_at asc, history_rows.event_id asc
  ), '[]'::jsonb)
  into v_history_out
  from (
    select ae.event_id, ae.event_type, ae.occurred_at
    from public.agreement_events ae
    where ae.tenant_id = p_tenant_id and ae.agreement_id = p_agreement_id
    order by ae.occurred_at desc, ae.event_id desc
    limit 50
  ) history_rows;

  v_record := jsonb_build_object(
    'id', v_agreement.agreement_id,
    'agreement_code', coalesce(v_agreement.agreement_code, ''),
    'client_id', v_agreement.client_id,
    'client_name', v_agreement.client_name_snapshot,
    'agreement_name', v_agreement.agreement_name,
    'agreement_type', v_agreement.agreement_type,
    'status', v_agreement.status,
    'currency', trim(v_agreement.currency),
    'fee_model', v_agreement.fee_model,
    'fee_rate_basis_points', v_agreement.fee_rate_basis_points,
    'fixed_fee_minor', v_agreement.fixed_fee_minor,
    'retainer_amount_minor', v_agreement.retainer_amount_minor,
    'shortlist_amount_minor', v_agreement.shortlist_amount_minor,
    'completion_amount_minor', v_agreement.completion_amount_minor,
    'staffing_rate_minor', v_agreement.staffing_rate_minor,
    'staffing_unit', v_agreement.staffing_unit,
    'payment_terms', v_agreement.payment_terms,
    'replacement_days', v_agreement.replacement_days,
    'notice_period', v_agreement.notice_period,
    'effective_date', v_agreement.effective_date,
    'expiry_date', v_agreement.expiry_date,
    'annual_value_minor', v_agreement.annual_value_minor,
    'current_version', v_agreement.current_version,
    'approved_at', v_agreement.approved_at,
    'created_at', v_agreement.created_at,
    'updated_at', v_agreement.updated_at,
    'version_count', v_version_count,
    'event_count', v_event_count,
    'latest_event_at', (
      select max(ae.occurred_at) from public.agreement_events ae
      where ae.tenant_id = p_tenant_id and ae.agreement_id = p_agreement_id
    ),
    'versions', v_versions_out,
    'history', v_history_out
  );

  return jsonb_build_object('projection_ready', true, 'record', v_record);
end;
$function$;

revoke all on function public.recruitos_get_agreement_registry_record(uuid,text) from public, anon, authenticated;
grant execute on function public.recruitos_get_agreement_registry_record(uuid,text) to service_role;
comment on function public.recruitos_get_agreement_registry_record(uuid,text)
  is 'Returns one allowlisted agreement detail only after exact tenant source, version and append-only approval-history reconciliation; client address/GSTIN, document asset IDs, actors and source snapshots are omitted.';
