-- Read-only RecruitOS Platform Foundation postflight.
-- Run against an isolated Preview database before enabling tenant-backed Worker routes.
-- This query reads PostgreSQL catalogs and Storage bucket metadata only. It does not
-- inspect storage.objects rows or application records, execute RecruitOS RPCs, or
-- change schema, grants, policies, bucket settings, or data.
WITH table_audit AS (
  SELECT
    'table'::text AS object_type,
    format('%I.%I', n.nspname, c.relname) AS object_name,
    jsonb_build_object(
      'rls_enabled', c.relrowsecurity,
      'force_rls', c.relforcerowsecurity,
      'policy_count', (
        SELECT count(*) FROM pg_policy AS p WHERE p.polrelid = c.oid
      ),
      'anon_select', has_table_privilege('anon', c.oid, 'SELECT'),
      'anon_insert', has_table_privilege('anon', c.oid, 'INSERT'),
      'anon_update', has_table_privilege('anon', c.oid, 'UPDATE'),
      'authenticated_select', has_table_privilege('authenticated', c.oid, 'SELECT'),
      'authenticated_insert', has_table_privilege('authenticated', c.oid, 'INSERT'),
      'authenticated_update', has_table_privilege('authenticated', c.oid, 'UPDATE'),
      'service_role_select', has_table_privilege('service_role', c.oid, 'SELECT'),
      'service_role_insert', has_table_privilege('service_role', c.oid, 'INSERT'),
      'service_role_update', has_table_privilege('service_role', c.oid, 'UPDATE')
    ) AS details
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
),
storage_table_audit AS (
  SELECT
    'storage_table'::text AS object_type,
    format('%I.%I', n.nspname, c.relname) AS object_name,
    jsonb_build_object(
      'rls_enabled', c.relrowsecurity,
      'force_rls', c.relforcerowsecurity,
      'policy_count', (
        SELECT count(*) FROM pg_policy AS p WHERE p.polrelid = c.oid
      ),
      'policies', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'name', p.polname,
            'permissive', p.polpermissive,
            'command', CASE p.polcmd
              WHEN '*' THEN 'ALL'
              WHEN 'r' THEN 'SELECT'
              WHEN 'a' THEN 'INSERT'
              WHEN 'w' THEN 'UPDATE'
              WHEN 'd' THEN 'DELETE'
              ELSE 'UNKNOWN'
            END,
            'roles', COALESCE((
              SELECT jsonb_agg(r.rolname ORDER BY r.rolname)
              FROM pg_roles AS r
              WHERE r.oid = ANY(p.polroles)
            ), '[]'::jsonb),
            'includes_public_role', 0::oid = ANY(p.polroles),
            'using', pg_get_expr(p.polqual, p.polrelid),
            'with_check', pg_get_expr(p.polwithcheck, p.polrelid)
          ) ORDER BY p.polname
        )
        FROM pg_policy AS p
        WHERE p.polrelid = c.oid
      ), '[]'::jsonb),
      'anon_select', has_table_privilege('anon', c.oid, 'SELECT'),
      'anon_insert', has_table_privilege('anon', c.oid, 'INSERT'),
      'anon_update', has_table_privilege('anon', c.oid, 'UPDATE'),
      'anon_delete', has_table_privilege('anon', c.oid, 'DELETE'),
      'authenticated_select', has_table_privilege('authenticated', c.oid, 'SELECT'),
      'authenticated_insert', has_table_privilege('authenticated', c.oid, 'INSERT'),
      'authenticated_update', has_table_privilege('authenticated', c.oid, 'UPDATE'),
      'authenticated_delete', has_table_privilege('authenticated', c.oid, 'DELETE'),
      'service_role_select', has_table_privilege('service_role', c.oid, 'SELECT'),
      'service_role_insert', has_table_privilege('service_role', c.oid, 'INSERT'),
      'service_role_update', has_table_privilege('service_role', c.oid, 'UPDATE'),
      'service_role_delete', has_table_privilege('service_role', c.oid, 'DELETE')
    ) AS details
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'storage'
    AND c.relkind IN ('r', 'p')
    AND c.relname IN ('buckets', 'objects')
),
storage_bucket_audit AS (
  SELECT
    'storage_bucket'::text AS object_type,
    b.id AS object_name,
    jsonb_build_object(
      'public', b.public,
      'file_size_limit_bytes', b.file_size_limit,
      'allowed_mime_types', b.allowed_mime_types
    ) AS details
  FROM storage.buckets AS b
),
definer_function_audit AS (
  SELECT
    'security_definer_function'::text AS object_type,
    format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) AS object_name,
    jsonb_build_object(
      'security_definer', p.prosecdef,
      'search_path', COALESCE(array_to_string(p.proconfig, ', '), '(default)'),
      'anon_execute', has_function_privilege('anon', p.oid, 'EXECUTE'),
      'authenticated_execute', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
      'service_role_execute', has_function_privilege('service_role', p.oid, 'EXECUTE')
    ) AS details
  FROM pg_proc AS p
  JOIN pg_namespace AS n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef
),
role_audit AS (
  SELECT
    'role'::text AS object_type,
    r.rolname AS object_name,
    jsonb_build_object(
      'bypass_rls', r.rolbypassrls,
      'public_schema_create', has_schema_privilege(r.rolname, 'public', 'CREATE'),
      'public_schema_usage', has_schema_privilege(r.rolname, 'public', 'USAGE'),
      'storage_schema_create', has_schema_privilege(r.rolname, 'storage', 'CREATE'),
      'storage_schema_usage', has_schema_privilege(r.rolname, 'storage', 'USAGE')
    ) AS details
  FROM pg_roles AS r
  WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
)
SELECT object_type, object_name, details
FROM (
  SELECT * FROM table_audit
  UNION ALL
  SELECT * FROM storage_table_audit
  UNION ALL
  SELECT * FROM storage_bucket_audit
  UNION ALL
  SELECT * FROM definer_function_audit
  UNION ALL
  SELECT * FROM role_audit
) AS audit
ORDER BY object_type, object_name;
