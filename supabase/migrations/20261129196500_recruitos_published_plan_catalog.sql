-- Published, immutable plan-version catalogue exposed only through a server-side RPC.
-- Source-only until isolated Preview tenant, backup and rollback gates are proven.
do $migration$
begin
  if pg_catalog.to_regclass('public.plans') is null
    or pg_catalog.to_regclass('public.plan_versions') is null then
    raise exception 'RecruitOS plan catalogue tables must exist before the published catalogue read';
  end if;
end;
$migration$;

create or replace function public.recruitos_published_plan_catalog(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_catalog jsonb;
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'Published plan catalogue limit must be between 1 and 50' using errcode = '22023';
  end if;

  with selected as (
    select
      p.id,
      p.name,
      pv.id as plan_version_id,
      pv.currency,
      pv.monthly_price_paise,
      pv.annual_price_paise,
      pv.included_ai_credits,
      pv.trial_days,
      pv.entitlements,
      pv.enforcement_enabled
    from public.plans p
    join lateral (
      select pv.*
      from public.plan_versions pv
      where pv.plan_id = p.id
        and pv.status = 'published'
        and pv.effective_at <= statement_timestamp()
      order by pv.version desc, pv.effective_at desc, pv.id
      limit 1
    ) pv on true
    where p.status = 'active'
    order by p.name, p.id
    limit p_limit
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'planVersionId', plan_version_id,
        'name', name,
        'currency', currency,
        'monthlyPriceInr', case when monthly_price_paise is null then null else monthly_price_paise::numeric / 100 end,
        'annualPriceInr', case when annual_price_paise is null then null else annual_price_paise::numeric / 100 end,
        'includedAiCredits', included_ai_credits,
        'trialDays', trial_days,
        'limits', coalesce(entitlements -> 'limits', '{}'::jsonb),
        'features', coalesce(entitlements -> 'features', '{}'::jsonb),
        'status', 'published'
      )
      order by name, id
    ),
    '[]'::jsonb
  )
  into v_catalog
  from selected;

  return v_catalog;
end;
$function$;

revoke all on function public.recruitos_published_plan_catalog(integer) from public, anon, authenticated, service_role;
grant execute on function public.recruitos_published_plan_catalog(integer) to service_role;
comment on function public.recruitos_published_plan_catalog(integer) is
  'Returns only the latest currently effective published versions of active RecruitOS plans. Service-role RPC only; no draft prices are exposed.';
