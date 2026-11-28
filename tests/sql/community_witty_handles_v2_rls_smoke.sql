-- Test transazionale del nuovo trigger, nessuna persistenza utenti fittizi.
BEGIN;
INSERT INTO auth.users(id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-0000000000e5','authenticated','authenticated','cb-roast-a@invalid.example','','{}'::jsonb);
INSERT INTO auth.users(id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-0000000000f6','authenticated','authenticated','cb-roast-b@invalid.example','','{}'::jsonb);
INSERT INTO auth.users(id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-0000000000d7','authenticated','authenticated','cb-roast-c@invalid.example','','{"username":"stesso-pirla"}'::jsonb);
INSERT INTO auth.users(id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-0000000000c8','authenticated','authenticated','cb-roast-d@invalid.example','','{"username":"stesso-pirla"}'::jsonb);
DO $check$
DECLARE a text; b text; c text; d text;
BEGIN
  SELECT username INTO a FROM public.profiles WHERE id='00000000-0000-4000-8000-0000000000e5';
  SELECT username INTO b FROM public.profiles WHERE id='00000000-0000-4000-8000-0000000000f6';
  SELECT username INTO c FROM public.profiles WHERE id='00000000-0000-4000-8000-0000000000d7';
  SELECT username INTO d FROM public.profiles WHERE id='00000000-0000-4000-8000-0000000000c8';
  IF a IS NULL OR b IS NULL OR a=b OR a !~ '^[a-z0-9-]{3,24}$'
    OR b !~ '^[a-z0-9-]{3,24}$' OR a ~ '-[0-9a-f]{4,}$'
    OR b ~ '-[0-9a-f]{4,}$' OR a LIKE 'becco_%' OR b LIKE 'becco_%' THEN
    RAISE EXCEPTION 'Default nickname invalid: % %',a,b;
  END IF;
  IF c <> 'stesso-pirla' OR d='stesso-pirla' OR d !~ '^[a-z0-9-]{3,24}$'
    OR d ~ '-[0-9a-f]{4,}$' THEN
    RAISE EXCEPTION 'Collision nickname invalid: % %',c,d;
  END IF;
END;
$check$;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $check$
DECLARE blocked boolean := false;
BEGIN
  BEGIN PERFORM username FROM public.profiles;
  EXCEPTION WHEN insufficient_privilege THEN blocked := true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Anon enumerated private usernames'; END IF;
END;
$check$;
ROLLBACK;
