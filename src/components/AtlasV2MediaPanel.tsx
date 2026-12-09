import {useEffect,useMemo,useState} from 'react';
import {supabase} from '../lib/api';
import {useAuthUser} from '../lib/auth';
import {validatePhotoTopoV2,type PhotoTopoDraftV2} from '../lib/climbingTopoV2';
import type {MyTopoDraftVersion,MyTopoRevision} from '../lib/climbingUserActivity';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {atlasV2PrivateWriteEnabled,type Candidate} from '../lib/atlasV2Cms';
import {ClimbingTopoEditorV2,type TopoPersistence} from './ClimbingTopoEditorV2';
import {AtlasV2SourceMedia} from './AtlasV2SourceMedia';
const bucket='atlas-media-private';
type Photo={asset_id:string;storage_key:string;sha256:string;role:string;metadata:{original_name:string;author:string;license:string;caption:string;publication_state?:string}};
type Item=Photo&{url:string};
const extensions:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
function persistence(assetId:string):TopoPersistence{
 const read=async(route:string|null)=>{const {data,error}=await supabase.rpc('cima_atlas_v2_topo_list',{p_asset:assetId,p_route:route});if(error)throw error;return (data??[]) as {revision:number;document:unknown;created_at:string}[];};
 return {load:async()=>new Map<string,MyTopoDraftVersion>((await read(null)).map(r=>{const doc=validatePhotoTopoV2(r.document);return [doc.routeId,{document:doc,revision:r.revision,reviewStatus:'pending_review'}]})),
 save:async(doc:PhotoTopoDraftV2,expected:number)=>{const {data,error}=await supabase.rpc('cima_atlas_v2_topo_save',{p_asset:assetId,p_doc:validatePhotoTopoV2(doc),p_expected:expected});if(error)throw Error('Salvataggio non riuscito: verifica associazione o revisione concorrente.');return Number(data);},
 history:async(route)=> (await read(route)).map((r):MyTopoRevision=>({revision:r.revision,document:validatePhotoTopoV2(r.document),createdAt:r.created_at}))};
}
export function AtlasV2MediaPanel({candidate,routes=[]}:{candidate:Candidate;routes?:readonly CuratedClimbingRow[]}){
 const user=useAuthUser();
 const [items,setItems]=useState<Item[]|null>(null),[refresh,setRefresh]=useState(0);
 const [file,setFile]=useState<File|null>(null),[author,setAuthor]=useState(''),[license,setLicense]=useState(''),[caption,setCaption]=useState(''),[role,setRole]=useState(routes.length?'topo':'gallery');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[editing,setEditing]=useState<Item|null>(null);
 const adapter=useMemo(()=>editing?persistence(editing.asset_id):undefined,[editing?.asset_id]);
 useEffect(()=>{let active=true;void (async()=>{try{const {data,error}=await supabase.rpc('cima_atlas_v2_photo_list',{p_entity:candidate.entity_id});if(error)throw error;
 const next=await Promise.all(((data??[]) as Photo[]).map(async p=>{const {data}=await supabase.storage.from(bucket).createSignedUrl(p.storage_key,3600);return {...p,url:data?.signedUrl??''};}));if(active)setItems(next);
 }catch{if(active)setError('Archivio foto non disponibile.');}})();return()=>{active=false;};},[candidate.entity_id,refresh]);
 async function withdraw(p:Photo){
 if(busy||!atlasV2PrivateWriteEnabled(candidate)||!window.confirm('Ritira questa foto dalla prossima pubblicazione? L’originale resta archiviato.'))return;
 setBusy(true);setError('');try{const {data,error}=await supabase.rpc('cima_atlas_v2_withdraw_photo',{p_entity:candidate.entity_id,p_asset:p.asset_id,p_role:p.role});if(error||!data)throw Error('Foto non ritirata');setMessage('Foto ritirata dalla prossima versione.');setRefresh(n=>n+1);}catch{setError('Ritiro non riuscito.');}finally{setBusy(false);}
 }
 async function upload(){if(!atlasV2PrivateWriteEnabled(candidate)||!file||busy)return;setBusy(true);setError('');setMessage('');try{
 const ext=extensions[file.type];if(!ext||file.size<1||file.size>8388608)throw Error('Seleziona JPEG, PNG o WebP fino a 8 MiB.');
 const bytes=await file.arrayBuffer();const head=new Uint8Array(bytes.slice(0,12));
 const valid=ext==='jpg'?head[0]===255&&head[1]===216&&head[2]===255:ext==='png'?head[0]===137&&head[1]===80&&head[2]===78&&head[3]===71:head[0]===82&&head[1]===73&&head[2]===70&&head[3]===70&&head[8]===87&&head[9]===69&&head[10]===66&&head[11]===80;
 if(!valid)throw Error('Il contenuto non corrisponde al formato immagine.');
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
 const key='photos/sha256/'+sha+'.'+ext;
 const result=await supabase.storage.from(bucket).upload(key,file,{contentType:file.type,upsert:false});
 const {error}=await supabase.rpc('cima_atlas_v2_photo_register',{p_entity:candidate.entity_id,p_hash:sha,p_mime:file.type,p_size:file.size,p_name:file.name,p_author:author.trim(),p_license:license,p_caption:caption,p_role:role});
 if(error)throw Error(result.error?'Upload o associazione non riusciti.':'Foto archiviata ma non associata: riprova con lo stesso file.');
 setFile(null);setCaption('');setMessage('Foto associata alla scheda candidata. Nessuna pubblicazione automatica.');setRefresh(n=>n+1);
 }catch(e){setError(e instanceof Error?e.message:'Caricamento non riuscito.');}finally{setBusy(false);}}
 if(!!atlasV2PrivateWriteEnabled(candidate)&&editing&&adapter&&user)return <ClimbingTopoEditorV2 key={editing.asset_id} photo={{commonsFile:'atlas-'+editing.asset_id,media:{author:editing.metadata.author,license:editing.metadata.license,licenseUrl:'',sourcePageUrl:'',reviewedAt:editing.sha256},routes:[]}} routes={routes} userId={user.id} imageUrl={editing.url} persistence={adapter} onDone={()=>setEditing(null)}/>;
 return <section aria-label="Foto caricate nell’atlante">
 <AtlasV2SourceMedia payload={candidate.payload}/>
 <h3>Foto e immagini proprie</h3><p>Originali nell’archivio privato; associazioni nel database. Nessuna pubblicazione prima della verifica di diritti, metadati e integrità.</p>
 {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {items===null?<p role="status">Caricamento…</p>:<div className="cb-photo-topo-photo-picker">{items.map(p=><article key={p.asset_id+':'+p.role}>{p.url?<img src={p.url} alt={p.metadata.caption||p.metadata.original_name} loading="lazy"/>:<p>Anteprima non disponibile</p>}<strong>{p.metadata.original_name}</strong><small>{p.role} · {p.metadata.author} · {p.metadata.license}</small>{p.metadata.publication_state==='withdrawn'?<small>Ritirata</small>:<button type="button" className="btn btn-light" disabled={busy||!atlasV2PrivateWriteEnabled(candidate)} onClick={()=>void withdraw(p)}>Ritira foto</button>}{p.metadata.publication_state!=='withdrawn'&&p.role==='topo'&&routes.length>0&&p.url&&<button type="button" className="btn btn-light" disabled={!atlasV2PrivateWriteEnabled(candidate)} onClick={()=>setEditing(p)}>Disegna vie sulla foto</button>}</article>)}</div>}
 {!!atlasV2PrivateWriteEnabled(candidate)&&<form className="cb-editorial-catalog__filters" onSubmit={e=>{e.preventDefault();void upload();}}> 
 <label>Immagine originale<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
 <label>Autore<input value={author} maxLength={200} required onChange={e=>setAuthor(e.target.value)}/></label>
 <label>Diritti<select required value={license} onChange={e=>setLicense(e.target.value)}><option value="">Seleziona</option><option value="own-authorized">Foto propria / autorizzazione documentata</option><option>CC0-1.0</option><option>CC-BY-4.0</option><option>CC-BY-SA-4.0</option></select></label>
 <label>Uso<select value={role} onChange={e=>setRole(e.target.value)}><option value="gallery">Galleria</option><option value="cover">Copertina candidata</option>{routes.length>0&&<option value="topo">Foto topo</option>}</select></label>
 <label>Didascalia<input value={caption} maxLength={600} onChange={e=>setCaption(e.target.value)}/></label>
 <button className="btn btn-accent" disabled={!atlasV2PrivateWriteEnabled(candidate)||busy||!file||!author.trim()||!license}>{busy?'Caricamento…':'Carica e associa'}</button>
 </form>}{!atlasV2PrivateWriteEnabled(candidate)&&<p>Caricamento e disegno sono disabilitati in questa anteprima.</p>}</section>;
}
