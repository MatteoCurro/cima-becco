import {useEffect,useMemo,useState} from 'react';
import {AtlasV2MediaPanel} from './AtlasV2MediaPanel';
import {ClimbingContributionPanel} from './ClimbingContributionPanel';
import {ClimbingPhotoTopos} from './ClimbingPhotoTopos';
import {ClimbingModerationPanel} from './ClimbingModerationPanel';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {loadCuratedClimbing,type CuratedClimbingCatalog,type CuratedClimbingRow} from '../lib/climbingCurated';
import {loadApprovedTopos,type ApprovedTopoCatalog} from '../lib/climbingPhotoTopos';
import {useAuthUser} from '../lib/auth';
import type {Candidate} from '../lib/atlasV2Cms';
export function AtlasV2ClimbingEditor({candidate}:{candidate:Candidate}){
 const user=useAuthUser();
 const [catalog,setCatalog]=useState<CuratedClimbingCatalog|null>(null),[topos,setTopos]=useState<ApprovedTopoCatalog|null>(null);
 const [error,setError]=useState(''),[picking,setPicking]=useState(false);
 const [point,setPoint]=useState<{lat:number;lng:number}|null>(null);
 useEffect(()=>{let active=true;void Promise.all([loadCuratedClimbing(),loadApprovedTopos()]).then(([c,t])=>{if(active){setCatalog(c);setTopos(t);}}).catch(()=>{if(active)setError('Catalogo o fotografie verificate non disponibili.');});return()=>{active=false};},[]);
 const scope=useMemo(()=>{
 if(!catalog)return null;
 const byId=new Map(catalog.records.map(r=>[r.id,r]));
 const selected=byId.get(candidate.atlas_id);if(!selected)return null;
 let site=selected;const seen=new Set<string>();
 while(site.parentId&&!seen.has(site.id)){seen.add(site.id);const parent=byId.get(site.parentId);if(!parent)break;site=parent;}
 const children=new Map<string,CuratedClimbingRow[]>();for(const row of catalog.records){if(row.parentId){const list=children.get(row.parentId)??[];list.push(row);children.set(row.parentId,list);}}
 const root=selected.kind==='route'?(byId.get(selected.parentId??'')??selected):selected;
 const stack=[root],visited=new Set<string>(),routes:CuratedClimbingRow[]=[];
 while(stack.length){const row=stack.pop()!;if(visited.has(row.id))continue;visited.add(row.id);if(row.kind==='route')routes.push(row);else stack.push(...(children.get(row.id)??[]));}
 return {selected,site,routes};
 },[catalog,candidate.atlas_id]);
 if(error)return <p role="alert">{error}</p>;if(!catalog)return <p role="status">Caricamento catalogo falesie…</p>;if(!scope)return <p>Identità non ancora presente nel catalogo G1 verificato. Nessuna associazione automatica.</p>;
 const {selected,site,routes}=scope;const sitePoint=site.point?{lat:site.point.lat,lng:site.point.lon}:null;
 return <section aria-label="Editor falesie e topo">
 <p>Stessi strumenti del dossier pubblico: proposte private, moderazione e disegno delle linee sulle fotografie verificate.</p>
 {sitePoint&&<AlpineAtlasMap places={[]} kind="borgo" selectedPoint={{...sitePoint,name:site.name,icon:'mountain'}} naturalPoints={point?[{slug:'cms-draft-coordinate',name:'Punto scelto',lat:point.lat,lng:point.lng,subtype:'draft'}]:[]} onCoordinatePick={picking?newPoint=>{setPoint(newPoint);setPicking(false);}:undefined} caption="Posizione della falesia" height="420px"/>}
 <ClimbingContributionPanel selected={selected} sitePoint={sitePoint} mapPicked={point} duplicateSubjects={catalog.records.map(r=>({...r,point:r.point?{lat:r.point.lat,lng:r.point.lon}:null}))} onPickModeChange={sitePoint?setPicking:undefined} onSignIn={()=>setError('Sessione non disponibile: accedi nuovamente.')}/>
 <ClimbingPhotoTopos catalog={topos} routeIds={routes.map(r=>r.id)} availableRoutes={routes} userId={user?.id??null} onSignIn={()=>setError('Sessione non disponibile: accedi nuovamente.')}/>
 <AtlasV2MediaPanel candidate={candidate} routes={selected.kind==='route'?[selected]:routes}/>
 <ClimbingModerationPanel enabled={true}/>
 </section>;
}
