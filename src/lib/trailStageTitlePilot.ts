import type { Route } from '../types';
import type { TrekSourceStage } from '../components/AlpineAtlasPage';
import { suggestTrailTitle } from './trailTitleEvidence';
import release from '../data/trailStageTitleReleaseV1.json';

const firstBatch=[
  {slug:'tappa-si-p11',code:'P11',points:818,start:'Rifugio Duca degli Abruzzi',end:'Pietracamela',endLabel:'general-area'},
  {slug:'tappa-si-b04',code:'B04',points:742,start:'Rifugio Lagazuoi',end:'Rifugio Ospitale',endLabel:'public-poi'},
] as const;
const official=(code:string)=>'https://sentieroitalia.cai.it/track/si-'+code.toLowerCase()+'/';
const track=(slug:string)=>'/data/trekking-tracks/sentiero-italia/'+slug+'.json';
// The production build ignores the development environment variable. The\n// committed flag is activated only by a separate release decision.\nconst enabled=()=>import.meta.env.DEV\n  ? import.meta.env.VITE_TRAIL_TITLE_PILOT==='true'\n  : release.version===1&&release.enabled===true;
const fold=(text:string)=>text.normalize('NFD').replace(/\p{Diacritic}/gu,'')
  .toLocaleLowerCase('it-IT').trim().replace(/\s+/gu,' ');

function entry(trekSlug:string,stage:TrekSourceStage){
  if(trekSlug!=='sentiero-italia'||stage.type!=='source_published_stage')return undefined;
  return firstBatch.find(row=>stage.slug===row.slug&&stage.sourceStageId==='SI '+row.code&&
    stage.sourceUrl===official(row.code)&&stage.geometryPath===track(row.slug));
}

export function isDocumentedTitlePilot(trekSlug:string,stage:TrekSourceStage){
  return Boolean(entry(trekSlug,stage));
}

export function previewStageTitle(trekSlug:string,stage:TrekSourceStage,routes:readonly Route[]){
  const row=entry(trekSlug,stage);
  if(!enabled()||!row||routes.length!==1||routes[0].coordinates.length!==row.points)return null;
  const source=official(row.code);
  const suggestion=suggestTrailTitle({
    audience:'atlas',geometry:{scope:'complete',parts:[routes[0].coordinates]},
    documentedShape:{value:'line',sourceId:source},
    places:[
      {sourceId:source+'#from',name:row.start,role:'start',publicLabel:'public-poi',witness:'reconciled'},
      {sourceId:source+'#to',name:row.end,role:'end',publicLabel:row.endLabel,witness:'reconciled'},
    ],
  });
  return suggestion.kind==='linear'?suggestion.title:null;
}

export function findTitlePilotStage(
  trekSlug:string,stages:readonly TrekSourceStage[]|undefined,query:string
){
  const q=fold(query);
  if(!enabled()||trekSlug!=='sentiero-italia'||q.length<3)return undefined;
  const hits=stages?.filter(stage=>{
    const row=entry(trekSlug,stage);
    return row&&([stage.sourceStageId,row.code].some(term=>fold(term)===q)||
      [stage.title,row.start,row.end].some(term=>fold(term).includes(q)));
  });
  // A generic shared query must not pick a stage arbitrarily.
  return hits?.length===1?hits[0]:undefined;
}
