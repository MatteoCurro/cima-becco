import { useEffect, useState } from 'react';
import { AlpineAtlasMap } from './AlpineAtlasMap';
import { loadPublicFavoritePreview } from '../lib/publicFavoritePreview';
import type { AlpinePlace } from '../lib/alpinePlaces';
import type { Route } from '../types';

const NO_PLACES: AlpinePlace[] = [];
export default function AtlasRoutePreview({ slug }: { slug: string }) {
  const [result, setResult] = useState<{ slug: string; route: Route | null } | null>(null);
  useEffect(() => {
    let active = true;
    void loadPublicFavoritePreview(slug).then(route => { if (active) setResult({ slug, route }); });
    return () => { active = false; };
  }, [slug]);
  if (result?.slug !== slug) return <div className="cbv1-profile__map-state" role="status">Caricamento della mappa…</div>;
  if (!result.route) return <div className="cbv1-profile__map-state">Anteprima cartografica non disponibile. La scheda del percorso resta consultabile.</div>;
  return <AlpineAtlasMap places={NO_PLACES} kind="borgo" routes={[result.route]}
    caption={result.route.name} height="100%" presentation="detail" />;
}
