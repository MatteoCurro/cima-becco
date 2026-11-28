-- Prova di collisione nickname con account fittizi e ROLLBACK.
BEGIN;
INSERT INTO auth.users(id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES (
 '00000000-0000-4000-8000-0000000000e5',
 'authenticated','authenticated','cb-handle-a@invalid.example','',
 '{"username":"SameHandle"}'::jsonb
);
INSERT INTO auth.users(id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES (
 '00000000-0000-4000-8000-0000000000f6',
 'authenticated','authenticated','cb-handle-b@invalid.example','',
 '{"username":"SameHandle"}'::jsonb
);
DO $$
DECLARE handle_a text; handle_b text;
BEGIN
 SELECT username INTO handle_a FROM public.profiles
 WHERE id='00000000-0000-4000-8000-0000000000e5';
 SELECT username INTO handle_b FROM public.profiles
 WHERE id='00000000-0000-4000-8000-0000000000f6';
 IF handle_a <> 'SameHandle' THEN
   RAISE EXCEPTION 'Original handle missing: %', handle_a;
 END IF;
 IF handle_b !~ '^[a-z0-9-]{3,24}
   RAISE EXCEPTION 'Collision fallback invalid: %', handle_b;
 END IF;
END $$;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$
DECLARE blocked boolean := false;
BEGIN
 BEGIN
  PERFORM username FROM public.profiles;
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
 END;
 IF NOT blocked THEN
  RAISE EXCEPTION 'Anonymous caller enumerated private usernames';
 END IF;
END $$;
ROLLBACK;
 OR handle_b = handle_a THEN
   RAISE EXCEPTION 'Collision fallback invalid: %', handle_b;
 END IF;
END $$;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$
DECLARE blocked boolean := false;
BEGIN
 BEGIN
  PERFORM username FROM public.profiles;
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
 END;
 IF NOT blocked THEN
  RAISE EXCEPTION 'Anonymous caller enumerated private usernames';
 END IF;
END $$;
ROLLBACK;
