import type { FerrataDossier } from '../lib/ferrataRelease';
import atlas from '../data/ferrataPatMappedGpxV1.json';
import { DetailSectionHeading } from './DetailPrimitives';

const DIRECTORY = 'data/ferrata-gpx/pat-trentino-v1/';

/** Only the exact G2 dossier lookup may expose a verified local mapped asset. */
export function FerrataMappedGpx({ entry }: { entry: Pick<FerrataDossier, 'id' | 'slug'> }) {
  const match = atlas.entries.find(x => x.id === entry.id && x.slug === entry.slug);
  if (!match) return null;
  const [year, month, day] = atlas.sourceRevision.split('-');
  return <section className="cb-location-section" aria-label="Allineamento cartografico e GPX">
    <DetailSectionHeading kicker="CARTOGRAFIA / GPX" title="Allineamento cartografico"/>
    <p>Traccia ricavata dalla cartografia provinciale, non una registrazione GPS né il giro completo.
      Avvicinamento e rientro non sono inclusi come tracce separate. Il file non indica dove iniziano o finiscono i cavi e non certifica la percorribilità.</p>
    <p className="cb-location-muted-note">
      <a href={atlas.sourceMetadataUrl}>{atlas.sourceProvider}</a> · codice {match.number} ·
      {' '}revisione <time dateTime={atlas.sourceRevision}>{day}/{month}/{year}</time> ·
      {' '}accuratezza dichiarata {atlas.sourceAccuracyM} m · <a href={atlas.licenseUrl}>CC0 1.0</a>.
    </p>
    <div className="cb-location-actions">
      <a className="cb-location-action-primary" href={import.meta.env.BASE_URL + DIRECTORY + match.filename}
        download={match.filename}>Scarica GPX cartografico</a>
    </div>
  </section>;
}
