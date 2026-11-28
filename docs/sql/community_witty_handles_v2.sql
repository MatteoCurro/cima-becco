-- Migrazione v2, soprannomi ironici senza suffissi casuali, solo nuovi utenti.
-- Il repertorio è allineato a src/lib/nicknameGenerator.ts; nessuna modifica ai profili esistenti.
CREATE OR REPLACE FUNCTION app_private.create_profile_for_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  requested text := nullif(btrim(NEW.raw_user_meta_data ->> 'username'), '');
  candidate text;
  digest bytea;
  grp integer;
  attempt integer;
  heads text[];
  tails text[];
  head text;
  tail text;
  curated text[] := ARRAY['mungo-il-rinvio', 'flasho-il-divano', 'sghiso-sul-6a', 'pippa-sulla-placca', 'coglione-al-rinvio', 'pirla-sul-crux', 'boulderista-da-cesso', 'marmotta-senza-grip', 'ghisa-della-madonna', 'piedi-di-ricotta', 'crux-del-cazzo', 'catena-del-disagio', 'scarpette-di-cartone', 'placca-del-pirla', 'regletta-di-merda', 'svaso-senza-pieta', 'friend-per-finta', 'guru-del-toprope', 're-del-mungo', 'conte-della-ghisa', 'piango-sul-tallonaggio', 'dyno-da-straccioni', 'mollo-sul-verticale', 'mungo-da-seduto', 'piede-sinistro-marcio', 'sosta-del-pollo', 'flasha-il-divano', 'principe-del-panico', 'cazzone-sul-crux', 'ghisa-senza-pieta', 'piango-in-catena', 'crashpad-da-pirla', 'gaston-del-disagio', 'pippa-in-aderenza', 'sotto-il-crux', 'rincorro-la-catena', 'topo-da-strapiombo', 'falesista-in-ciabatte', 'polpaccio-di-marmo', 'piango-sulla-regletta', 'salgo-solo-a-parole', 'mago-del-rinvio', 'pirla-sulla-svasa', 'fallito-da-toprope', 'stambecco-senza-grip', 'mona-sulla-placca', 'crux-da-sfigati', 'sclero-sul-bidito', 'campione-del-mungo', 'somaro-in-fessura', 'disastro-in-falesia', 'regletta-senza-pieta', 'bido-del-disagio', 'pippa-al-topout', 'sfigato-in-sosta', 'spalmo-il-panico', 'flasho-da-seduto', 'faccio-finta-di-flash', 'scarpone-senza-pelle', 'imbrago-da-coglione', 'svaso-da-panico', 'pippa-col-magnesio', 'mollo-sulla-placca', 'cricchetto-del-disagio', 'leggo-solo-le-guide', 'mungo-il-pacco', 're-del-grado-finto', 'ghisa-permanente', 'bidito-del-panico', 'manco-il-topout'];
