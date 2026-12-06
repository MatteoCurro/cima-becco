import type { Route } from '../types';
import type { TrekSourceStage } from '../components/AlpineAtlasPage';
import { suggestTrailTitle } from './trailTitleEvidence';

const official='https://sentieroitalia.cai.it/track/si-p11/';
const track='/data/trekking-tracks/sentiero-italia/tappa-si-p11.json';
const start='Rifugio Duca degli Abruzzi',end='Pietracamela';
const enabled=()=>import.meta.env.DEV&&import.meta.env.VITE_TRAIL_TITLE_PILOT==='true';
const fold=(text:string)=>text.normalize('NFD').replace(/\p{Diacritic}/gu,'')
  .toLocaleLowerCase('it-IT').trim().replace(/\s+/gu,' ');

export function isDocumentedTitlePilot(trekSlug:string,stage:TrekSourceStage){
  return trekSlug==='sentiero-italia'&&stage.slug==='tappa-si-p11'&&
    stage.type==='source_published_stage'&&stage.sourceUrl===official&&stage.geometryPath===track;
}

export function previewStageTitle(trekSlug:string,stage:TrekSourceStage,routes:readonly Route[]){
  if(!enabled()||!isDocumentedTitlePilot(trekSlug,stage)||routes.length!==1||
    routes[0].coordinates.length!==818)return null;
  const suggestion=suggestTrailTitle({
    audience:'atlas',geometry:{scope:'complete',parts:[routes[0].coordinates]},
    documentedShape:{value:'line',sourceId:official},
    places:[
      {sourceId:official+'#from',name:start,role:'start',publicLabel:'public-poi',witness:'reconciled'},
      {sourceId:official+'#to',name:end,role:'end',publicLabel:'general-area',witness:'reconciled'},
    ],
  });
  return suggestion.kind==='linear'?suggestion.title:null;
}

export function findTitlePilotStage(
  trekSlug:string,stages:readonly TrekSourceStage[]|undefined,query:string
){
  const q=fold(query);
  if(!enabled()||trekSlug!=='sentiero-italia'||q.length<3)return undefined;
  return stages?.find(stage=>isDocumentedTitlePilot(trekSlug,stage)&&
    [stage.title,stage.sourceStageId,'P11',start,end].some(term=>fold(term).includes(q)));
}
