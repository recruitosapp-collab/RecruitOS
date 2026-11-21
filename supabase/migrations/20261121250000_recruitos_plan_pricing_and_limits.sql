-- Pricing and operational limits for the editable RecruitOS plan catalog.
alter table public.platform_plans add column if not exists monthly_price_inr integer;
alter table public.platform_plans add column if not exists annual_price_inr integer;
alter table public.platform_plans add column if not exists active_job_limit integer;
alter table public.platform_plans add column if not exists candidate_limit integer;

update public.platform_plans set
  name='Free', monthly_price_inr=0, annual_price_inr=0,
  seat_limit=1, storage_limit_bytes=1073741824, active_job_limit=3, candidate_limit=500,
  monthly_ai_credits=50,
  features='{"agency_os":true,"ai_suite":true,"vendor_management":false,"advanced_finance":false,"team_hierarchy":false,"basic_reports":true,"limited_csv_export":true}'::jsonb
where code='free';

update public.platform_plans set
  name='Starter', monthly_price_inr=799, annual_price_inr=7990,
  seat_limit=2, storage_limit_bytes=5368709120, active_job_limit=10, candidate_limit=null,
  monthly_ai_credits=200,
  features='{"agency_os":true,"ai_suite":true,"vendor_management":true,"advanced_finance":false,"team_hierarchy":false,"basic_reports":true,"limited_csv_export":false}'::jsonb
where code='starter';

update public.platform_plans set
  name='Growth', monthly_price_inr=1499, annual_price_inr=14990,
  seat_limit=5, storage_limit_bytes=26843545600, active_job_limit=30, candidate_limit=null,
  monthly_ai_credits=600,
  features='{"agency_os":true,"ai_suite":true,"vendor_management":true,"advanced_finance":true,"team_hierarchy":true,"basic_reports":true,"limited_csv_export":false}'::jsonb
where code='growth';

update public.platform_plans set
  name='Professional', monthly_price_inr=2999, annual_price_inr=29990,
  seat_limit=10, storage_limit_bytes=107374182400, active_job_limit=100, candidate_limit=null,
  monthly_ai_credits=1500,
  features='{"agency_os":true,"ai_suite":true,"vendor_management":true,"advanced_finance":true,"team_hierarchy":true,"basic_reports":true,"limited_csv_export":false}'::jsonb
where code='professional';

insert into public.platform_plans(code,name,active,seat_limit,storage_limit_bytes,active_job_limit,candidate_limit,monthly_ai_credits,features)
values('enterprise','Enterprise',true,null,null,null,null,10000,'{"agency_os":true,"ai_suite":true,"vendor_management":true,"advanced_finance":true,"team_hierarchy":true,"basic_reports":true,"limited_csv_export":false,"custom_workflows":true}'::jsonb)
on conflict(code) do nothing;

alter table public.platform_plans drop constraint if exists platform_plans_active_job_limit_check;
alter table public.platform_plans add constraint platform_plans_active_job_limit_check check (active_job_limit is null or active_job_limit >= 1);
alter table public.platform_plans drop constraint if exists platform_plans_candidate_limit_check;
alter table public.platform_plans add constraint platform_plans_candidate_limit_check check (candidate_limit is null or candidate_limit >= 1);
alter table public.platform_plans drop constraint if exists platform_plans_monthly_price_inr_check;
alter table public.platform_plans add constraint platform_plans_monthly_price_inr_check check (monthly_price_inr is null or monthly_price_inr >= 0);
alter table public.platform_plans drop constraint if exists platform_plans_annual_price_inr_check;
alter table public.platform_plans add constraint platform_plans_annual_price_inr_check check (annual_price_inr is null or annual_price_inr >= 0);
