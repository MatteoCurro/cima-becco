-- Simulazione transazionale di handle generati e collisioni; mai account reali.
BEGIN;
INSERT INTO auth.users(id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-0000000000e5','authenticated','authenticated','cb-witty-a@invalid.example','','{}'::jsonb);
INSERT INTO auth.users(id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES ('00000000-0000-4000-8000-0000000000f6','authenticated','authenticated','cb-witty-b@invalid.example','','{}'::jsonb);
DO $check$
DECLARE
  one_handle text;
  two_handle text;
BEGIN
  SELECT username INTO one_handle FROM public.profiles WHERE id='00000000-0000-4000-8000-0000000000e5';
  SELECT username INTO two_handle FROM public.profiles WHERE id='00000000-0000-4000-8000-0000000000f6';
  IF one_handle IS NULL OR two_handle IS NULL OR one_handle=two_handle
     OR char_length(one_handle)>24 OR char_length(two_handle)>24
     OR one_handle !~ '^[a-z0-9-]{3,24}$' OR two_handle !~ '^[a-z0-9-]{3,24}$'
     OR one_handle LIKE 'becco_%' OR two_handle LIKE 'becco_%' THEN
    RAISE EXCEPTION 'Unexpected default nickname: %, %', one_handle, two_handle;
  END IF;
END;
$check$;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $check$
DECLARE blocked boolean := false;
BEGIN
  BEGIN
    PERFORM username FROM public.profiles;
  EXCEPTION WHEN insufficient_privilege THEN
    blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Anonymous username enumeration possible'; END IF;
END;
$check$;
ROLLBACK;
