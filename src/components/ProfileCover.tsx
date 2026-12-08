import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/api';
import {moderateImage} from '../lib/moderate';

export const PROFILE_COVER_ENABLED=import.meta.env.VITE_PROFILE_COVER_ENABLED==='true';
const BUCKET='profile-covers';
const MAX=2*1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isProfileCoverPath(ownerId:string,path:unknown):path is string{
  if(!uuid.test(ownerId)||typeof path!=='string')return false;
  const [owner,file,...rest]=path.split('/');
  return !rest.length&&owner===ownerId&&typeof file==='string'&&file.endsWith('.jpg')&&uuid.test(file.slice(0,-4));
}
async function prepareCover(file:File):Promise<Blob>{
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('Scegli JPEG, PNG o WebP fino a 12 MB.');
  const bitmap=await createImageBitmap(file);
  try{
    if(!bitmap.width||!bitmap.height)throw Error('Immagine non valida.');
    const canvas=document.createElement('canvas');canvas.width=1500;canvas.height=500;
    const context=canvas.getContext('2d');if(!context)throw Error('Impossibile elaborare l’immagine.');
    const scale=Math.max(1500/bitmap.width,500/bitmap.height);
    const w=1500/scale,h=500/scale;
    context.fillStyle='#fff';context.fillRect(0,0,1500,500);
    context.drawImage(bitmap,(bitmap.width-w)/2,(bitmap.height-h)/2,w,h,0,0,1500,500);
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Immagine non valida.')),'image/jpeg',.84));
    if(blob.size>MAX)throw Error('Copertina troppo grande.');
    return blob;
  }finally{bitmap.close();}
}
export function ProfileCoverImage({ownerId,path}:{ownerId:string;path:string}){
  const [loaded,setLoaded]=useState<{path:string;url:string}|null>(null);
  useEffect(()=>{
    let active=true;let url:string|undefined;
    if(isProfileCoverPath(ownerId,path))void supabase.storage.from(BUCKET).download(path).then(({data,error})=>{
      if(!active||error||!data||data.type!=='image/jpeg'||data.size>MAX)return;
      url=URL.createObjectURL(data);setLoaded({path,url});
    }).catch(()=>{});
    return()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[ownerId,path]);
  return loaded?.path===path&&isProfileCoverPath(ownerId,path)?<img className="cbv1-profile__cover" src={loaded.url} alt=""/>:null;
}
export function ProfileCoverSettings({ownerId}:{ownerId:string}){
  const [path,setPath]=useState<string|null>(null);
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const lock=useRef(false);
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let active=true;
    async function readCover(){
      try{
        const {data,error}=await supabase.from('cima_public_profiles').select('cover_path').eq('user_id',ownerId).maybeSingle();
        if(!active)return;
        if(error||!data){setMessage('Salva prima il tuo profilo pubblico e riapri le impostazioni.');return;}
        setPath(isProfileCoverPath(ownerId,data.cover_path)?data.cover_path:null);
        setReady(true);
      }catch{if(active)setMessage('Copertina non disponibile.');}
    }
    void readCover();
    return()=>{active=false;};
  },[ownerId]);
  async function change(file?:File){
    if(!ready||lock.current)return;
    lock.current=true;setBusy(true);setMessage('');
    const old=path;let next:string|null=null;
    try{
      if(file){
        const blob=await prepareCover(file);
        // Fail closed on unavailable moderation. Server approval remains a release gate.
        const moderation=await moderateImage(blob);
        if(moderation.verdict!=='ok')throw Error('La verifica della foto non è disponibile o non è stata superata.');
        next=ownerId+'/'+crypto.randomUUID()+'.jpg';
        const upload=await supabase.storage.from(BUCKET).upload(next,blob,{contentType:'image/jpeg',cacheControl:'0',upsert:false});
        if(upload.error)throw Error('Caricamento non riuscito.');
      }
      let update=supabase.from('cima_public_profiles').update({cover_path:next}).eq('user_id',ownerId);
      update=old===null?update.is('cover_path',null):update.eq('cover_path',old);
      const result=await update.select('cover_path').maybeSingle();
      if(result.error||!result.data||result.data.cover_path!==next)throw Error('Aggiornamento non confermato. Riapri le impostazioni.');
      setPath(next);setMessage(next?'Copertina aggiornata.':'Copertina rimossa.');
      // Never delete an old object until the reference update is confirmed.
      if(old)await supabase.storage.from(BUCKET).remove([old]).catch(()=>{});
    }catch(error){setMessage(error instanceof Error?error.message:'Operazione non riuscita.');}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="ac-card" aria-labelledby="account-cover">
    <h3 id="account-cover">Copertina del profilo</h3>
    <p>La foto è visibile soltanto quando il profilo è pubblico. Formato panoramico, 3:1.</p>
    <div className="cb-personal-cover-preview">{path&&<ProfileCoverImage ownerId={ownerId} path={path}/>}</div>
    <div className="ac-actions"><button type="button" className="ac-btn soft" disabled={!ready||busy} onClick={()=>input.current?.click()}>{busy?'Attendi…':'Carica copertina'}</button>
    {path&&<button type="button" className="ac-btn soft" disabled={busy} onClick={()=>void change()}>Rimuovi copertina</button>}</div>
    <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void change(file);}}/>
    {message&&<p role="status">{message}</p>}
  </section>;
}
