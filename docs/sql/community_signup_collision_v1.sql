-- Cima Becco — migrazione 3: collisioni dei nickname senza esposizione account
-- La tabella public.profiles è privata (RLS); una query anon di disponibilità
-- può vedere zero righe e NON può essere usata come controllo di unicità.
-- Conserva il nome richiesto se libero; altrimenti assegna un handle neutro
-- derivato dall'UUID Auth (non dall'email), modificabile dopo il login.
CREATE OR REPLACE FUNCTION app_private.create_profile_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requested_handle text;
  fallback_handle text;
BEGIN
  requested_handle := nullif(btrim(NEW.raw_user_meta_data ->> 'username'), '');
  fallback_handle := 'becco_' || substr(replace(NEW.id::text, '-', ''), 1, 18);

  IF requested_handle IS NULL
     OR requested_handle !~ '^[A-Za-z0-9_.-]{3,24}$' THEN
    requested_handle := fallback_handle;
  END IF;

  INSERT INTO public.profiles (id, username)
  VALUES (NEW.id, requested_handle)
  ON CONFLICT DO NOTHING;

  IF NOT FOUND AND requested_handle IS DISTINCT FROM fallback_handle THEN
    INSERT INTO public.profiles (id, username)
    VALUES (NEW.id, fallback_handle)
    ON CONFLICT DO NOTHING;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Could not allocate a unique account handle';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.create_profile_for_new_user()
  FROM PUBLIC, anon, authenticated;