BEGIN
  IF requested ~ '^[A-Za-z0-9_.-]{3,24}$' THEN
    INSERT INTO public.profiles(id,username) VALUES (NEW.id,requested)
    ON CONFLICT DO NOTHING;
    IF FOUND THEN RETURN NEW; END IF;
  END IF;
  FOR attempt IN 0..299 LOOP
    digest := decode(md5(NEW.id::text || ':nickname:' || attempt::text),'hex');
    grp := 1 + (get_byte(digest,0) % 7);
    IF grp = 7 THEN
      candidate := curated[1 + get_byte(digest,1) % array_length(curated,1)];
    ELSE
      CASE grp
      WHEN 1 THEN heads := ARRAY['boulderista', 'falesista', 'placcarolo', 'tacchettaro', 'svasonauta', 'ghisatore', 'magneziaro', 'rinviatore', 'fessurista', 'toproper', 'gradista', 'camoscio', 'stambecco', 'caprone', 'scarpone', 'ramponcino', 'polpaccio', 'cruxista', 'bivaccaro', 'incastrista', 'moschettonaro', 'appigliaro', 'tallonista', 'svasatore', 'strapiombista', 'alpinista', 'blocchista', 'flashatore', 'traversista', 'apritore', 'cadinista', 'zainaro', 'ferratista']; tails := ARRAY['da-strapazzo', 'da-divano', 'da-cesso', 'del-cazzo', 'col-panico', 'con-ansia', 'senza-fiato', 'senza-pelle', 'senza-dita', 'in-mutande', 'da-polli', 'fuori-grado', 'in-pensione', 'in-agonia', 'di-cartone', 'con-ghisa', 'da-salotto', 'senza-piedi', 'sul-divano', 'in-sciopero', 'col-cerotto', 'in-crisi', 'senza-grip', 'col-mugugno', 'in-frana', 'di-marmellata', 'in-disgrazia', 'a-credito', 'in-coda', 'con-la-panza', 'di-merda', 'allo-sbaraglio'];
      WHEN 2 THEN heads := ARRAY['pippa', 'pirla', 'somaro', 'mona', 'schiappa', 'brocco', 'pollo', 'disastro', 'ciabatta', 'pagliaccio', 'fallito', 'cialtrone', 'cazzone', 'bidone', 'fenomeno', 'scemo', 'impedito', 'sfigato', 'campione', 'paguro', 'broccolo', 'testone', 'cretino', 'sciagurato', 'disperso', 'disadattato', 'zavorra', 'patacca', 'coglione', 'stronzo', 'cialtrona', 'moscio']; tails := ARRAY['sul-crux', 'in-placca', 'al-rinvio', 'in-falesia', 'sul-blocco', 'in-catena', 'in-sosta', 'nel-diedro', 'sul-tetto', 'sulla-svasa', 'in-fessura', 'al-topout', 'in-aderenza', 'sul-traverso', 'nel-camino', 'sul-dyno', 'al-boulder', 'alla-base', 'nel-canale', 'sulla-cengia', 'sul-sesto', 'sui-piedi', 'senza-prese', 'al-secondo', 'sul-masso', 'sulla-cresta', 'sotto-spit', 'col-grigri', 'in-doppia', 'in-palestra', 'in-parete', 'sul-grado'];
      WHEN 3 THEN heads := ARRAY['rinvio', 'friend', 'magnesite', 'crashpad', 'grigri', 'scarpette', 'gaston', 'regletta', 'svasa', 'tallone', 'spit', 'tacca', 'pinza', 'placca', 'catena', 'sosta', 'diedro', 'crux', 'strapiombo', 'toprope', 'corda', 'imbrago', 'tallonaggio', 'mantle', 'dyno', 'mono', 'bidito', 'fessura', 'camino', 'sloper', 'gancio', 'boulder', 'lancio', 'blocco', 'rampone', 'campusing', 'ghisa']; tails := ARRAY['del-disagio', 'da-pirla', 'da-pippa', 'del-cazzo', 'di-sto-cazzo', 'della-vergogna', 'dei-disperati', 'da-strapazzo', 'da-divano', 'in-sciopero', 'del-panico', 'del-pollo', 'da-bidone', 'per-finta', 'in-mutande', 'in-agonia', 'da-cesso', 'con-ansia', 'senza-dignita', 'del-fallito', 'fuori-grado', 'sul-divano', 'a-credito', 'di-cartone', 'del-brocco', 'da-cialtroni', 'col-mugugno', 'al-contrario', 'della-sfiga', 'del-coglione', 'di-merda'];
      WHEN 4 THEN heads := ARRAY['re', 'duca', 'conte', 'mago', 'guru', 'profeta', 'barone', 'principe', 'sultano', 'ministro', 'imperatore', 'bidello', 'presidente', 'sindaco', 'capo', 'dio', 'vicere', 'rottame', 'santo', 'martire']; tails := ARRAY['della-ghisa', 'del-mungo', 'del-crux', 'del-panico', 'del-flash', 'del-toprope', 'del-rinvio', 'del-fiasco', 'del-tallonaggio', 'del-divano', 'dello-svaso', 'della-pippa', 'della-placca', 'del-bidito', 'del-topout', 'del-disagio', 'dei-piedini', 'del-polverone', 'della-sosta', 'dei-ramponi', 'delle-tacche', 'del-grigri', 'del-crashpad', 'del-diedro', 'del-campetto', 'del-pacco'];
      WHEN 5 THEN heads := ARRAY['cado', 'mollo', 'piango', 'sghiso', 'urlo', 'tremo', 'cedo', 'bestemmio', 'frigno', 'sclero', 'patisco', 'barcollo', 'fallisco', 'impreco', 'scivolo', 'rutto', 'sbrocco', 'arranco', 'straparlo', 'evaporo', 'svengo']; tails := ARRAY['sul-crux', 'in-sosta', 'nel-diedro', 'sul-blocco', 'alla-base', 'in-placca', 'sul-topout', 'al-rinvio', 'sulla-svasa', 'sul-tetto', 'in-falesia', 'in-parete', 'sulla-cengia', 'al-primo', 'in-aderenza', 'in-traverso', 'nel-camino', 'al-secondo', 'sui-piedi', 'nella-neve', 'sul-sesto'];
      WHEN 6 THEN heads := ARRAY['sbaglio', 'odio', 'temo', 'cerco', 'sogno', 'evito', 'maledico', 'perdo', 'sfido', 'rimpiango', 'scambio', 'divoro', 'nego', 'tradisco', 'dimentico']; tails := ARRAY['il-crux', 'il-flash', 'il-rinvio', 'il-grado', 'la-catena', 'il-topout', 'il-tallone', 'la-placca', 'la-svasa', 'il-bidito', 'le-reglette', 'il-dyno', 'il-friend', 'lo-spit', 'il-riposo', 'il-camino', 'le-scarpette', 'il-tetto', 'la-cengia', 'il-grigri'];
      END CASE;
      candidate := heads[1 + get_byte(digest,1) % array_length(heads,1)] || '-' ||
                   tails[1 + get_byte(digest,2) % array_length(tails,1)];
    END IF;
    IF char_length(candidate) > 24 OR candidate !~ '^[a-z0-9-]{3,24}$' THEN CONTINUE; END IF;
    INSERT INTO public.profiles(id,username) VALUES (NEW.id,candidate)
    ON CONFLICT DO NOTHING;
    IF FOUND THEN RETURN NEW; END IF;
  END LOOP;
  -- Se le proposte iniziali sono già prese, percorre l'intero catalogo.
  -- Mai UUID/email, contatori o codici in fondo al nome.
  FOREACH candidate IN ARRAY curated LOOP
    INSERT INTO public.profiles(id,username) VALUES (NEW.id,candidate)
    ON CONFLICT DO NOTHING;
    IF FOUND THEN RETURN NEW; END IF;
  END LOOP;
  FOR grp IN 1..6 LOOP
    CASE grp
      WHEN 1 THEN heads := ARRAY['boulderista', 'falesista', 'placcarolo', 'tacchettaro', 'svasonauta', 'ghisatore', 'magneziaro', 'rinviatore', 'fessurista', 'toproper', 'gradista', 'camoscio', 'stambecco', 'caprone', 'scarpone', 'ramponcino', 'polpaccio', 'cruxista', 'bivaccaro', 'incastrista', 'moschettonaro', 'appigliaro', 'tallonista', 'svasatore', 'strapiombista', 'alpinista', 'blocchista', 'flashatore', 'traversista', 'apritore', 'cadinista', 'zainaro', 'ferratista']; tails := ARRAY['da-strapazzo', 'da-divano', 'da-cesso', 'del-cazzo', 'col-panico', 'con-ansia', 'senza-fiato', 'senza-pelle', 'senza-dita', 'in-mutande', 'da-polli', 'fuori-grado', 'in-pensione', 'in-agonia', 'di-cartone', 'con-ghisa', 'da-salotto', 'senza-piedi', 'sul-divano', 'in-sciopero', 'col-cerotto', 'in-crisi', 'senza-grip', 'col-mugugno', 'in-frana', 'di-marmellata', 'in-disgrazia', 'a-credito', 'in-coda', 'con-la-panza', 'di-merda', 'allo-sbaraglio'];
      WHEN 2 THEN heads := ARRAY['pippa', 'pirla', 'somaro', 'mona', 'schiappa', 'brocco', 'pollo', 'disastro', 'ciabatta', 'pagliaccio', 'fallito', 'cialtrone', 'cazzone', 'bidone', 'fenomeno', 'scemo', 'impedito', 'sfigato', 'campione', 'paguro', 'broccolo', 'testone', 'cretino', 'sciagurato', 'disperso', 'disadattato', 'zavorra', 'patacca', 'coglione', 'stronzo', 'cialtrona', 'moscio']; tails := ARRAY['sul-crux', 'in-placca', 'al-rinvio', 'in-falesia', 'sul-blocco', 'in-catena', 'in-sosta', 'nel-diedro', 'sul-tetto', 'sulla-svasa', 'in-fessura', 'al-topout', 'in-aderenza', 'sul-traverso', 'nel-camino', 'sul-dyno', 'al-boulder', 'alla-base', 'nel-canale', 'sulla-cengia', 'sul-sesto', 'sui-piedi', 'senza-prese', 'al-secondo', 'sul-masso', 'sulla-cresta', 'sotto-spit', 'col-grigri', 'in-doppia', 'in-palestra', 'in-parete', 'sul-grado'];
      WHEN 3 THEN heads := ARRAY['rinvio', 'friend', 'magnesite', 'crashpad', 'grigri', 'scarpette', 'gaston', 'regletta', 'svasa', 'tallone', 'spit', 'tacca', 'pinza', 'placca', 'catena', 'sosta', 'diedro', 'crux', 'strapiombo', 'toprope', 'corda', 'imbrago', 'tallonaggio', 'mantle', 'dyno', 'mono', 'bidito', 'fessura', 'camino', 'sloper', 'gancio', 'boulder', 'lancio', 'blocco', 'rampone', 'campusing', 'ghisa']; tails := ARRAY['del-disagio', 'da-pirla', 'da-pippa', 'del-cazzo', 'di-sto-cazzo', 'della-vergogna', 'dei-disperati', 'da-strapazzo', 'da-divano', 'in-sciopero', 'del-panico', 'del-pollo', 'da-bidone', 'per-finta', 'in-mutande', 'in-agonia', 'da-cesso', 'con-ansia', 'senza-dignita', 'del-fallito', 'fuori-grado', 'sul-divano', 'a-credito', 'di-cartone', 'del-brocco', 'da-cialtroni', 'col-mugugno', 'al-contrario', 'della-sfiga', 'del-coglione', 'di-merda'];
      WHEN 4 THEN heads := ARRAY['re', 'duca', 'conte', 'mago', 'guru', 'profeta', 'barone', 'principe', 'sultano', 'ministro', 'imperatore', 'bidello', 'presidente', 'sindaco', 'capo', 'dio', 'vicere', 'rottame', 'santo', 'martire']; tails := ARRAY['della-ghisa', 'del-mungo', 'del-crux', 'del-panico', 'del-flash', 'del-toprope', 'del-rinvio', 'del-fiasco', 'del-tallonaggio', 'del-divano', 'dello-svaso', 'della-pippa', 'della-placca', 'del-bidito', 'del-topout', 'del-disagio', 'dei-piedini', 'del-polverone', 'della-sosta', 'dei-ramponi', 'delle-tacche', 'del-grigri', 'del-crashpad', 'del-diedro', 'del-campetto', 'del-pacco'];
      WHEN 5 THEN heads := ARRAY['cado', 'mollo', 'piango', 'sghiso', 'urlo', 'tremo', 'cedo', 'bestemmio', 'frigno', 'sclero', 'patisco', 'barcollo', 'fallisco', 'impreco', 'scivolo', 'rutto', 'sbrocco', 'arranco', 'straparlo', 'evaporo', 'svengo']; tails := ARRAY['sul-crux', 'in-sosta', 'nel-diedro', 'sul-blocco', 'alla-base', 'in-placca', 'sul-topout', 'al-rinvio', 'sulla-svasa', 'sul-tetto', 'in-falesia', 'in-parete', 'sulla-cengia', 'al-primo', 'in-aderenza', 'in-traverso', 'nel-camino', 'al-secondo', 'sui-piedi', 'nella-neve', 'sul-sesto'];
      WHEN 6 THEN heads := ARRAY['sbaglio', 'odio', 'temo', 'cerco', 'sogno', 'evito', 'maledico', 'perdo', 'sfido', 'rimpiango', 'scambio', 'divoro', 'nego', 'tradisco', 'dimentico']; tails := ARRAY['il-crux', 'il-flash', 'il-rinvio', 'il-grado', 'la-catena', 'il-topout', 'il-tallone', 'la-placca', 'la-svasa', 'il-bidito', 'le-reglette', 'il-dyno', 'il-friend', 'lo-spit', 'il-riposo', 'il-camino', 'le-scarpette', 'il-tetto', 'la-cengia', 'il-grigri'];
    END CASE;
    FOREACH head IN ARRAY heads LOOP
      FOREACH tail IN ARRAY tails LOOP
        candidate := head || '-' || tail;
        IF char_length(candidate) > 24 THEN CONTINUE; END IF;
        INSERT INTO public.profiles(id,username) VALUES (NEW.id,candidate)
        ON CONFLICT DO NOTHING;
        IF FOUND THEN RETURN NEW; END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  RAISE EXCEPTION 'No available Cima Becco battle name';
END;
$fn$;
REVOKE ALL ON FUNCTION app_private.create_profile_for_new_user() FROM PUBLIC,anon,authenticated;
