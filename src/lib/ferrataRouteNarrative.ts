import type { Route } from '../types';
import { routePresentationCategory } from './routeClassification';
import { trailArea, trailStopLine } from './routeEditorial';

/** Testo contestualizzato dai soli fatti disponibili: mai inventare attacco, grado o protezioni. */
export function ferrataRouteNarrative(route:Route):string{
  const category=routePresentationCategory(route);
  if(category.kind!=='ferrata'&&category.kind!=='attrezzato')return '';
  const area=trailArea(route);
  const title=route.name.trim()||'Questo itinerario';
  const located=area==='Italia'?'nel territorio italiano':'nell’area '+area;
  const kind=category.kind==='ferrata'?'via ferrata':'itinerario attrezzato';
  const identity=category.evidence==='inferred'?'che i metadati suggeriscono come '+kind+', senza una verifica tecnica definitiva':'catalogato come '+kind;
  const opening=`${title} è un percorso ${identity} ${located}.`;
  const length=Number.isFinite(route.distanceM)&&route.distanceM>0
    ?` La traccia disponibile misura ${(route.distanceM/1000).toLocaleString('it-IT',{maximumFractionDigits:1})} km: non rappresenta necessariamente il solo sviluppo del tratto attrezzato.`:'';
  const gain=route.elevationAvailable!==false&&Number.isFinite(route.gainM)&&route.gainM>0
    ?` Il dislivello positivo riportato per il percorso è di ${Math.round(route.gainM)} m.`:'';
  const grade=route.viaFerrataScale?.trim()
    ?` Il valore tecnico di fonte è ${route.viaFerrataScale.trim()}, senza conversioni tra scale.`
    :route.caiDifficulty
      ?` La classificazione CAI dichiarata è ${route.caiDifficulty}, che da sola non certifica la presenza di una via ferrata.`:'';
  const ref=route.trailRef?.trim()?` Il segnavia registrato è ${route.trailRef.trim()}.`:'';
  const stops=trailStopLine(route);
  const uncertainty=' La cartografia non documenta lo stato di cavi, ancoraggi, accessi o condizioni attuali: verifica le fonti locali prima della salita.';
  return [opening,length,gain,grade,ref,stops?' '+stops:'',uncertainty].join('').replace(/\\s+/g,' ').trim();
}
