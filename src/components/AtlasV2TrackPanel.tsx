import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import type {Candidate} from '../lib/atlasV2Cms';
import {atlasV2PrivateWriteEnabled} from '../lib/atlasV2Cms';
import {parseGpx} from '../lib/gpx';
import {ElevationProfile} from './ElevationProfile';
import type {RoutePoint} from '../types';
type Track={revision:number;author:string|null;license:string|null;caption:string|null;created_at:string;storage_key:string|null;sha256:string|null;bytes:number|null};
function checkedPoints(xml:string):RoutePoint[]{
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('GPX con dichiarazioni XML non consentite');
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 const root=doc.documentElement;
 if(root.localName!=='gpx'||doc.querySelector('parsererror'))throw Error('GPX non valido');
 const trk=[...root.children].filter(n=>n.localName==='trk'),rte=[...root.children].filter(n=>n.localName==='rte');
 if(trk.length?rte.length||trk.length!==1||[...trk[0].children].filter(n=>n.localName==='trkseg').length!==1:rte.length!==1)throw Error('È necessaria una traccia continua, senza unire segmenti separati.');
 const nodes=[...root.getElementsByTagNameNS('*',trk.length?'trkpt':'rtept')];
 if(nodes.length<2||nodes.length>250000||nodes.some(n=>!n.getAttribute('lat')?.trim()||!n.getAttribute('lon')?.trim()||!Number.isFinite(Number(n.getAttribute('lat')))||!Number.isFinite(Number(n.getAttribute('lon')))||Number(n.getAttribute('lat'))<35||Number(n.getAttribute('lat'))>49||Number(n.getAttribute('lon'))<5||Number(n.getAttribute('lon'))>20))throw Error('Coordinate o numero di punti non validi');
 const p=parseGpx(xml).points;
 if(p.length!==nodes.length)throw Error('Punti GPX non leggibili');return p;
}
export function AtlasV2TrackPanel({candidate}:{candidate:Candidate}){
 const [rows,setRows]=useState<Track[]|null>(null),[file,setFile]=useState<File|null>(null),[author,setAuthor]=useState(''),[license,setLicense]=useState(''),[caption,setCaption]=useState(''),[points,setPoints]=useState<RoutePoint[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const applicable=['trail','ferrata','trekking','itinerary'].includes(candidate.kind);
 async function reload(){const {data,error}=await supabase.rpc('cima_atlas_v2_track_history',{p_entity:candidate.entity_id});if(error)setError('Cronologia GPX non disponibile');else setRows(data as Track[]);}
 useEffect(()=>{if(applicable)void reload()},[candidate.entity_id,applicable]);
 const enabled=atlasV2PrivateWriteEnabled(candidate);
 async function save(){
  if(!enabled||!file||!rows||busy)return;setBusy(true);setError('');try{
   if(file.size<100||file.size>8388608)throw Error('GPX fino a 8 MiB');
   const bytes=await file.arrayBuffer();const parsed=checkedPoints(new TextDecoder().decode(bytes));setPoints(parsed);
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
   const key='editorial-gpx/sha256/'+hash+'.gpx';
   await supabase.storage.from('atlas-tracks-private').upload(key,file,{contentType:'application/gpx+xml',upsert:false});
   const {error}=await supabase.rpc('cima_atlas_v2_track_register',{p_entity:candidate.entity_id,p_expected:rows[0]?.revision??0,p_hash:hash,p_bytes:file.size,p_author:author.trim(),p_license:license,p_caption:caption});
   if(error)throw Error(error.code==='PT409'?'Traccia cambiata: ricarica.':'Archiviazione GPX non confermata');
   setFile(null);await reload();
  }catch(e){setError(e instanceof Error?e.message:'GPX non salvato');}finally{setBusy(false);}
 }
 async function restore(revision:number){
  if(!enabled||busy||!rows||!window.confirm('Ripristinare questa traccia in una nuova revisione?'))return;
  setBusy(true);setError('');try{const {error}=await supabase.rpc('cima_atlas_v2_track_restore',{p_entity:candidate.entity_id,p_expected:rows[0]?.revision??0,p_revision:revision});if(error)throw Error('Ripristino non confermato');setPoints(null);await reload();}catch(e){setError(e instanceof Error?e.message:'Ripristino non riuscito');}finally{setBusy(false);}
 }
 async function show(row:Track,download=false){
  if(!row.storage_key||!row.sha256)return;setBusy(true);setError('');try{
   const {data,error}=await supabase.storage.from('atlas-tracks-private').download(row.storage_key);if(error||!data)throw Error('GPX non disponibile');
   const bytes=await data.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
   if(hash!==row.sha256||bytes.byteLength!==row.bytes)throw Error('Checksum GPX non corrispondente');
   setPoints(checkedPoints(new TextDecoder().decode(bytes)));
   if(download){const a=document.createElement('a'),url=URL.createObjectURL(data);a.href=url;a.download='traccia-revisione-'+row.revision+'.gpx';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }catch(e){setError(e instanceof Error?e.message:'GPX non disponibile');}finally{setBusy(false);}
 }
 if(!applicable)return null;
 return <section aria-label="Revisioni della traccia GPX"><h3>Traccia GPX editoriale</h3><p>Gli originali restano nell’archivio privato; nessuna semplificazione, nessuna cancellazione dello storico. La traccia viene verificata prima della pubblicazione.</p>
 {(candidate.kind!=='trail'||candidate.publication_state==='draft')&&<p>La pubblicazione della nuova geometria per questa tipologia non è ancora abilitata.</p>}{error&&<p role="alert">{error}</p>}
 {points&&<><p>{points.length.toLocaleString('it-IT')} punti originali</p><ElevationProfile points={points} height={145}/></>}
 {rows===null?<p role="status">Caricamento…</p>:<><p>Traccia attuale: {rows[0]?.storage_key?'revisione '+rows[0].revision:'fonte iniziale'}</p><ul>{rows.map(r=><li key={r.revision}>Rev. {r.revision} · {r.storage_key?r.author+' · '+r.license:'Traccia fonte'} {r.storage_key&&<><button className="btn btn-light" disabled={busy} onClick={()=>void show(r)}>Anteprima</button><button className="btn btn-light" disabled={busy} onClick={()=>void show(r,true)}>Scarica originale</button></>}{r.revision!==rows[0].revision&&<button className="btn btn-light" disabled={!enabled||busy} onClick={()=>void restore(r.revision)}>Ripristina</button>}</li>)}</ul>{rows[0]?.storage_key&&<button className="btn btn-light" disabled={!enabled||busy} onClick={()=>void restore(0)}>Ripristina traccia iniziale</button>}</>}
 {enabled&&<form className="cb-editorial-catalog__filters" onSubmit={e=>{e.preventDefault();void save();}}><label>File GPX<input type="file" accept=".gpx,application/gpx+xml,application/xml" onChange={e=>setFile(e.target.files?.[0]??null)}/></label><label>Autore<input required maxLength={200} value={author} onChange={e=>setAuthor(e.target.value)}/></label><label>Licenza<select required value={license} onChange={e=>setLicense(e.target.value)}><option value="">Seleziona</option><option value="own-authorized">Traccia propria / autorizzata</option><option>CC0-1.0</option><option>CC-BY-4.0</option><option>CC-BY-SA-4.0</option><option>ODbL-1.0</option></select></label><label>Nota pubblica<textarea maxLength={600} value={caption} onChange={e=>setCaption(e.target.value)}/></label><button className="btn btn-accent" disabled={busy||!file||!rows||!author.trim()||!license}>Salva nuova traccia</button></form>}
 </section>;
}
