import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {itineraryHref} from '../lib/atlasV2ItineraryIntake';
import {draftHref,kindLabel,relationOptions} from '../lib/atlasV2Drafts';
import {AtlasIcon} from './AtlasIcon';
import {genericEditorialHref} from '../lib/canonicalAtlasCms';
import {editorialAdminHref} from '../lib/editorialNavigation';
import {atlasV2PrivateWriteEnabled,type Candidate} from '../lib/atlasV2Cms';
type Target={entity_id:string;kind:string;atlas_id:string;display_name:string;path:string};
type Relation=Target&{relation_type:string;direction:'in'|'out';evidence:unknown};
const labels:Record<string,string>={related_to:'Collegamento',access_via:'Accesso tramite',located_in:'Situato in',serves:'Serve',part_of:'Appartenenza',next_stage:'Tappa successiva',alternative_to:'Variante di',born_in:'Nato a',participant_in:'Ha partecipato a',ascension_of:'Ascensione della cima',ascension_via:'Ascensione lungo la via',first_ascended_by:'Prima ascensione di',opened_by:'Aperta da'};
function href(target:Target){try{
 if(target.kind==='person'||target.kind==='first_ascent')return draftHref(target.entity_id);
 if(target.kind==='itinerary')return itineraryHref(target.entity_id);
 if(target.atlas_id.startsWith('cimabecco:'))return draftHref(target.entity_id);
 if(target.kind==='gym'||target.kind==='cai'||target.kind==='refuge'||target.kind==='bivouac')return editorialAdminHref({kind:target.kind,atlasId:target.atlas_id});
 return genericEditorialHref({kind:target.kind,id:target.atlas_id});
 }catch{return null;}}
