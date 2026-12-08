import {useEffect,useMemo,useState} from 'react';
import {AtlasV2MediaPanel} from './AtlasV2MediaPanel';
import {ClimbingContributionPanel} from './ClimbingContributionPanel';
import {ClimbingPhotoTopos} from './ClimbingPhotoTopos';
import {genericEditorialHref} from '../lib/canonicalAtlasCms';
import {editorialAdminHref} from '../lib/editorialNavigation';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {loadCuratedClimbing,type CuratedClimbingCatalog,type CuratedClimbingRow} from '../lib/climbingCurated';
import {loadApprovedTopos,type ApprovedTopoCatalog} from '../lib/climbingPhotoTopos';
import {useAuthUser} from '../lib/auth';
import {atlasV2PreviewReadOnly,type Candidate} from '../lib/atlasV2Cms';
export function AtlasV2ClimbingEditor({candidate}:{candidate:Candidate}){
 const user=useAuthUser();
 const [catalog,setCatalog]=useState<CuratedClimbingCatalog|null>(null),[topos,setTopos]=useState<ApprovedTopoCatalog|null>(null);
 const [error,setError]=useState(''),[photoError,setPhotoError]=useState(''),[picking,setPicking]=useState(false);
 const [filter,setFilter]=useState(''),[page,setPage]=useState(0);
 const [point,setPoint]=useState<{lat:number;lng:number}|null>(null);
 useEffect(()=>{let active=true;void loadCuratedClimbing().then(c=>{if(active)setCatalog(c);}).catch(()=>{if(active)setError('Catalogo falesie non disponibile.');});void loadApprovedTopos().then(t=>{if(active)setTopos(t);}).catch(()=>{if(active)setPhotoError('Fotografie di fonte non disponibili; puoi comunque usare le foto proprie.');});return()=>{active=false};},[]);
 const scope=useMemo(()=>{
 if(!catalog)return null;
 const byId=new Map(catalog.records.map(r=>[r.id,r]));
 const selected=byId.get(candidate.atlas_id);if(!selected)return null;
 let site=selected;const seen=new Set<string>();
 while(site.parentId&&!seen.has(site.id)){seen.add(site.id);const parent=byId.get(site.parentId);if(!parent)break;site=parent;}
 const children=new Map<string,CuratedClimbingRow[]>();for(const row of catalog.records){if(row.parentId){const list=children.get(row.parentId)??[];list.push(row);children.set(row.parentId,list);}}
 const root=selected.kind==='route'?(byId.get(selected.parentId??'')??selected):selected;
 const stack=[root],visited=new Set<string>(),routes:CuratedClimbingRow[]=[],sectors:CuratedClimbingRow[]=[];
 while(stack.length){const row=stack.pop()!;if(visited.has(row.id))continue;visited.add(row.id);if(row.kind==='route')routes.push(row);else {if(row.kind!=='site')sectors.push(row);stack.push(...(children.get(row.id)??[]));}}
 return {selected,site,routes,sectors,byId};
 },[catalog,candidate.atlas_id]);
 if(error)return <p role="alert">{error}</p>;if(!catalog)return <p role="status">Caricamento catalogo falesie…</p>;if(!scope)return <p>Identità non ancora presente nel catalogo G1 verificato. Nessuna associazione automatica.</p>;
 const {selected,site,routes,sectors,byId}=scope;const sitePoint=site.point?{lat:site.point.lat,lng:site.point.lon}:null;
 const href=(row:CuratedClimbingRow)=>genericEditorialHref({kind:row.kind==='site'?'climbing_crag':row.kind==='route'?'climbing_route':'climbing_sector',id:row.id});
 const visible=[...sectors,...routes].filter(r=>(r.name+' '+(r.gradeReported??'')).toLocaleLowerCase('it-IT').includes(filter.toLocaleLowerCase('it-IT')));
 return <section aria-label="Editor falesie e topo">
 <p>Stessi strumenti del dossier pubblico: proposte private e disegno delle linee sulle fotografie verificate.</p>
 <nav aria-label="Gerarchia falesia"><a href={href(site)}>{site.name}</a>{selected.parentId&&byId.get(selected.parentId)&&selected.parentId!==site.id&&<> / <a href={href(byId.get(selected.parentId)!)}>{byId.get(selected.parentId)!.name}</a></>}{selected.id!==site.id&&<> / {selected.name}</>}</nav>
 <h3>{sectors.length} settori · {routes.length} vie</h3>
 <label>Cerca settore o via per nome / grado<input value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}/></label>
 <ul className="cb-editorial-catalog__list">{visible.slice(page*30,page*30+30).map(row=><li key={row.id}><a href={href(row)}>{row.name}</a> <small>{row.kind==='route'?row.gradeReported??'Grado non disponibile':'Settore'}{row.parentId&&byId.get(row.parentId)?' · '+byId.get(row.parentId)!.name:''}</small></li>)}</ul>
 {visible.length>30&&<nav className="cb-editorial-workspace__bar" aria-label="Paginazione settori e vie"><button className="btn btn-light" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Precedenti</button><span>{page+1} / {Math.ceil(visible.length/30)}</span><button className="btn btn-light" disabled={(page+1)*30>=visible.length} onClick={()=>setPage(n=>n+1)}>Successive</button></nav>}
 {sitePoint&&<AlpineAtlasMap places={[]} kind="borgo" selectedPoint={{...sitePoint,name:site.name,icon:'mountain'}} naturalPoints={point?[{slug:'cms-draft-coordinate',name:'Punto scelto',lat:point.lat,lng:point.lng,subtype:'draft'}]:[]} onCoordinatePick={picking?newPoint=>{setPoint(newPoint);setPicking(false);}:undefined} caption="Posizione della falesia" height="420px"/>}
 {!atlasV2PreviewReadOnly()&&<ClimbingContributionPanel selected={selected} sitePoint={sitePoint} mapPicked={point} duplicateSubjects={catalog.records.map(r=>({...r,point:r.point?{lat:r.point.lat,lng:r.point.lon}:null}))} onPickModeChange={sitePoint?setPicking:undefined} onSignIn={()=>setError('Sessione non disponibile: accedi nuovamente.')}/>}
 {photoError&&<p role="status">{photoError}</p>}
 <ClimbingPhotoTopos catalog={topos} routeIds={routes.map(r=>r.id)} availableRoutes={routes} userId={user?.id??null} onSignIn={atlasV2PreviewReadOnly()?undefined:()=>setError('Sessione non disponibile: accedi nuovamente.')}/>
 <AtlasV2MediaPanel candidate={candidate} routes={selected.kind==='route'?[selected]:routes}/>
 {!atlasV2PreviewReadOnly()&&<p><a className="btn btn-light" href={editorialAdminHref()+'?vista=moderazione'}>Apri moderazione proposte</a></p>}
 </section>;
}
