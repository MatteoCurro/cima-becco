-- Legacy person editorial overlays: permit precisely the 36 reconciled
-- public permalinks in legacy_person_catalog.mjs. Extend both allowlists
-- through explicit migrations when another existing dossier is verified.
-- No source-document rights or publication authorizations are changed.
ALTER TABLE cima_atlas_v2_private.release_members
  DROP CONSTRAINT release_members_public_path_check,
  ADD CONSTRAINT release_members_public_path_check CHECK (
    public_path IS NULL
    OR public_path ~ '^/falesie/[a-z0-9-]+(/(vie|settori)/[a-z0-9-]+)?/$'
    OR (public_path ~ '^/cime/[a-z0-9]+(-[a-z0-9]+)*/$'
        AND public_path !~ '^/cime/c2c-[1-9][0-9]*/$')
    OR public_path ~ '^/(sci-alpinismo|vie-alpinistiche|itinerari)/[a-z0-9]+(-[a-z0-9]+)*-c2c-[1-9][0-9]*/$'
    OR (public_path, draft_path) IN (
      ('/alpinisti/costanzo-picco-q1136462/', '/alpinisti/wikidata-q1136462/'),
      ('/alpinisti/hanspeter-eisendle-q1261346/', '/alpinisti/wikidata-q1261346/'),
      ('/alpinisti/renata-rossi-q129652084/', '/alpinisti/wikidata-q129652084/'),
      ('/alpinisti/adamello-collini-q130281908/', '/alpinisti/wikidata-q130281908/'),
      ('/alpinisti/franz-innerkofler-q1447419/', '/alpinisti/wikidata-q1447419/'),
      ('/alpinisti/agostino-da-polenza-q16556836/', '/alpinisti/wikidata-q16556836/'),
      ('/alpinisti/leone-pellicioli-q16572033/', '/alpinisti/wikidata-q16572033/'),
      ('/alpinisti/johann-jakob-innerkofler-q1694891/', '/alpinisti/wikidata-q1694891/'),
      ('/alpinisti/soro-dorotei-q2303470/', '/alpinisti/wikidata-q2303470/'),
      ('/alpinisti/veit-innerkofler-q2512055/', '/alpinisti/wikidata-q2512055/'),
      ('/alpinisti/vinzenz-peristi-q2527302/', '/alpinisti/wikidata-q2527302/'),
      ('/alpinisti/walter-nones-q2545648/', '/alpinisti/wikidata-q2545648/'),
      ('/alpinisti/sepp-larch-q338186/', '/alpinisti/wikidata-q338186/'),
      ('/alpinisti/erich-abram-q3731598/', '/alpinisti/wikidata-q3731598/'),
      ('/alpinisti/luigi-menardi-q3839876/', '/alpinisti/wikidata-q3839876/'),
      ('/alpinisti/marco-alberti-q3845864/', '/alpinisti/wikidata-q3845864/'),
      ('/alpinisti/mario-merelli-q3848806/', '/alpinisti/wikidata-q3848806/'),
      ('/alpinisti/paolo-bellodis-q3893761/', '/alpinisti/wikidata-q3893761/'),
      ('/alpinisti/pietro-siorpaes-q3904266/', '/alpinisti/wikidata-q3904266/'),
      ('/alpinisti/siro-dandrea-q3962053/', '/alpinisti/wikidata-q3962053/'),
      ('/alpinisti/aldo-stella-q4713924/', '/alpinisti/wikidata-q4713924/'),
      ('/alpinisti/angelo-genuin-q4762887/', '/alpinisti/wikidata-q4762887/'),
      ('/alpinisti/daniele-pedrini-q5219294/', '/alpinisti/wikidata-q5219294/'),
      ('/alpinisti/franco-nicolini-q5484587/', '/alpinisti/wikidata-q5484587/'),
      ('/alpinisti/carlo-nembrini-q55281827/', '/alpinisti/wikidata-q55281827/'),
      ('/alpinisti/josef-innerkofler-q55906506/', '/alpinisti/wikidata-q55906506/'),
      ('/alpinisti/christian-innerkofler-q60814974/', '/alpinisti/wikidata-q60814974/'),
      ('/alpinisti/michael-ii-innerkofler-q61197790/', '/alpinisti/wikidata-q61197790/'),
      ('/alpinisti/laura-chiara-besseghini-q6498792/', '/alpinisti/wikidata-q6498792/'),
      ('/alpinisti/lorenzo-holzknecht-q6680737/', '/alpinisti/wikidata-q6680737/'),
      ('/alpinisti/martina-valmassoi-q6777058/', '/alpinisti/wikidata-q6777058/'),
      ('/alpinisti/luca-tomasoni-q81753555/', '/alpinisti/wikidata-q81753555/'),
      ('/alpinisti/hansjorg-lunger-q916220/', '/alpinisti/wikidata-q916220/'),
      ('/alpinisti/leo-demetz-q94801190/', '/alpinisti/wikidata-q94801190/'),
      ('/alpinisti/cristina-castagna-q973665/', '/alpinisti/wikidata-q973665/'),
      ('/alpinisti/josef-innerkofler-q98923683/', '/alpinisti/wikidata-q98923683/')
    )
  );
