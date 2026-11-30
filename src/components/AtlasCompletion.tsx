import {useEffect,useMemo,useState} from 'react';
import {useAuthUser} from '../lib/auth';
import {COMMUNITY_ACCOUNTS_READY} from '../lib/communityAccess';
import {loadMyAtlasCompletions,loadPublicCompletionCounts,writeAtlasCompletion,
  type AtlasCompletionKind,type PublicCompletionKind} from '../lib/atlasCompletions';
import {AuthModal} from './AuthModal';
import {FaIcon} from './FaIcon';
import './atlasCompletion.css';

export function usePublicCompletionCounts(kind:PublicCompletionKind,ids:readonly string[]){
  const [values,setValues]=useState<Map<string,number>>(new Map());
  const idsKey=ids.join('\u001f');
  useEffect(()=>{
    let active=true;
    setValues(new Map());
    if(!idsKey)return()=>{active=false;};
    void loadPublicCompletionCounts(kind,idsKey.split('\u001f'))
      .then(rows=>{if(active)setValues(rows);})
      .catch(()=>{if(active)setValues(new Map());});
    return()=>{active=false;};
  },[kind,idsKey]);
  return values;
}

/** Never show zero: even an empty public count may mean opt-out. */
export function CompletionPeople({count}:{count:number|undefined}){
  return count&&count>0?<span className="cb-completion-people">
    <FaIcon name="circle-check" size={13}/>
    {count.toLocaleString('it-IT')} {count===1?'persona l’ha completata':'persone l’hanno completata'}
  </span>:null;
}
export function AtlasCompletionButton({kind,entityId,name}:{
  kind:AtlasCompletionKind;entityId:string;name:string;
}){
  const user=useAuthUser();
  const userId=COMMUNITY_ACCOUNTS_READY?user?.id:null;
  const [done,setDone]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [authOpen,setAuthOpen]=useState(false);
  const counts=usePublicCompletionCounts(kind,useMemo(()=>[entityId],[entityId]));
  useEffect(()=>{
    let active=true;
    setDone(false);setError(null);
    if(userId)void loadMyAtlasCompletions(userId)
      .then(rows=>{if(active)setDone(rows.some(row=>row.entity_kind===kind&&row.entity_id===entityId));})
      .catch(()=>{if(active)setError('Impossibile leggere i tuoi completamenti.');});
    return()=>{active=false;};
  },[userId,kind,entityId]);
  const toggle=async()=>{
    if(!userId){setAuthOpen(true);return;}
    if(busy)return;
    const next=!done;setBusy(true);setError(null);
    try{await writeAtlasCompletion(userId,kind,entityId,next);setDone(next);}
    catch{setError('Impossibile salvare la spunta.');}
    finally{setBusy(false);}
  };
  return <div className="cb-completion-actions">
    <button className={'cb-climb-tick'+(done?' is-done':'')} type="button"
      title={!userId?'Accedi per registrare il completamento':done?'Rimuovi il completamento':'Segna come fatto'}
      aria-label={done?'Rimuovi '+name+' dalle attività fatte':'Segna '+name+' come fatto'}
      aria-pressed={Boolean(userId&&done)} disabled={busy} onClick={()=>{void toggle();}}>
      <FaIcon name="circle-check" size={16}/> {busy?'Salvataggio…':done?'Fatto':'L’ho fatto'}
    </button>
    <CompletionPeople count={counts.get(entityId)}/>
    {error&&<small role="alert">{error}</small>}
    {authOpen&&<AuthModal onClose={()=>setAuthOpen(false)}/>}
  </div>;
}
