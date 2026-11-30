import { DATA_BASE, loadDataset } from './venues';
import { routePresentationCategory } from './routeClassification';
import { ferrataRouteNarrative } from './ferrataRouteNarrative';

/** Indicizzazione di sole tracce già presenti nell'archivio Sentieri, mai nuove ferrate G2. */
export interface FerrataRouteListing {
  routeSlug:string;
  name:string;
  sourceType:'curated_route';
  status:'derived_unreviewed';
  kind:'ferrata'|'attrezzato';
  classificationEvidence:'catalogued'|'inferred';
  seoIndexable:false;
  position:{lat:number;lng:number;role:'point_on_source_route_not_ferrata_entry'};
  narrative:string;
  factsUsed:{
    distanceM:number|null;
    gainM:number|null;
    viaFerrataScale:string|null;
    caiDifficulty:string|null;
    trailRef:string|null;
  };
}

function validate(input:unknown):FerrataRouteListing[]{
  const doc=input as {releaseChannel?:string;count?:number;entities?:unknown[]};
  if(doc?.releaseChannel!=='FERRATA_ROUTE_CATALOG_DERIVED_V1'||!Array.isArray(doc.entities)||
    doc.count!==doc.entities.length)throw Error('Indice ferrate da tracce non valido');
  const seen=new Set<string>();
  for(const item of doc.entities){
    const row=item as FerrataRouteListing;
    if(!row||!row.routeSlug||!row.name||seen.has(row.routeSlug)||
      row.status!=='derived_unreviewed'||row.sourceType!=='curated_route'||
      row.seoIndexable!==false||!['ferrata','attrezzato'].includes(row.kind)||
      !['catalogued','inferred'].includes(row.classificationEvidence)||
      !Number.isFinite(row.position?.lat)||!Number.isFinite(row.position?.lng)||
      row.position?.role!=='point_on_source_route_not_ferrata_entry'||
      typeof row.narrative!=='string'||!row.factsUsed)throw Error('Riga indice ferrate non valida');
    seen.add(row.routeSlug);
  }
  return doc.entities as FerrataRouteListing[];
}
let cached:Promise<FerrataRouteListing[]>|null=null;
/** Fallback sul piccolo archivio base soltanto in dev o se la build derivata manca. */
export function loadFerrataRouteCatalogue():Promise<FerrataRouteListing[]> {
  cached ??=fetch(DATA_BASE+'/atlas/ferrata-route-catalog-v1.json')
    .then(async response=>{
      if(!response.ok)throw Error('Manifest delle ferrate non distribuito');
      return validate(await response.json());
    })
    .catch(async()=>{
      const data=await loadDataset();
      return data.routes.filter(r=>r.source==='curated'&&r.coordinates?.length&&
        ['ferrata','attrezzato'].includes(routePresentationCategory(r).kind))
        .map(r=>{
          const c=routePresentationCategory(r);
          const midpoint=r.coordinates[Math.floor(r.coordinates.length/2)];
          return {
            routeSlug:r.slug,name:r.name,sourceType:'curated_route' as const,
            status:'derived_unreviewed' as const,kind:c.kind as 'ferrata'|'attrezzato',
            classificationEvidence:c.evidence==='catalogued'?'catalogued' as const:'inferred' as const,
            seoIndexable:false as const,
            position:{lat:midpoint[1],lng:midpoint[0],role:'point_on_source_route_not_ferrata_entry' as const},
            narrative:ferrataRouteNarrative(r),
            factsUsed:{distanceM:r.distanceM,gainM:r.elevationAvailable===false?null:r.gainM,
              viaFerrataScale:r.viaFerrataScale||null,caiDifficulty:r.caiDifficulty||null,
              trailRef:r.trailRef||null},
          };
        });
    })
    .catch(e=>{cached=null;throw e;});
  return cached;
}
