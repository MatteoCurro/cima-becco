/** Strict public G1 allowlist. Never ingest legacy G0 / source-only JSON in the browser. */
export type CuratedClimbingFactName =
  'lengthReportedM'|'boltsCountReported'|'pitchesReported'|
  'rockTypeReported'|'boltingTypeReported'|
  'orientationReported'|'accessReported';
export type CuratedFactProvenance = {
  sourceProvider:'cragguide'|'osm'|'openbeta'|'local_guide'|'falesia_it'|'cimabecco';
  sourceUrl:string;
  sourceEntityId:string;
  method:string;
  corroboratingUrls?:string[];
  /** Optional documented revision of the field's underlying source. */
  observedAt?:string;
  sourceLicense?:string;
};
export type CuratedClimbingKind = 'site'|'sector'|'subsector'|'route';
export type CuratedClimbingRow = {
  id:string;kind:CuratedClimbingKind;name:string;parentId:string|null;
  sourceProvider:'cragguide'|'cimabecco';sourceUrl:string;sourceOnly:false;
  permalinkName?:string;
  point?:{lat:number;lon:number;method:string;role:string;coordinateSourceKey?:string};
  gradeReported?:string|null;gradeSystemReported?:string|null;
  lengthReportedM?:number;boltsCountReported?:number;pitchesReported?:number;
  rockTypeReported?:string;boltingTypeReported?:string;
  orientationReported?:string;accessReported?:string;
  factProvenance?:Partial<Record<CuratedClimbingFactName,CuratedFactProvenance>>;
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
    'sourceOnly','point','gradeReported','gradeSystemReported',
    'lengthReportedM','boltsCountReported','pitchesReported',
    'rockTypeReported','boltingTypeReported','orientationReported','accessReported',
    'factProvenance','permalinkName']);
  const types=new Set<CuratedClimbingKind>(['site','sector','subsector','route']);
  for(const row of d.records){
    const manual=typeof row?.id==='string'&&/^cimabecco:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.id);
    const validSource=manual?row.sourceProvider==='cimabecco'&&row.sourceUrl==='https://www.cimabecco.it/fonti-e-crediti/':typeof row?.id==='string'&&row.id.startsWith('cragguide:')&&row.sourceProvider==='cragguide'&&typeof row.sourceUrl==='string'&&row.sourceUrl.startsWith('https://crag.guide/crags/');
    if(!row||typeof row!=='object'||Object.keys(row).some(k=>!allowed.has(k))||
       !validSource||
       byId.has(row.id)||!types.has(row.kind)||
       typeof row.name!=='string'||row.name.trim().length<2||
       row.sourceOnly!==false||
       (row.permalinkName!==undefined&&(manual||typeof row.permalinkName!=='string'||row.permalinkName.trim().length<2||row.permalinkName.length>300))){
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
    // Technical facts are never accepted without independently stored
    // provider + source page. A missing count is NOT the number zero.
    const facts:CuratedClimbingFactName[]=[
      'lengthReportedM','boltsCountReported','pitchesReported',
      'rockTypeReported','boltingTypeReported',
      'orientationReported','accessReported'];
    const present=facts.filter(f=>row[f]!==undefined&&row[f]!==null);
    const provenance=row.factProvenance??{};
    if(Object.keys(provenance).length!==present.length||
       present.some(field=>!provenance[field])||
       Object.keys(provenance).some(field=>!facts.includes(field as CuratedClimbingFactName))){
      throw Error('Provenienza dei dati tecnici non verificata');
    }
    for(const name of present){
      const ref=provenance[name];
      if(!ref||!['cragguide','osm','openbeta','local_guide','falesia_it','cimabecco'].includes(ref.sourceProvider)||
         typeof ref.sourceUrl!=='string'||!ref.sourceUrl.startsWith('https://')||
         typeof ref.sourceEntityId!=='string'||!ref.sourceEntityId||
         typeof ref.method!=='string'||!ref.method||
         (ref.sourceProvider==='cimabecco'&&(ref.sourceUrl!=='https://www.cimabecco.it/fonti-e-crediti/'||ref.sourceEntityId!==row.id||ref.method!=='editorial_admin_revision'))||
         Object.keys(ref).some(k=>!['sourceProvider','sourceUrl','sourceEntityId','method','corroboratingUrls','observedAt','sourceLicense'].includes(k))||
         (ref.observedAt!==undefined&&
           (typeof ref.observedAt!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(ref.observedAt)))||
         (ref.sourceLicense!==undefined&&
           (typeof ref.sourceLicense!=='string'||ref.sourceLicense.length<3||
             ref.sourceLicense.length>80))||
         (ref.corroboratingUrls!==undefined&&(!Array.isArray(ref.corroboratingUrls)||
           !ref.corroboratingUrls.every(url=>typeof url==='string'&&url.startsWith('https://'))))){
        throw Error('Fonte tecnica mancante o impropria');
      }
    }
    if(row.kind==='route'){
      if(row.rockTypeReported!==undefined||row.boltingTypeReported!==undefined)
        throw Error('Geologia e tipo chiodatura non ereditati sulla via');
    }else if(row.lengthReportedM!==undefined||row.boltsCountReported!==undefined||
             row.pitchesReported!==undefined){
      throw Error('Dati individuali non validi per falesia/settore');
    }
    if(row.lengthReportedM!==undefined&&(!Number.isInteger(row.lengthReportedM)||
      row.lengthReportedM<2||row.lengthReportedM>2000))throw Error('Lunghezza via impropria');
    if(row.boltsCountReported!==undefined&&(!Number.isInteger(row.boltsCountReported)||
      row.boltsCountReported<0||row.boltsCountReported>200))throw Error('Spit non validi');
    if(row.pitchesReported!==undefined&&(!Number.isInteger(row.pitchesReported)||
      row.pitchesReported<1||row.pitchesReported>80))throw Error('Tiri non validi');
    for(const label of [row.rockTypeReported,row.boltingTypeReported,
       row.orientationReported,row.accessReported]){
      if(label!==undefined&&(typeof label!=='string'||label.length<2||
        label.length>(label===row.accessReported?180:80)))
        throw Error('Etichetta tecnica impropria');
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
