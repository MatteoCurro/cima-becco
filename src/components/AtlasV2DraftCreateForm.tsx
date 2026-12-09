import {useState} from 'react';
import {createDraft,kindLabel,type DraftKind,type DraftRow} from '../lib/atlasV2Drafts';
import {AtlasIcon} from './AtlasIcon';
export function DraftCreateForm({kinds,parent=null,onCreated}:{kinds:readonly DraftKind[];parent?:string|null;onCreated:(row:DraftRow)=>void}){
 const [kind,setKind]=useState<DraftKind>(kinds[0]??'person'),[name,setName]=useState(''),[note,setNote]=useState(''),[lat,setLat]=useState(''),[lon,setLon]=useState(''),[grade,setGrade]=useState(''),[pending,setPending]=useState(false),[error,setError]=useState('');
 const pointAllowed=kind!=='person'&&kind!=='first_ascent'&&kind!=='climbing_route';
 async function submit(){if(pending)return;setError('');setPending(true);try{
 const row=await createDraft({kind,name:name.trim(),parent,note:note.trim(),lat:pointAllowed&&lat!==''?Number(lat):null,lon:pointAllowed&&lon!==''?Number(lon):null,grade:kind==='climbing_route'&&grade.trim()?grade.trim():null});onCreated(row);
 }catch(e){setError(e instanceof Error?e.message:'Creazione non riuscita');}finally{setPending(false)}}
 return <details><summary><AtlasIcon name="target" size={18}/> <strong>Aggiungi {parent?'settore o via':'nuova scheda privata'}</strong></summary><form className="cb-editorial-catalog__form" onSubmit={e=>{e.preventDefault();void submit()}}>
 <div className="cb-org-admin__cols"><label>Tipo<select value={kind} onChange={e=>setKind(e.target.value as DraftKind)}>{kinds.map(k=><option key={k} value={k}>{kindLabel(k)}</option>)}</select></label><label>Nome<input required maxLength={280} value={name} onChange={e=>setName(e.target.value)}/></label>
 {pointAllowed&&<><label>Latitudine (facoltativa)<input type="number" step="any" min={35} max={49} value={lat} onChange={e=>setLat(e.target.value)}/></label><label>Longitudine (facoltativa)<input type="number" step="any" min={5} max={19} value={lon} onChange={e=>setLon(e.target.value)}/></label></>}
 {kind==='climbing_route'&&<label>Grado riportato<input maxLength={30} value={grade} onChange={e=>setGrade(e.target.value)}/></label>}</div>
 <label>Fonte o motivazione<textarea required minLength={10} maxLength={1200} value={note} onChange={e=>setNote(e.target.value)} rows={3}/></label>
 <p>Identità unica nel database. Nessuna pubblicazione automatica; le nuove schede di percorsi restano private finché non è stata associata e verificata una traccia.</p>
 {error&&<p role="alert">{error}</p>}<button className="btn btn-accent" disabled={pending||name.trim().length===0||note.trim().length<10||(pointAllowed&&(lat==='')!==(lon===''))}>{pending?'Creazione…':'Crea bozza'}</button></form></details>;
}
