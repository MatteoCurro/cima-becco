import {useEffect,useState} from 'react';
import {AtlasV2ReleaseHistory} from './AtlasV2ReleaseHistory';
import {draftPage,draftTarget,draftHref,kindLabel,type DraftKind,type DraftRow} from '../lib/atlasV2Drafts';
import type {RevisionTarget} from '../lib/editorialCms';
import {Editor} from './OrganizationEditorialCms';
import {AtlasIcon} from './AtlasIcon';
const roots:DraftKind[]=['climbing_crag','person','first_ascent','summit','lake','pass','settlement','municipality','refuge','bivouac','trail','ferrata','trekking'];
import {DraftCreateForm} from './AtlasV2DraftCreateForm';
export function AtlasV2DraftWorkspace(){
 const selected=new URLSearchParams(window.location.search).get('bozza');
 const [target,setTarget]=useState<RevisionTarget|null>(null),[term,setTerm]=useState(''),[page,setPage]=useState(0),[list,setList]=useState<{total:number;rows:DraftRow[]}|null>(null),[error,setError]=useState('');
 useEffect(()=>{const abort=new AbortController();setError('');if(selected){void draftTarget(selected,abort.signal).then(t=>{if(!abort.signal.aborted)setTarget(t)}).catch(e=>{if(!abort.signal.aborted)setError(String(e.message))});}else{setList(null);void draftPage(term,page,abort.signal).then(r=>{if(!abort.signal.aborted)setList(r)}).catch(e=>{if(!abort.signal.aborted)setError(String(e.message))});}return()=>abort.abort()},[selected,term,page]);
 if(error)return <><p role="alert">{error}</p><a href={draftHref()} className="btn btn-light">Torna alle bozze</a></>;
 if(selected)return target?<Editor key={target.atlas_id} target={target} titleInShell={false} close={()=>window.location.assign(draftHref())}/>:<p role="status">Apertura bozza…</p>;
 return <section><AtlasV2ReleaseHistory/><p>Nuove identità canoniche, ancora private. Da una falesia puoi aggiungere settori e vie. Collega gli eventi storici a persone, cime e vie già censite.</p><DraftCreateForm kinds={roots} onCreated={r=>window.location.assign(draftHref(r.entity_id))}/><div className="cb-editorial-catalog__metrics"><div><small>Bozze canoniche private</small><strong>{list?.total??'—'}</strong></div></div><label>Cerca nome o tipo<input type="search" maxLength={100} value={term} onChange={e=>{setTerm(e.target.value);setPage(0)}}/></label>
 {list?<><ul className="cb-editorial-catalog__list">{list.rows.map(r=><li key={r.entity_id}><div className="cb-editorial-catalog__identity"><AtlasIcon name={r.kind==='climbing_route'?'route':'mountain'} size={20}/><div><strong>{r.display_name}</strong><small>{kindLabel(r.kind)} · Bozza privata</small></div></div><a className="btn btn-light" href={draftHref(r.entity_id)}>Apri editor</a></li>)}</ul>{!list.rows.length&&<p>Nessuna bozza.</p>}<nav className="cb-editorial-workspace__bar"><button className="btn btn-light" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Precedente</button><span>{page+1}/{Math.max(1,Math.ceil(list.total/30))}</span><button className="btn btn-light" disabled={(page+1)*30>=list.total} onClick={()=>setPage(n=>n+1)}>Successiva</button></nav></>:<p role="status">Caricamento…</p>}</section>;
}
