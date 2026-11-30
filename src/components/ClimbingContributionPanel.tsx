import {useEffect,useMemo,useState} from 'react';
import {useAuthUser} from '../lib/auth';
import type {CuratedClimbingKind} from '../lib/climbingCurated';
import {CLIMBING_FIELDS,prepareClimbingPatch,readClimbingState,submitClimbingContribution,
  type ClimbingAction} from '../lib/climbingContributions';
import {straightLineKm} from '../lib/nearbyAtlas';
import './climbingContributions.css';

type Point={lat:number;lng:number};
export type ClimbingSubject={id:string;kind:CuratedClimbingKind;name:string;
  parentId:string|null;point?:{lat:number;lon:number}};
type Props={
 selected:ClimbingSubject|null;
 sitePoint?:Point|null;
 mapPicked?:Point|null;
 onPickModeChange?:(picking:boolean)=>void;
 onSignIn:()=>void;
};
type FormMode='edit'|'claim'|'create';
const labels:Record<CuratedClimbingKind,string>={site:'falesia',sector:'settore',subsector:'sottosettore',route:'via'};
const placeholders:Record<string,string>={
 name:'Nome documentato',gradeReported:'Es. 6b+ (senza cambiare scala)',
 rockTypeReported:'Es. calcare, granito, dolomia',boltingTypeReported:'Es. spit inox',
 routeDescription:'Linee, stile, riferimenti utili',approachNotes:'Riferimenti di accesso documentati',
 parkingNotes:'Parcheggio verificato, senza garantire disponibilità',
 topoNotes:'Indica fonte, posizione e dettagli della relazione',
};
const baseValue=(selected:ClimbingSubject|null,key:string)=>{
 if(!selected)return undefined;
 const data=selected as unknown as Record<string,unknown>;
 const value=data[key];
 return typeof value==='string'||typeof value==='number'?String(value):undefined;
};
export function ClimbingContributionPanel({selected,sitePoint=null,mapPicked=null,onPickModeChange,onSignIn}:Props){
 const user=useAuthUser();
 const [open,setOpen]=useState(false);
 const [mode,setMode]=useState<FormMode>(selected?'edit':'create');
 const [createKind,setCreateKind]=useState<CuratedClimbingKind>('site');
 const [draft,setDraft]=useState<Record<string,string>>({});
 const [sourceUrl,setSourceUrl]=useState('');
 const [reason,setReason]=useState('');
 const [version,setVersion]=useState(0);
 const [picking,setPicking]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const kind=mode==='create'?createKind:(selected?.kind??'site');
 const entityId=selected?.id??null;
 const parentForNew=selected?.kind==='route'?selected.parentId:selected?.id??null;
 useEffect(()=>{
   setOpen(false);setMode(selected?'edit':'create');setCreateKind(selected?.kind==='site'?'sector':'site');
   setDraft({});setSourceUrl('');setReason('');setError('');setMessage('');setPicking(false);
   onPickModeChange?.(false);
 },[selected?.id]);
 useEffect(()=>{
   let active=true;
   if(!entityId){setVersion(0);return()=>{active=false;};}
   void readClimbingState(entityId).then(state=>{if(active)setVersion(state?.version??0);})
     .catch(()=>{if(active)setVersion(0);});
   return()=>{active=false;};
 },[entityId]);
 useEffect(()=>{
   if(!mapPicked||!picking)return;
   setDraft(previous=>({...previous,latitude:mapPicked.lat.toFixed(7),
     longitude:mapPicked.lng.toFixed(7),
     coordinateRole:kind==='route'?'route_node_not_necessarily_attack':kind==='site'?'site_reference':'approximate'}));
   setPicking(false);onPickModeChange?.(false);
 },[mapPicked?.lat,mapPicked?.lng,picking,kind]);
 const fields=useMemo(()=>CLIMBING_FIELDS.filter(f=>f.kinds.includes(kind) &&
   !(mode==='claim')), [kind,mode]);
 const modes:FormMode[]=selected
   ?selected.kind==='route'?['edit','claim']:['edit','create']
   :['create'];
 const optionsForCreate:CuratedClimbingKind[]=selected
   ?selected.kind==='site'?['sector','route']:
     selected.kind==='sector'||selected.kind==='subsector'?['subsector','route']:[]
   :['site'];
 function selectMode(next:FormMode){
   if(next==='create'&&!optionsForCreate.length)return;
   setMode(next);setDraft({});setError('');setMessage('');
   setCreateKind(optionsForCreate[0]??'site');
 }
 function patchField(key:string,value:string){
   setDraft(previous=>({...previous,[key]:value}));
 }
 async function submit(){
   if(!user){onSignIn();return;}
   if(busy)return;
   setBusy(true);setError('');setMessage('');
   try{
     if(!sourceUrl.trim()&&reason.trim().length<30)
       throw Error('Aggiungi una fonte HTTPS oppure una spiegazione di almeno 30 caratteri.');
     let patch=mode==='claim'
       ?{claimRole:'route_setter' as const}:prepareClimbingPatch(draft);
     if(mode==='create'){
       if(!patch.name||String(patch.name).length<3)throw Error('Indica il nome del nuovo elemento.');
       if(parentForNew)patch={...patch,parentId:parentForNew};
       if(kind==='site'&&(typeof patch.latitude!=='number'||typeof patch.longitude!=='number'))
         throw Error('Per una nuova falesia serve un punto geografico.');
     }
     if(mode==='edit'&&!Object.keys(patch).length)throw Error('Modifica almeno un campo prima di inviare.');
     const latitude=typeof patch.latitude==='number'?patch.latitude:null;
     const longitude=typeof patch.longitude==='number'?patch.longitude:null;
     if(latitude!==null||longitude!==null){
       if(latitude===null||longitude===null)throw Error('Indica sia latitudine sia longitudine.');
       if(latitude<35||latitude>49||longitude<5||longitude>20)
         throw Error('Coordinate fuori dal territorio coperto da Cima Becco.');
       if(sitePoint&&kind==='route'&&straightLineKm(sitePoint,{lat:latitude,lng:longitude})>3)
         throw Error('Il punto è distante oltre 3 km dalla falesia: controlla la posizione.');
     }
     await submitClimbingContribution({
       entityId:mode==='create'?null:entityId,kind,action:mode as ClimbingAction,patch,
       note:reason.trim(),sourceUrl:sourceUrl.trim()||null,version:mode==='create'?0:version,
     });
     setMessage(mode==='claim'
       ?'Richiesta di attribuzione inviata. Non conferisce privilegi prima della verifica.'
       :'Proposta salvata con storico e in attesa di revisione. Il catalogo pubblico non viene modificato automaticamente.');
     setDraft({});setReason('');setSourceUrl('');
   }catch(e){setError(e instanceof Error?e.message:'Impossibile inviare la proposta.');}
   finally{setBusy(false);}
 }
 return <section className="cb-climb-collaboration" aria-labelledby="cb-climb-collab-heading">
   <div className="cb-climb-collaboration-head">
     <div><small>ATLANTE COLLABORATIVO</small>
       <h2 id="cb-climb-collab-heading">{selected?'Conosci questa '+labels[selected.kind]+'?':'Manca una falesia?'}</h2>
       <p>Correggi i dati, documenta una via o aggiungi una nuova falesia.
         Le proposte sono versionate e revisionate prima di essere pubblicate.</p></div>
     <button type="button" aria-expanded={open} onClick={()=>{
       if(!user){onSignIn();return;}setOpen(value=>!value);
     }}>{open?'Chiudi':'Proponi una modifica'}</button>
   </div>
   {open&&user&&<div className="cb-climb-collaboration-form">
     <div className="cb-climb-collaboration-tabs" role="group" aria-label="Tipo di collaborazione">
       {modes.map(m=><button type="button" key={m} aria-pressed={mode===m}
         onClick={()=>selectMode(m)}>
         {m==='edit'?'Correggi dati':m==='claim'?'Sono il tracciatore':'Aggiungi nuovo'}
       </button>)}
     </div>
     {mode==='create'&&optionsForCreate.length>1&&<label>Tipo di elemento
       <select value={createKind} onChange={event=>{
         setCreateKind(event.target.value as CuratedClimbingKind);setDraft({});
       }}>
         {optionsForCreate.map(x=><option key={x} value={x}>{labels[x]}</option>)}
       </select>
     </label>}
     {mode==='claim'?<p className="cb-climb-collaboration-hint">
       Puoi chiedere di essere riconosciuto come tracciatore/apritore di questa via.
       Allega una prova verificabile: la richiesta non cambia l’attribuzione originale finché
       non viene controllata.</p>:<>
       <p className="cb-climb-collaboration-hint">
         {mode==='edit'?'Compila solo i campi che desideri correggere.':
         'Il nuovo elemento rimane in revisione; nessuna pagina viene creata automaticamente.'}
         {' '}I dati non disponibili restano sconosciuti, mai zero.</p>
       <div className="cb-climb-collaboration-fields">
         {fields.map(field=><label key={field.key}>
           {field.label}
           {field.type==='textarea'
             ?<textarea rows={3} maxLength={1400} value={draft[field.key]??''}
                placeholder={baseValue(selected,field.key)||placeholders[field.key]||''}
                onChange={e=>patchField(field.key,e.target.value)}/>
             :field.type==='select'
               ?<select value={draft[field.key]??''} onChange={e=>patchField(field.key,e.target.value)}>
                 <option value="">— Non modificare —</option>
                 {field.options?.map(opt=><option value={opt} key={opt}>{opt}</option>)}
               </select>
               :<input type={field.type==='number'?'number':'text'}
                 step={field.type==='number'?'1':undefined} maxLength={field.type==='text'?150:undefined}
                 value={draft[field.key]??''}
                 placeholder={baseValue(selected,field.key)||placeholders[field.key]||''}
                 onChange={e=>patchField(field.key,e.target.value)}/>}
         </label>)}
         <label>Latitudine
           <input type="number" step="any" min={35} max={49} value={draft.latitude??''}
             placeholder={selected?.point?.lat.toFixed(6)||'46.00000'}
             onChange={e=>patchField('latitude',e.target.value)}/></label>
         <label>Longitudine
           <input type="number" step="any" min={5} max={20} value={draft.longitude??''}
             placeholder={selected?.point?.lon.toFixed(6)||'12.00000'}
             onChange={e=>patchField('longitude',e.target.value)}/></label>
       </div>
       {onPickModeChange&&<div className="cb-climb-collaboration-map-action">
         <button type="button" aria-pressed={picking}
           onClick={()=>{setPicking(!picking);onPickModeChange(!picking);}}>
           {picking?'Annulla selezione punto':'📍 Scegli posizione sulla mappa'}
         </button>
         {picking&&<span>Clicca sulla mappa a destra per proporre il punto di {labels[kind]}.</span>}
         {(draft.latitude&&draft.longitude)&&<small>
           Punto proposto: {draft.latitude}, {draft.longitude}. Non è ancora verificato.</small>}
       </div>}
     </>}
     <label>Fonte o documento di riferimento (URL HTTPS)
       <input type="url" maxLength={700} value={sourceUrl}
         onChange={e=>setSourceUrl(e.target.value)}
         placeholder="https://..."/></label>
     <label>Motivazione / dettagli e prove
       <textarea value={reason} onChange={e=>setReason(e.target.value)}
         rows={3} maxLength={1600}
         placeholder={mode==='claim'?'Quale via hai aperto, quando, e come possiamo verificarlo?':
           'Spiega il dato corretto e come lo hai verificato.'}/></label>
     <div className="cb-climb-collaboration-footer">
       <small>Serve un account verificato. Ogni proposta è attribuita, revisionata e reversibile.</small>
       <button type="button" disabled={busy} onClick={()=>void submit()}>
         {busy?'Invio…':'Invia proposta per revisione'}
       </button>
     </div>
     {message&&<p role="status" className="cb-climb-collaboration-ok">{message}</p>}
     {error&&<p role="alert" className="cb-climb-collaboration-error">{error}</p>}
   </div>}
 </section>;
}
