import { AtlasIcon } from './AtlasIcon';
import {useEffect,useRef,useState} from 'react';
import {SUPABASE_CONFIGURED,supabase} from '../lib/api';
import {useAuthUser,type AuthUser} from '../lib/auth';
import {useSavedRoutes} from '../lib/saved';
import {publicProfileHref} from '../lib/accountNavigation';

export function PublicProfileSettings(){
  const user=useAuthUser();
  return user&&SUPABASE_CONFIGURED?<ProfileVisibility key={user.id+':'+user.username} user={user}/>:null;
}

function ProfileVisibility({user}:{user:AuthUser}){
  const saved=useSavedRoutes();
  const [bio,setBio]=useState('');
  const [visible,setVisible]=useState(false);
  const [published,setPublished]=useState<{visible:boolean;handle:string}|null>(null);
  const [showSaved,setShowSaved]=useState(false);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let active=true;
    void supabase.from('cima_public_profiles').select('display_name,bio,is_public,show_saved_routes')
      .eq('user_id',user.id).maybeSingle()
      .then(({data,error})=>{
        if(!active)return;
        if(error){setMessage('Database dei profili pubblici non ancora configurato.');return;}
        if(data){
          setBio(data.bio||'');
          setVisible(Boolean(data.is_public));
          setShowSaved(Boolean(data.is_public&&data.show_saved_routes));
          setPublished({visible:Boolean(data.is_public),handle:data.display_name});
        }
        // Un profilo assente non viene mai presentato come già pubblico.
        setReady(true);
      });
    return()=>{active=false;};
  },[user.id,user.username]);

  async function save(){
    if(!ready||lock.current)return;
    lock.current=true;setBusy(true);setMessage('');
    let profileSaved=false;
    try{
      const {error}=await supabase.from('cima_public_profiles').upsert({
        user_id:user.id,display_name:user.username,bio:bio.trim().slice(0,600),
        // Hide the existing saved list before rebuilding it, so a failed refresh cannot expose stale entries.
        is_public:visible,show_saved_routes:false,updated_at:new Date().toISOString(),
      },{onConflict:'user_id'});
      if(error)throw error;
      profileSaved=true;
      setPublished({visible,handle:user.username});
      if(!visible)setShowSaved(false);
      // Dati pubblici esplicitamente scelti, mai leggere/esporre la tabella privata saved_items.
      const {error:delError}=await supabase.from('cima_public_saved_routes').delete().eq('user_id',user.id);
      if(delError)throw delError;
      if(visible&&showSaved){
        const slugs=[...saved].filter(slug=>/^[a-z0-9-]{1,160}$/.test(slug)).slice(0,200);
        if(slugs.length){
          const {error:addError}=await supabase.from('cima_public_saved_routes').insert(
            slugs.map(slug=>({user_id:user.id,route_slug:slug}))
          );
          if(addError)throw addError;
        }
        const {data:confirmed,error:shareError}=await supabase.from('cima_public_profiles')
          .update({show_saved_routes:true}).eq('user_id',user.id).eq('is_public',true)
          .select('show_saved_routes').maybeSingle();
        if(shareError||confirmed?.show_saved_routes!==true)throw Error('Condivisione non confermata');
      }
      setMessage(visible?'Preferenze salvate. Il profilo è pubblico.':'Preferenze salvate. Il profilo è privato.');
    }catch{
      setMessage(profileSaved?'Visibilità e biografia salvate. La condivisione dei preferiti non è stata confermata: riprova.':'Non è stato possibile salvare visibilità e biografia. Riprova.');
    }finally{lock.current=false;setBusy(false);}
  }

  return <section className="ac-card cb-personal-visibility" aria-labelledby="account-visibility">
    <h3 id="account-visibility">Visibilità del profilo</h3>
    <p>Chi visita il profilo pubblico vede nickname, biografia e i contributi pubblici approvati. Diario, spunte e GPX privati non sono visibili. I percorsi salvati si condividono a parte, se vuoi.</p>
    {ready&&<p><strong>Stato attuale:</strong> {published?.visible?'Pubblico':published?'Privato':'Non pubblicato'}.
      {visible!==Boolean(published?.visible)&&' Salva per applicare la modifica.'}</p>}
    <label className="ac-label">Due parole su di te<textarea disabled={!ready||busy} className="ac-input" rows={3} maxLength={600} value={bio} onChange={e=>setBio(e.target.value)} placeholder="Cime, rifugi, gambe in sciopero…"/></label>
    <label className="cb-profile-check"><input type="checkbox" checked={visible} disabled={!ready||busy} onChange={e=>setVisible(e.target.checked)}/> Profilo visibile a tutti (disattiva per renderlo privato)</label>
    <label className="cb-profile-check"><input type="checkbox" checked={showSaved} onChange={e=>setShowSaved(e.target.checked)} disabled={!ready||busy||!visible}/> Rendi pubblici anche i miei {saved.size} percorsi salvati</label>
    <div className="ac-actions"><button className="ac-btn ink" type="button" disabled={!ready||busy} onClick={()=>void save()}>{busy?'Salvataggio…':'Salva visibilità e biografia'}</button>
      {ready&&published?.visible&&publicProfileHref(published.handle)&&<a className="ac-btn soft" href={publicProfileHref(published.handle)??undefined}>Apri il profilo pubblico <AtlasIcon name="arrow-up-right" size={14}/></a>}</div>
    {message&&<p role="status">{message}</p>}
  </section>;
}
