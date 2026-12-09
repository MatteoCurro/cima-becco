import {useEffect,useMemo,useState} from 'react';
import {AtlasV2MediaPanel} from './AtlasV2MediaPanel';
import {ClimbingContributionPanel} from './ClimbingContributionPanel';
import {ClimbingPhotoTopos} from './ClimbingPhotoTopos';
import {genericEditorialHref} from '../lib/canonicalAtlasCms';
import {editorialAdminHref} from '../lib/editorialNavigation';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {readClimbingScope,readDatabaseTopos} from '../lib/atlasV2Workspace';
import {AtlasIcon} from './AtlasIcon';
import {DraftCreateForm} from './AtlasV2DraftCreateForm';
import {draftHref,uuidFromAtlasId} from '../lib/atlasV2Drafts';
import type {ApprovedTopoCatalog} from '../lib/climbingPhotoTopos';
import {useAuthUser} from '../lib/auth';
import {atlasV2PreviewReadOnly,atlasV2PrivateWriteEnabled,type Candidate} from '../lib/atlasV2Cms';
export function AtlasV2ClimbingEditor({candidate}:{candidate:Candidate}){
 const user=useAuthUser();
 const [catalog,setCatalog]=useState<CuratedClimbingRow[]|null>(null),[topos,setTopos]=useState<ApprovedTopoCatalog|null>(null);
 const [error,setError]=useState(''),[photoError,setPhotoError]=useState(''),[picking,setPicking]=useState(false);
 const [filter,setFilter]=useState(''),[page,setPage]=useState(0);
 const [point,setPoint]=useState<{lat:number;lng:number}|null>(null);
 useEffect(()=>{const abort=new AbortController();setCatalog(null);setError('');setPhotoError('');void readClimbingScope(candidate.entity_id,abort.signal).then(c=>{if(!abort.signal.aborted)setCatalog(c)}).catch(()=>{if(!abort.signal.aborted)setError('Gerarchia falesia non disponibile dal database.');});void readDatabaseTopos(abort.signal).then(t=>{if(!abort.signal.aborted)setTopos(t)}).catch(()=>{if(!abort.signal.aborted)setPhotoError('Fotografie topo di fonte non disponibili.');});return()=>abort.abort();},[candidate.entity_id]);
 const scope=useMemo(()=>{
 if(!catalog)return null;
 const byId=new Map(catalog.map(r=>[r.id,r]));
 const selected=byId.get(candidate.atlas_id);if(!selected)return null;
 let site=selected;const seen=new Set<string>();
 while(site.parentId&&!seen.has(site.id)){seen.add(site.id);const parent=byId.get(site.parentId);if(!parent)break;site=parent;}
 const children=new Map<string,CuratedClimbingRow[]>();for(const row of catalog){if(row.parentId){const list=children.get(row.parentId)??[];list.push(row);children.set(row.parentId,list);}}
 const root=selected.kind==='route'?(byId.get(selected.parentId??'')??selected):selected;
 const stack=[root],visited=new Set<string>(),routes:CuratedClimbingRow[]=[],sectors:CuratedClimbingRow[]=[];
 while(stack.length){const row=stack.pop()!;if(visited.has(row.id))continue;visited.add(row.id);if(row.kind==='route')routes.push(row);else {if(row.kind!=='site')sectors.push(row);stack.push(...(children.get(row.id)??[]));}}
 return {selected,site,routes,sectors,byId,children};
 },[catalog,candidate.atlas_id]);
 if(error)return <p role="alert">{error}</p>;if(!catalog)return <p role="status">Caricamento catalogo falesie…</p>;if(!scope)return <p>Identità non trovata nella gerarchia canonica del database.</p>;
 const {selected,site,routes,byId,children}=scope;const sitePoint=site.point?{lat:site.point.lat,lng:site.point.lon}:null;
 const href=(row:CuratedClimbingRow)=>uuidFromAtlasId(row.id)?draftHref(uuidFromAtlasId(row.id)!):genericEditorialHref({kind:row.kind==='site'?'climbing_crag':row.kind==='route'?'climbing_route':'climbing_sector',id:row.id})+'&anteprima=v2#falesia';
 const parent=selected.kind==='route'?(byId.get(selected.parentId??'')??site):selected;
 const direct=children.get(parent.id)??[];
 const visible=direct.filter(r=>(r.name+' '+(r.gradeReported??'')).toLocaleLowerCase('it-IT').includes(filter.toLocaleLowerCase('it-IT')));
 return <section aria-label="Editor falesie e topo">
 <p>Gerarchia caricata dal database. Seleziona un settore per consultare le sue vie, senza scorrere tutte le vie della falesia.</p>
 <nav aria-label="Gerarchia falesia"><a href={href(site)}>{site.name}</a>{selected.parentId&&byId.get(selected.parentId)&&selected.parentId!==site.id&&<> / <a href={href(byId.get(selected.parentId)!)}>{byId.get(selected.parentId)!.name}</a></>}{selected.id!==site.id&&<> / {selected.name}</>}</nav>
 <h3>{parent.name} · {direct.filter(r=>r.kind!=='route').length} settori · {direct.filter(r=>r.kind==='route').length} vie dirette</h3>
 {atlasV2PrivateWriteEnabled(candidate)&&selected.kind!=='route'&&<DraftCreateForm parent={candidate.entity_id} kinds={['climbing_sector','climbing_route']} onCreated={r=>window.location.assign(draftHref(r.entity_id))}/>}
 <label>Cerca settore o via per nome / grado<input value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}/></label>
 <ul className="cb-editorial-catalog__list">{visible.slice(page*30,page*30+30).map(row=><li key={row.id}><AtlasIcon name={row.kind==='route'?'route':'mountain'} size={18}/> <a href={href(row)}>{row.name}</a> <small>{row.kind==='route'?row.gradeReported??'Grado non disponibile':'Settore'}{row.parentId&&byId.get(row.parentId)?' · '+byId.get(row.parentId)!.name:''}</small></li>)}</ul>
 {visible.length>30&&<nav className="cb-editorial-workspace__bar" aria-label="Paginazione settori e vie"><button className="btn btn-light" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Precedenti</button><span>{page+1} / {Math.ceil(visible.length/30)}</span><button className="btn btn-light" disabled={(page+1)*30>=visible.length} onClick={()=>setPage(n=>n+1)}>Successive</button></nav>}
 {sitePoint&&<AlpineAtlasMap places={[]} kind="borgo" selectedPoint={{...sitePoint,name:site.name,icon:'mountain'}} naturalPoints={point?[{slug:'cms-draft-coordinate',name:'Punto scelto',lat:point.lat,lng:point.lng,subtype:'draft'}]:[]} onCoordinatePick={picking?newPoint=>{setPoint(newPoint);setPicking(false);}:undefined} caption="Posizione della falesia" height="420px"/>}
 {!atlasV2PreviewReadOnly()&&<ClimbingContributionPanel selected={selected} sitePoint={sitePoint} mapPicked={point} duplicateSubjects={catalog.map(r=>({...r,point:r.point?{lat:r.point.lat,lng:r.point.lon}:null}))} onPickModeChange={sitePoint?setPicking:undefined} onSignIn={()=>setError('Sessione non disponibile: accedi nuovamente.')}/>}
 {photoError&&<p role="status">{photoError}</p>}
 <ClimbingPhotoTopos catalog={topos} routeIds={routes.map(r=>r.id)} availableRoutes={routes} userId={user?.id??null} onSignIn={atlasV2PreviewReadOnly()?undefined:()=>setError('Sessione non disponibile: accedi nuovamente.')}/>
 <AtlasV2MediaPanel candidate={candidate} routes={selected.kind==='route'?[selected]:routes}/>
 {!atlasV2PreviewReadOnly()&&<p><a className="btn btn-light" href={editorialAdminHref()+'?vista=moderazione'}>Apri moderazione proposte</a></p>}
 </section>;
}
