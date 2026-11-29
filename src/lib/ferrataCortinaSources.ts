/** Document-only Cortina G0 inventory. NOT atlas ferrata identities or technical routes. */
import identities from '../../data/snapshots/ferrata-cortina-official-article-identities-2026-11-29-g0.json';
import sourceFacts from '../../data/snapshots/ferrata-cortina-official-tour-facts-2026-11-29-g0.json';

export type CortinaSourceKind='named_ferrata_tour_g0'|'equipped_trail_g0'|'composite_tour_g0';
export interface CortinaSourceDocument {
  id:string;slug:string;name:string;sourceUrl:string;sourceName:string;
  kind:'source_document';qualityGate:'G0';seoIndexable:false;
  tourKind:CortinaSourceKind;sourceDifficulty:string;
  durationMin:number|null;gainM:number|null;lossM:number|null;altitudeM:number|null;
  startAsText:string|null;endAsText:string|null;supportPlacesAsText:string|null;
  namedPlaceMentions:{name:string;role:'tour_start'|'tour_end'|'source_named_support_place';atlasIdentityVerified:false;accessVerified:false}[];
  technicalEntryPoint:null;technicalExitPoint:null;technicalFerrataGeometry:null;
  sourceRegionalContext:'Cortina Dolomiti · raccolta ufficiale';geo:null;
  validSourceRecord:true;technicalGradeVerified:false;routingAllowed:false;
}
type RawSource={sourceId:string;sourceUrl:string;sourceName:string;sourceCoarseDifficultyOriginal:string;triage:string};
type RawFacts=(string|number|null)[];
const SLUG=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KINDS=new Set<CortinaSourceKind>(['named_ferrata_tour_g0','equipped_trail_g0','composite_tour_g0']);
const GRADES=new Set(['Ferrata facile','Ferrata intermedia','Ferrata per esperti','Sentiero attrezzato']);
const canonical=(slug:string)=>'https://cortina.dolomiti.org/it/vie-ferrate/'+slug+'/';
const metric=(v:unknown):v is number|null=>v===null||
  (typeof v==='number'&&Number.isSafeInteger(v)&&v>0);
const asPlace=(name:string|null,role:'tour_start'|'tour_end'|'source_named_support_place')=>
  name?{name,role,atlasIdentityVerified:false as const,accessVerified:false as const}:null;

export function verifyCortinaSourceDocs(sources:unknown,facts:unknown):CortinaSourceDocument[]{
  if(!sources||typeof sources!=='object'||!facts||typeof facts!=='object')return [];
  const src=sources as typeof identities;
  const observation=facts as typeof sourceFacts;
  if(src.releaseChannel!=='FERRATA_CORTINA_OFFICIAL_ARTICLE_IDENTITY_SNAPSHOT_G0_V1'||
     src.qualityGate!=='G0'||src.isPublished!==false||src.seoIndexable!==false||
     src.sourceArticleCount!==26||src.sourceNamedFerrataCount!==22||
     observation.releaseChannel!=='FERRATA_CORTINA_OFFICIAL_TOUR_FACTS_G0_V1'||
     observation.qualityGate!=='G0'||!Array.isArray(src.sourceArticles)||
     !Array.isArray(observation.facts)||src.sourceArticles.length!==26||
     observation.facts.length!==26)return [];
  const indexed=new Map<string,RawFacts>();
  for(const row of observation.facts as RawFacts[]){
    if(!Array.isArray(row)||row.length!==8||typeof row[0]!=='string'||
       !SLUG.test(row[0])||indexed.has(row[0])||row.slice(1,5).some(x=>!metric(x))||
       row.slice(5).some(x=>x!==null&&(typeof x!=='string'||x.trim()==='')))return [];
    indexed.set(row[0],row);
  }
  const seenIds=new Set<string>(),seenNames=new Set<string>();
  const out:CortinaSourceDocument[]=[];
  for(const raw of src.sourceArticles as RawSource[]){
    const slug=raw.sourceId?.replace(/^cortina:article:/,'');
    const data=indexed.get(slug);
    if(!data||!SLUG.test(slug)||raw.sourceId!=='cortina:article:'+slug||
       raw.sourceUrl!==canonical(slug)||!KINDS.has(raw.triage as CortinaSourceKind)||
       !GRADES.has(raw.sourceCoarseDifficultyOriginal)||!raw.sourceName||
       seenIds.has(raw.sourceId)||seenNames.has(raw.sourceName))return [];
    const [key,durationMin,gainM,lossM,altitudeM,startAsText,endAsText,supportPlacesAsText]=data;
    if(key!==slug||!metric(durationMin)||!metric(gainM)||!metric(lossM)||
       !metric(altitudeM)||typeof durationMin!=='number'||typeof altitudeM!=='number')return [];
    seenIds.add(raw.sourceId);seenNames.add(raw.sourceName);
    const places:CortinaSourceDocument['namedPlaceMentions']=[];
    const start=asPlace(startAsText as string|null,'tour_start');
    const end=asPlace(endAsText as string|null,'tour_end');
    if(start)places.push(start);
    if(end)places.push(end);
    if(supportPlacesAsText){
      for(const label of String(supportPlacesAsText).split(',')){
        const p=asPlace(label.trim(),'source_named_support_place');
        if(p)places.push(p);
      }
    }
    out.push({
      id:raw.sourceId,slug,name:raw.sourceName,sourceName:raw.sourceName,
      sourceUrl:raw.sourceUrl,kind:'source_document',qualityGate:'G0',
      seoIndexable:false,tourKind:raw.triage as CortinaSourceKind,
      sourceDifficulty:raw.sourceCoarseDifficultyOriginal,
      durationMin:durationMin as number,gainM:gainM as number|null,
      lossM:lossM as number|null,altitudeM:altitudeM as number,
      startAsText:startAsText as string|null,endAsText:endAsText as string|null,
      supportPlacesAsText:supportPlacesAsText as string|null,
      namedPlaceMentions:places,
      sourceRegionalContext:'Cortina Dolomiti · raccolta ufficiale',
      geo:null,technicalEntryPoint:null,technicalExitPoint:null,technicalFerrataGeometry:null,
      validSourceRecord:true,technicalGradeVerified:false,routingAllowed:false,
    });
  }
  if(out.length!==26||out.filter(x=>x.tourKind==='named_ferrata_tour_g0').length!==22||
    out.filter(x=>x.tourKind==='equipped_trail_g0').length!==3||
    out.filter(x=>x.tourKind==='composite_tour_g0').length!==1)return [];
  return out.sort((a,b)=>a.name.localeCompare(b.name,'it'));
}

export const cortinaSourceDocuments=verifyCortinaSourceDocs(identities,sourceFacts);
export function cortinaSourceHref(slug:string){
  return import.meta.env.BASE_URL+'ferrate/fonti/cortina/'+encodeURIComponent(slug)+'/';
}
