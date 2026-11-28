-- Cima Becco, nickname suggeriti per nuovi inviti e collisioni (migrazione 4).
-- Solo nuovi auth.users: non modifica nomi di profili esistenti.
-- La sicurezza dei ruoli rimane su raw_app_meta_data, NON su nomi/metadata.
CREATE OR REPLACE FUNCTION app_private.create_profile_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  requested_handle text;
  generated_handle text;
  collision_handle text;
  fallback_handle text;
  uuid_raw text := replace(NEW.id::text, '-', '');
  bytes bytea := decode(replace(NEW.id::text, '-', ''), 'hex');
  subjects text[] := ARRAY[
    'camoscio', 'stambecco', 'scarpone', 'bivacco', 'polpaccio',
    'caprone', 'ramponcino', 'cartografo', 'sasso', 'ghiro',
    'rifugista', 'goretex', 'marmotta', 'zaino', 'calzino'
  ];
  scenes text[] := ARRAY[
    'in-pigiama', 'senza-fiato', 'con-ansia', 'in-ferie',
    'col-panino', 'in-mutande', 'da-salotto', 'in-sciopero',
    'col-caffe', 'senza-gps', 'fuori-forma', 'sul-divano',
    'in-pausa', 'in-fuga', 'di-cartone', 'in-ritardo'
  ];
  short_subjects text[] := ARRAY['sasso', 'ghiro', 'caprone', 'scarpone', 'bivacco', 'camoscio'];
  short_scenes text[] := ARRAY['in-ferie', 'con-ansia', 'senza-gps', 'col-caffe', 'in-pausa'];
BEGIN
  requested_handle := nullif(btrim(NEW.raw_user_meta_data ->> 'username'), '');
  generated_handle :=
    subjects[1 + (get_byte(bytes, 0) % array_length(subjects, 1))] || '-' ||
    scenes[1 + (get_byte(bytes, 1) % array_length(scenes, 1))];
  IF char_length(generated_handle) > 24 THEN
    generated_handle := 'sasso-' || scenes[1 + (get_byte(bytes, 1) % array_length(scenes, 1))];
  END IF;
  collision_handle :=
    short_subjects[1 + (get_byte(bytes, 2) % array_length(short_subjects, 1))] || '-' ||
    short_scenes[1 + (get_byte(bytes, 3) % array_length(short_scenes, 1))] || '-' ||
    substr(uuid_raw, 1, 4);
  fallback_handle := 'becco_' || substr(uuid_raw, 1, 18);

  IF requested_handle IS NULL
     OR requested_handle !~ '^[A-Za-z0-9_.-]{3,24}$' THEN
    requested_handle := generated_handle;
  END IF;

  INSERT INTO public.profiles (id, username)
  VALUES (NEW.id, requested_handle)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    INSERT INTO public.profiles (id, username)
    VALUES (NEW.id, collision_handle)
    ON CONFLICT DO NOTHING;
  END IF;
  IF NOT FOUND THEN
    INSERT INTO public.profiles (id, username)
    VALUES (NEW.id, fallback_handle)
    ON CONFLICT DO NOTHING;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Could not allocate a unique account handle';
  END IF;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION app_private.create_profile_for_new_user() FROM PUBLIC, anon, authenticated;