export function AtlasV2RelationsEditor({candidate}:{candidate:Candidate}){
 const [page,setPage]=useState(0),[refresh,setRefresh]=useState(0),[total,setTotal]=useState(candidate.relation_count);
 const [rows,setRows]=useState<Relation[]|null>(null);
 const [term,setTerm]=useState(''),[kind,setKind]=useState(''),[type,setType]=useState('related_to'),[direction,setDirection]=useState('out');
 const [results,setResults]=useState<Target[]|null>(null),[selected,setSelected]=useState<Target|null>(null),[note,setNote]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 useEffect(()=>{let active=true;setRows(null);void supabase.rpc('cima_atlas_v2_relation_page',{p_entity:candidate.entity_id,p_offset:page*50}).then(({data,error})=>{
 if(!active)return;if(error){setError('Impossibile leggere le relazioni.');return;}setRows(data.rows);setTotal(data.total);
 });return()=>{active=false;};},[candidate.entity_id,page,refresh]);
 async function search(){setBusy(true);setError('');setSelected(null);setResults(null);try{
 const {data,error}=await supabase.rpc('cima_atlas_v2_relation_search',{p_entity:candidate.entity_id,p_term:term.trim(),p_kind:kind||null});if(error)throw error;setResults(data);
 }catch{setError('Ricerca non disponibile.');}finally{setBusy(false);}}
 async function withdraw(r:Relation){
 if(busy||!atlasV2PrivateWriteEnabled(candidate)||!window.confirm('Ritira questo collegamento dalla prossima pubblicazione?'))return;
 setBusy(true);setError('');try{const {data,error}=await supabase.rpc('cima_atlas_v2_withdraw_relation',{p_from:r.direction==='out'?candidate.entity_id:r.entity_id,p_to:r.direction==='out'?r.entity_id:candidate.entity_id,p_type:r.relation_type});if(error||!data)throw Error('Collegamento non ritirato');setMessage('Collegamento ritirato dalla prossima versione.');setRefresh(n=>n+1);}catch{setError('Ritiro non riuscito.');}finally{setBusy(false);}
 }
 async function add(){if(!atlasV2PrivateWriteEnabled(candidate)||!selected||busy)return;setBusy(true);setError('');setMessage('');try{
 const {data,error}=await supabase.rpc('cima_atlas_v2_relation_add',{p_from:direction==='out'?candidate.entity_id:selected.entity_id,p_to:direction==='out'?selected.entity_id:candidate.entity_id,p_type:type,p_note:note});if(error)throw error;
 setMessage(data?'Collegamento candidato registrato. Non ancora pubblicato.':'Collegamento già presente.');setNote('');setSelected(null);setPage(0);setRefresh(n=>n+1);
 }catch{setError('Collegamento non salvato: verifica tipo, direzione e motivazione.');}finally{setBusy(false);}}
 return <section aria-label="Relazioni dell’atlante">
 <h3>{total} collegamenti canonici</h3><p>Le relazioni sono visibili in entrambe le schede. Le aggiunte restano candidate fino al publisher.</p>
 {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {rows===null?<p role="status">Caricamento…</p>:<><ul className="cb-editorial-catalog__list">{rows.map(r=><li key={r.entity_id+':'+r.relation_type+':'+r.direction}>
 <div><strong>{href(r)?<a href={href(r)!} target="_blank" rel="noopener noreferrer">{r.display_name}</a>:r.display_name}</strong><small> · {kindLabel(r.kind)} · {labels[r.relation_type]??r.relation_type} · {r.direction==='out'?'in uscita':'in ingresso'}</small></div>
 {(r.evidence as {method?:string;publication_state?:string})?.method==='manual_admin_candidate'&&r.relation_type!=='part_of'&&((r.evidence as {publication_state?:string})?.publication_state==='withdrawn'?<small>Ritirato</small>:<button className="btn btn-light" disabled={busy} onClick={()=>void withdraw(r)}>Ritira collegamento</button>)}<details><summary>Provenienza</summary><pre>{JSON.stringify(r.evidence,null,2)}</pre></details></li>)}</ul>
 <nav className="cb-editorial-workspace__bar" aria-label="Paginazione relazioni"><button className="btn btn-light" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Precedenti</button><span>Pagina {page+1} di {Math.max(1,Math.ceil(total/50))}</span><button className="btn btn-light" disabled={(page+1)*50>=total} onClick={()=>setPage(p=>p+1)}>Successive</button></nav></>}
 <h3>Aggiungi collegamento</h3><form className="cb-editorial-catalog__filters" onSubmit={e=>{e.preventDefault();void search();}}><label>Nome o ID<input value={term} maxLength={100} onChange={e=>setTerm(e.target.value)}/></label>
 <label>Tipo di destinazione<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">Tutti</option>{['itinerary','trail','summit','ferrata','refuge','bivouac','municipality','settlement','climbing_crag','climbing_sector','climbing_route','gym','cai','lake','pass','trekking','person','first_ascent'].map(k=><option key={k} value={k}>{kindLabel(k)}</option>)}</select></label>
 <button className="btn btn-light" disabled={busy||term.trim().length<2}>Cerca</button></form>
 {results&&<ul className="cb-editorial-catalog__list">{results.map(r=><li key={r.entity_id}><button className="btn btn-light" disabled={busy} onClick={()=>{setSelected(r);setType('related_to');}} aria-pressed={selected?.entity_id===r.entity_id}><AtlasIcon name={r.kind==='person'?'target':r.kind==='first_ascent'?'mountain':'map-pin'} size={18}/> {r.display_name} · {kindLabel(r.kind)}</button></li>)}{!results.length&&<li>Nessun risultato.</li>}</ul>}
 {selected&&<><p>Destinazione selezionata: <strong>{selected.display_name}</strong></p><label>Relazione<select value={type} onChange={e=>setType(e.target.value)}>{Object.entries(labels).filter(([k])=>relationOptions(direction==='out'?candidate.kind:selected.kind,direction==='out'?selected.kind:candidate.kind).includes(k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Direzione<select value={direction} onChange={e=>{setDirection(e.target.value);setType('related_to')}}><option value="out">Scheda corrente → selezionata</option><option value="in">Selezionata → scheda corrente</option></select></label><label>Fonte o motivazione<textarea value={note} maxLength={1200} onChange={e=>setNote(e.target.value)}/></label><button className="btn btn-accent" disabled={!atlasV2PrivateWriteEnabled(candidate)||busy||note.trim().length<10} onClick={()=>void add()}>Salva collegamento candidato</button></>}
 </section>;
}
