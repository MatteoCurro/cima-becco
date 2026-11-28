-- Cima Becco — BOZZA ESEGUIBILE per un nuovo progetto Supabase dedicato.
-- NON applicata a un database. NON è una migration già eseguita: prima di
-- attivare Auth, eseguire localmente sul progetto corretto, testare RLS e
-- completare il flusso di eliminazione account/server (vedi guida).
--
-- Contratto: docs/COMMUNITY_PROFILI_E_SOCIAL.md
-- Questo file crea SOLO le strutture identità / profilo, NON il database
-- dell'Atlante, le tracce utente o i claim delle organizzazioni.
--
-- Nuovo progetto: PostgreSQL 15+; non eseguire su Supabase di altri prodotti.
BEGIN;

CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL CHECK (username ~ '^[A-Za-z0-9_.-]{3,24}$'),
  avatar_path text CHECK (avatar_path IS NULL OR avatar_path LIKE id::text || '/%'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX profiles_username_ci_unique ON public.profiles (lower(username));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (username, avatar_path) ON public.profiles TO authenticated;

CREATE POLICY profiles_read_self ON public.profiles FOR SELECT TO authenticated
  USING ((select auth.uid()) = id);
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);
-- Nessun INSERT/DELETE client: la creazione è a cura del trigger Auth.

CREATE OR REPLACE FUNCTION app_private.create_profile_for_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE handle text;
BEGIN
  handle := nullif(btrim(NEW.raw_user_meta_data ->> 'username'), '');
  IF handle IS NULL OR handle !~ '^[A-Za-z0-9_.-]{3,24}$' THEN
    handle := 'becco_' || substr(replace(NEW.id::text, '-', ''), 1, 12);
  END IF;
  INSERT INTO public.profiles (id, username) VALUES (NEW.id, handle);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.create_profile_for_new_user() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cima_create_auth_profile
  AFTER INSERT ON auth.users FOR EACH ROW
  EXECUTE FUNCTION app_private.create_profile_for_new_user();

CREATE TABLE public.cima_public_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 600),
  is_public boolean NOT NULL DEFAULT false,
  show_saved_routes boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT no_public_saved_when_private CHECK (is_public OR NOT show_saved_routes)
);
CREATE INDEX cima_public_profiles_display_name_idx ON public.cima_public_profiles (lower(display_name))
  WHERE is_public;

ALTER TABLE public.cima_public_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cima_public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cima_public_profiles TO anon, authenticated;
-- Include anche updated_at: il client legacy lo invia durante upsert.
-- Il trigger sovrascrive comunque display_name e updated_at, e RLS verifica user_id.
GRANT INSERT ON public.cima_public_profiles TO authenticated;
-- PostgREST upsert invia tutte le colonne, compresi display_name/user_id: RLS
-- vincola l'owner e il trigger reimposta il display_name verificato.
GRANT UPDATE ON public.cima_public_profiles TO authenticated;
GRANT DELETE ON public.cima_public_profiles TO authenticated;

CREATE POLICY cima_public_profiles_visible ON public.cima_public_profiles FOR SELECT TO anon, authenticated
  USING (is_public OR (select auth.uid()) = user_id);
CREATE POLICY cima_public_profiles_insert_self ON public.cima_public_profiles FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY cima_public_profiles_update_self ON public.cima_public_profiles FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY cima_public_profiles_delete_self ON public.cima_public_profiles FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Display name non è mai un campo libero: non è permesso impersonare un altro
-- handle. Il trigger è nel solo schema privato, non esposto alla Data API.
CREATE OR REPLACE FUNCTION app_private.enforce_public_profile_handle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  SELECT username INTO NEW.display_name FROM public.profiles WHERE id = NEW.user_id;
  IF NEW.display_name IS NULL THEN RAISE EXCEPTION 'Account profile missing'; END IF;
  NEW.updated_at := now();
  IF NOT NEW.is_public THEN NEW.show_saved_routes := false; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.enforce_public_profile_handle() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cima_public_profile_handle
  BEFORE INSERT OR UPDATE ON public.cima_public_profiles
  FOR EACH ROW EXECUTE FUNCTION app_private.enforce_public_profile_handle();

-- username modificabile dall'utente: sincronizzare il valore derivato.
CREATE OR REPLACE FUNCTION app_private.sync_public_profile_handle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.cima_public_profiles SET display_name = NEW.username
  WHERE user_id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.sync_public_profile_handle() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cima_sync_public_handle
  AFTER UPDATE OF username ON public.profiles
  FOR EACH ROW WHEN (NEW.username IS DISTINCT FROM OLD.username)
  EXECUTE FUNCTION app_private.sync_public_profile_handle();

CREATE TABLE public.cima_public_saved_routes (
  user_id uuid NOT NULL REFERENCES public.cima_public_profiles(user_id) ON DELETE CASCADE,
  route_slug text NOT NULL CHECK (char_length(route_slug) BETWEEN 1 AND 160),
  PRIMARY KEY (user_id, route_slug)
);
ALTER TABLE public.cima_public_saved_routes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cima_public_saved_routes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cima_public_saved_routes TO anon, authenticated;
GRANT INSERT (user_id, route_slug) ON public.cima_public_saved_routes TO authenticated;
GRANT DELETE ON public.cima_public_saved_routes TO authenticated;
CREATE POLICY cima_public_saved_routes_visible ON public.cima_public_saved_routes FOR SELECT TO anon, authenticated
  USING (
    (select auth.uid()) = user_id
    OR EXISTS (
      SELECT 1 FROM public.cima_public_profiles p
      WHERE p.user_id = cima_public_saved_routes.user_id
        AND p.is_public AND p.show_saved_routes
    )
  );
CREATE POLICY cima_public_saved_routes_insert_self ON public.cima_public_saved_routes FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY cima_public_saved_routes_delete_self ON public.cima_public_saved_routes FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- Avatar: bucket separato; il caricamento è una scelta esplicita.
-- Il bucket è pubblico per URL diretti: non usare qui foto, documenti di claim
-- o altro materiale che debba restare riservato.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/jpeg']::text[])
ON CONFLICT (id) DO NOTHING;
CREATE POLICY cima_avatar_insert_owner ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY cima_avatar_select_owner ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY cima_avatar_delete_owner ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = (select auth.uid())::text);
-- Nessuna policy avatar UPDATE: i nuovi file sono immutabili, si rimpiazzano
-- creando un nuovo percorso e cancellando quello vecchio.

COMMIT;
