-- DISPOSABLE STAGING ONLY
-- Drops only the candidate detail read RPC introduced by migration 20261128230000.
drop function if exists public.recruitos_get_candidate_registry_record(uuid, text, boolean);
