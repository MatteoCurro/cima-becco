-- Smoke test isolato dei permessi: sempre rollback, nessun account permanente.
-- Richiede migration cima_becco_community_identity_v1 già applicata.
BEGIN;

INSERT INTO auth.users (id, aud, role, email, encrypted_password, raw_user_meta_data)
VALUES
 ('00000000-0000-4000-8000-0000000000a1','authenticated','authenticated','cb-smoke-a@invalid.example','', '{"username":"CbSmokeA"}'::jsonb),
 ('00000000-0000-4000-8000-0000000000b2','authenticated','authenticated','cb-smoke-b@invalid.example','', '{"username":"CbSmokeB"}'::jsonb);

DO $$ BEGIN
 IF (SELECT count(*) FROM public.profiles WHERE username IN ('CbSmokeA','CbSmokeB')) <> 2 THEN
   RAISE EXCEPTION 'signup trigger missing';
 END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
DO $$ DECLARE n int; BEGIN
 SELECT count(*) INTO n FROM public.profiles;
 IF n <> 1 THEN RAISE EXCEPTION 'A can enumerate other accounts: %',n; END IF;
END $$;

INSERT INTO public.cima_public_profiles (user_id,display_name,bio,is_public,show_saved_routes)
VALUES ('00000000-0000-4000-8000-0000000000a1','SpoofedName','A pubblica',true,true);
DO $$ BEGIN
 IF (SELECT display_name FROM public.cima_public_profiles WHERE user_id='00000000-0000-4000-8000-0000000000a1') <> 'CbSmokeA'
 THEN RAISE EXCEPTION 'spoofed display name accepted'; END IF;
END $$;
INSERT INTO public.cima_public_saved_routes (user_id,route_slug)
VALUES ('00000000-0000-4000-8000-0000000000a1','shared-a');

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000b2',true);
DO $$ DECLARE n int; BEGIN
 SELECT count(*) INTO n FROM public.profiles;
 IF n <> 1 THEN RAISE EXCEPTION 'B can enumerate other accounts: %',n; END IF;
 UPDATE public.profiles SET username='HackedA' WHERE id='00000000-0000-4000-8000-0000000000a1';
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n <> 0 THEN RAISE EXCEPTION 'B changed A handle'; END IF;
 UPDATE public.cima_public_profiles SET is_public=false
 WHERE user_id='00000000-0000-4000-8000-0000000000a1';
 GET DIAGNOSTICS n = ROW_COUNT;
 IF n <> 0 THEN RAISE EXCEPTION 'B changed A privacy'; END IF;
END $$;

INSERT INTO public.cima_public_profiles (user_id,display_name,bio,is_public,show_saved_routes)
VALUES ('00000000-0000-4000-8000-0000000000b2','SpoofedName','B privata',false,false);

SET LOCAL ROLE anon;
-- JWT nullo: una vera richiesta anonima NON possiede un claim sub.
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ DECLARE n int; denied boolean:=false; BEGIN
 SELECT count(*) INTO n FROM public.cima_public_profiles;
 IF n <> 1 THEN RAISE EXCEPTION 'anon can read private profiles: %',n; END IF;
 SELECT count(*) INTO n FROM public.cima_public_saved_routes;
 IF n <> 1 THEN RAISE EXCEPTION 'anon shared routes count wrong: %',n; END IF;
 BEGIN
   PERFORM id FROM public.profiles;
 EXCEPTION WHEN insufficient_privilege THEN denied := true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'anon can query private account table'; END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',true);
UPDATE public.cima_public_profiles SET is_public=false
WHERE user_id='00000000-0000-4000-8000-0000000000a1';

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.cima_public_profiles) <> 0 THEN
   RAISE EXCEPTION 'revoked profile visible to anonymous users'; END IF;
 IF (SELECT count(*) FROM public.cima_public_saved_routes) <> 0 THEN
   RAISE EXCEPTION 'revoked saves visible to anonymous users'; END IF;
END $$;

ROLLBACK;
