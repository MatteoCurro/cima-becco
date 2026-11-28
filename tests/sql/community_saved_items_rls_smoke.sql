-- Test RLS per preferiti privati: ROLLBACK finale obbligatorio.
BEGIN;
INSERT INTO auth.users (id,aud,role,email,encrypted_password,raw_user_meta_data)
VALUES
 ('00000000-0000-4000-8000-0000000000c3','authenticated','authenticated','cb-saved-a@invalid.example','', '{"username":"SavedSmokeA"}'::jsonb),
 ('00000000-0000-4000-8000-0000000000d4','authenticated','authenticated','cb-saved-b@invalid.example','', '{"username":"SavedSmokeB"}'::jsonb);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c3',true);

INSERT INTO public.saved_items(user_id,kind,slug)
VALUES ('00000000-0000-4000-8000-0000000000c3','route','first-a');
INSERT INTO public.saved_items(user_id,kind,slug)
VALUES ('00000000-0000-4000-8000-0000000000c3','place','lake-a');

DO $$ DECLARE denied boolean:=false; BEGIN
 BEGIN
   INSERT INTO public.saved_items(user_id,kind,slug)
   VALUES ('00000000-0000-4000-8000-0000000000d4','route','stolen-b');
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'A can write B saved items'; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d4',true);
DO $$ DECLARE n int; BEGIN
 SELECT count(*) INTO n FROM public.saved_items;
 IF n<>0 THEN RAISE EXCEPTION 'B can view A saved items: %',n; END IF;
 DELETE FROM public.saved_items WHERE user_id='00000000-0000-4000-8000-0000000000c3';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>0 THEN RAISE EXCEPTION 'B can remove A saved items'; END IF;
END $$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ DECLARE denied boolean:=false; BEGIN
 BEGIN
   PERFORM * FROM public.saved_items;
 EXCEPTION WHEN insufficient_privilege THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Anonymous can read saved_items'; END IF;
END $$;
ROLLBACK;
