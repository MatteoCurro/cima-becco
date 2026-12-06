import { saveFile } from '../lib/dom';
import { useSavedPlaces, useSavedRoutes } from '../lib/saved';
import { nameFromSlug, useSavedDetails } from '../lib/savedDetails';
import { ArchiveIcon, DownloadIcon } from './icons';

/** Settings › Your data: what can be taken out, and how the open archive works. */
export function SettingsData() {
  const routes = useSavedRoutes();
  const places = useSavedPlaces();
  const details = useSavedDetails(routes, places);
  const empty = routes.size + places.size === 0;

  const download = () => {
    const list = {
      exportedAt: new Date().toISOString(),
      routes: [...routes].map((slug) => ({ slug, name: details.routes.get(slug)?.name ?? nameFromSlug(slug) })),
      places: [...places].map((slug) => ({ slug, name: details.places.get(slug)?.name ?? nameFromSlug(slug) })),
    };
    saveFile(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }), 'cimabecco-salvati.json');
  };

  return (
    <>
      <section className="ac-card" aria-labelledby="ac-saved-export">
        <h3 id="ac-saved-export">I tuoi salvati</h3>
        <p className="ac-help">
          {empty ? 'Non hai ancora salvato percorsi o luoghi.' : `Esporta ${routes.size} ${routes.size === 1 ? 'percorso' : 'percorsi'} e ${places.size} ${places.size === 1 ? 'luogo' : 'luoghi'} in formato JSON.`}
        </p>
        <button type="button" className="ac-btn soft" disabled={empty || !details.ready} onClick={download}>
          <DownloadIcon size={16} /> Scarica i tuoi salvati
        </button>
      </section>
      <section className="ac-note-card">
        <ArchiveIcon />
        <p>Le liste salvate restano private, salvo pubblicazione esplicita. Prima di chiudere l’account, esporta i dati che vuoi conservare.</p>
      </section>
    </>
  );
}
