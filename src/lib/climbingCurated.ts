/** Strict public G1 allowlist. Never ingest legacy G0 / source-only JSON in the browser. */
export type CuratedClimbingKind = 'site'|'sector'|'subsector'|'route';
export type CuratedClimbingRow = {
  id:string;kind:CuratedClimbingKind;name:string;parentId:string|null;
  sourceProvider:'cragguide';sourceUrl:string;sourceOnly:false;
  point?:{lat:number;lon:number;method:string;role:string;coordinateSourceKey?:string};
  gradeReported?:string|null;gradeSystemReported?:string|null;
};
export type CuratedClimbingCatalog = {
  schema:'cimabecco.climbing-curated-public.v1';
  qualityGate:'G1';publicationEnabled:true;seoIndexable:false;
  individualSeoPagesEnabled:false;
  records:CuratedClimbingRow[];
  counts:Record<string,number>;
  heldForPrivateReviewCount:number;
};
export function parseCuratedClimbing(input:unknown):CuratedClimbingCatalog {
  if(!input||typeof input!=='object')throw Error('Manifest falesie non valido');
  const d=input as Partial<CuratedClimbingCatalog>;
  if(d.schema!=='cimabecco.climbing-curated-public.v1'||
     d.qualityGate!=='G1'||d.publicationEnabled!==true||
     d.seoIndexable!==false||d.individualSeoPagesEnabled!==false||
     !Array.isArray(d.records)||d.records.length===0||
     !d.counts||typeof d.counts!=='object'||
     typeof d.heldForPrivateReviewCount!=='number')throw Error('Catalogo non approvato');
  const byId=new Map<string,CuratedClimbingRow>();
  const allowed=new Set(['id','kind','name','parentId','sourceProvider','sourceUrl',
    'sourceOnly','point','gradeReported','gradeSystemReported']);
  const types=new Set<CuratedClimbingKind>(['site','sector','subsector','route']);
  for(const row of d.records){
    if(!row||typeof row!=='object'||Object.keys(row).some(k=>!allowed.has(k))||
       typeof row.id!=='string'||!row.id.startsWith('cragguide:')||
       byId.has(row.id)||!types.has(row.kind)||
       typeof row.name!=='string'||row.name.trim().length<2||
       row.sourceProvider!=='cragguide'||row.sourceOnly!==false||
       typeof row.sourceUrl!=='string'||!row.sourceUrl.startsWith('https://crag.guide/crags/')){
      throw Error('Record pubblico non verificato');
    }
    if(row.kind==='route'&&row.point!==undefined)throw Error('Punto via non verificato');
    if(row.kind!=='route'){
      if(!row.point||typeof row.point.lat!=='number'||typeof row.point.lon!=='number'||
         !Number.isFinite(row.point.lat)||!Number.isFinite(row.point.lon)||
         row.point.lat<35||row.point.lat>48||row.point.lon<6||row.point.lon>20)
        throw Error('Coordinate falesia non verificate');
      if(row.point.method==='source_parent_site_reference'&&
         (row.point.role!=='site_reference_not_sector'||!row.point.coordinateSourceKey))
        throw Error('Geolocalizzazione settore impropria');
    }
    byId.set(row.id,row);
  }
  const accepted:Record<CuratedClimbingKind,readonly CuratedClimbingKind[]>={
    site:[],sector:['site'],subsector:['sector','subsector'],route:['site','sector','subsector']};
  const counts:Record<string,number>={};
  for(const row of d.records){
    counts[row.kind]=(counts[row.kind]??0)+1;
    if(row.kind==='site'){
      if(row.parentId!==null)throw Error('Sito con parent inaspettato');
    }else{
      const parent=row.parentId?byId.get(row.parentId):null;
      if(!parent||!accepted[row.kind].includes(parent.kind))throw Error('Parent mancante');
    }
    if(row.point?.method==='source_parent_site_reference'){
      const site=byId.get(row.point.coordinateSourceKey||'');
      if(!site||site.kind!=='site'||!site.point||
         site.point.lat!==row.point.lat||site.point.lon!==row.point.lon)
        throw Error('Riferimento sito fittizio');
      let parent=row.parentId;const seen=new Set<string>();
      while(parent&&parent!==site.id&&!seen.has(parent)){
        seen.add(parent);parent=byId.get(parent)?.parentId||null;
      }
      if(parent!==site.id)throw Error('Riferimento sito non antenato');
    }
  }
  if(Object.entries(counts).some(([kind,count])=>d.counts?.[kind]!==count)||
    Object.entries(d.counts).some(([kind,count])=>counts[kind]!==count))
    throw Error('Conteggio catalogo non coerente');
  if(!counts.site||!counts.route)throw Error('Gerarchia incompleta');
  return d as CuratedClimbingCatalog;
}
export async function loadCuratedClimbing():Promise<CuratedClimbingCatalog>{
  const response=await fetch(import.meta.env.BASE_URL+'data/atlas/climbing-curated-public-v1.json');
  if(!response.ok)throw Error('Catalogo curato temporaneamente non disponibile');
  return parseCuratedClimbing(await response.json());
}
