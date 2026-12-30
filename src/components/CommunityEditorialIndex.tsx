import {useEffect,useMemo,useState} from 'react';
import {AtlasShell,IndexTemplate,IndexResultRow,V1Brand,V1FloatingNavigation} from '../cimabecco-v1';
import {SUPABASE_CONFIGURED,supabase} from '../lib/api';
import {usePageTitle} from '../lib/pageTitle';

type Kind='course'|'news';
type Session={starts_at:string;ends_at?:string};
type Item={id:string;title:string;organization:string;organizationHref?:string;kind:'cai'|'gym';date:string;description?:string;location?:string;href:string;external:boolean;source:'cai'|'published';start?:string;announcement?:boolean;sessions?:Session[];fee?:number|null;places?:number|null};
type Org={slug:string;displayName:string;courseListings?:Array<{id:string;title:string;sourceUrl:string;startsOn:string}>;boardItems?:Array<{id:string;title:string;sourceUrl:string;category:string;publishedAt?:string;publishedOn?:string}>};
type Row={id:string;kind:'cai'|'gym';slug:string;organization:string;title:string;body:string;published_at:string;location_municipality:string|null;location_name:string|null;fee_minor:number|null;places_available:number|null;sessions:Session[]};
const date=(value:string)=>{const d=new Date(value);return Number.isNaN(d.getTime())?'Data non disponibile':d.toLocaleDateString('it-IT',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Rome'});};
const clean=(value:string)=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('it-IT');
const safeUrl=(url:string)=>{try{return new URL(url).protocol==='https:';}catch{return false;}};
async function staticCai(kind:Kind,signal:AbortSignal):Promise<Item[]>{
 const response=await fetch(import.meta.env.BASE_URL+'data/atlas/cai-organizations-v1.json',{signal});
 if(!response.ok)throw Error('Archivio CAI non disponibile');
 const source=await response.json() as {isPublished:boolean;entities:Org[]};
 if(!source.isPublished||!Array.isArray(source.entities))return [];
 const rows:Item[]=[];
 for(const org of source.entities){
  if(!org.displayName)continue;
  if(kind==='course')for(const c of org.courseListings??[]){
   if(c.title&&safeUrl(c.sourceUrl)&&/^\d{4}-\d{2}-\d{2}$/.test(c.startsOn))rows.push({id:c.id,title:c.title,organization:org.displayName,kind:'cai',date:c.startsOn+'T12:00:00Z',start:c.startsOn+'T12:00:00Z',href:c.sourceUrl,external:true,source:'cai'});
  }
  if(kind==='course')for(const n of org.boardItems??[]){
   const stamp=n.publishedAt||(n.publishedOn?n.publishedOn+'T12:00:00Z':'');
   if(n.category==='course_announcement'&&n.title&&/\bcors[oi]\b/i.test(n.title)&&stamp&&safeUrl(n.sourceUrl))
    rows.push({id:n.id,title:n.title,organization:org.displayName,kind:'cai',date:stamp,href:n.sourceUrl,external:true,source:'cai',announcement:true});
  }
  if(kind==='news')for(const n of org.boardItems??[]){
   const stamp=n.publishedAt||(n.publishedOn?n.publishedOn+'T12:00:00Z':'');
   if(n.category==='news'&&n.title&&stamp&&safeUrl(n.sourceUrl))rows.push({id:n.id,title:n.title,organization:org.displayName,kind:'cai',date:stamp,href:n.sourceUrl,external:true,source:'cai'});
  }
 }
 return [...new Map(rows.sort((a,b)=>a.date.localeCompare(b.date)).map(row=>[row.organization+'|'+(row.announcement?clean(row.title):row.href),row])).values()];
}
async function published(kind:Kind,signal:AbortSignal):Promise<Item[]>{
 if(!SUPABASE_CONFIGURED||import.meta.env.VITE_ORG_BOARD_PUBLICATION_ENABLED!=='true')return [];
 const all:Row[]=[];let before:string|null=null,id:string|null=null;
 do{
  const {data,error}=await supabase.rpc('cima_org_public_index',{p_type:kind,p_before:before,p_before_id:id,p_limit:100}).abortSignal(signal);
  if(error||!Array.isArray(data))throw Error('Bacheche non disponibili');
  const rows=data as Row[];all.push(...rows);
  if(rows.length<100)break;
  before=rows.at(-1)!.published_at;id=rows.at(-1)!.id;
 }while(!signal.aborted);
 return all.filter(r=>r.title&&r.id&&r.slug&&r.organization).map(r=>({id:'published:'+r.id,title:r.title,organization:r.organization,organizationHref:import.meta.env.BASE_URL+(r.kind==='gym'?'palestre/':'sezioni-cai/')+encodeURIComponent(r.slug)+'/',kind:r.kind,date:r.published_at,description:r.body,location:[r.location_name,r.location_municipality].filter(Boolean).join(' · '),start:r.sessions?.[0]?.starts_at,sessions:r.sessions,fee:r.fee_minor,places:r.places_available,href:import.meta.env.BASE_URL+(kind==='course'?'corsi/':'news/')+'?contenuto='+encodeURIComponent(r.id),external:false,source:'published'}));
}
export function CommunityEditorialIndex({kind}:{kind:Kind}){
 const title=kind==='course'?'Corsi':'News';usePageTitle(title);
 const [items,setItems]=useState<Item[]>([]),[query,setQuery]=useState(''),[organizer,setOrganizer]=useState('all'),[selected,setSelected]=useState<Item|null>(null),[limit,setLimit]=useState(24),[status,setStatus]=useState('Caricamento…');
 const contentId=new URLSearchParams(window.location.search).get('contenuto');
 const detail=contentId?items.find(item=>item.id==='published:'+contentId):undefined;
 useEffect(()=>{const abort=new AbortController();setItems([]);setSelected(null);setStatus('Caricamento…');
  void Promise.allSettled([staticCai(kind,abort.signal),published(kind,abort.signal)]).then(results=>{if(abort.signal.aborted)return;
   setItems(results.flatMap(r=>r.status==='fulfilled'?r.value:[]));
   setStatus(results.some(r=>r.status==='rejected')?'Alcune fonti non sono disponibili: i risultati possono essere incompleti.':'');
  });return()=>abort.abort();},[kind]);
 const filtered=useMemo(()=>items.filter(i=>(organizer==='all'||i.kind===organizer)&&(!query||clean(i.title+' '+i.organization+' '+(i.location??'')).includes(clean(query)))).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.title.localeCompare(b.title,'it')),[items,query,organizer]);
 useEffect(()=>{
  if(!contentId)return;
  const canonical=document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const previous=canonical?.href;
  const robots=document.createElement('meta');robots.name='robots';robots.content=detail?'index,follow':'noindex,follow';if(detail||status!=='Caricamento…')document.head.appendChild(robots);
  const description=document.querySelector<HTMLMetaElement>('meta[name="description"]');const previousDescription=description?.content;
  if(detail){document.title=detail.title+' · '+detail.organization+' · Cima Becco';if(canonical)canonical.href=window.location.origin+window.location.pathname+'?contenuto='+encodeURIComponent(contentId);if(description)description.content=(detail.description??detail.title).slice(0,160);}
  return()=>{robots.remove();if(canonical&&previous)canonical.href=previous;if(description&&previousDescription!==undefined)description.content=previousDescription;};
 },[contentId,detail,status]);
 if(contentId){
  const section=kind==='course'?'corsi':'news';
  return <AtlasShell layout="balanced" brand={<V1Brand/>} floatingNavigation={<V1FloatingNavigation/>} railLabel="Contenuto community" stageLabel="Community Cima Becco" expandStage={false}
   stage={<div className="cbv1-cai__stage cbv1-cai__stage--editorial"><span className="cbv1-cai__stage-eyebrow">COMMUNITY / CIMA BECCO</span><strong>{detail?.organization??title}</strong></div>}>
   <a className="cbv1-dossier__back" href={import.meta.env.BASE_URL+section+'/'}>← Tutti i {kind==='course'?'corsi':'contenuti'}</a>
   {detail?<article className="cbv1-dossier__section"><p className="cbv1-dossier__eyebrow">{kind==='course'?'CORSO':'NEWS'} · <a href={detail.organizationHref}>{detail.organization}</a></p><h1 className="cbv1-dossier__title">{detail.title}</h1>
    <p>Pubblicato il {date(detail.date)}</p><p style={{whiteSpace:'pre-wrap'}}>{detail.description}</p>
    {kind==='course'&&<><h2>Informazioni sul corso</h2>{detail.location&&<p>Luogo: {detail.location}</p>}<p>Prezzo: {detail.fee==null?'non comunicato':new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(detail.fee/100)} · Posti: {detail.places??'non comunicati'}</p>{detail.sessions?.map(session=><p key={session.starts_at}>Sessione: {date(session.starts_at)}{session.ends_at?' – '+date(session.ends_at):''}</p>)}</>}
    <a href={import.meta.env.BASE_URL+section+'/'}>← Tutti i {kind==='course'?'corsi':'contenuti'}</a></article>
    :<p role="status">{status||'Contenuto non disponibile o non più pubblicato.'}</p>}
  </AtlasShell>;
 }
 const filters=<div className="cbv1-filters"><label>CERCA<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(24);}} placeholder="Titolo, organizzazione o luogo"/></label><label>ORGANIZZAZIONE<select value={organizer} onChange={e=>{setOrganizer(e.target.value);setLimit(24);}}><option value="all">Tutte</option><option value="cai">CAI</option><option value="gym">Palestre</option></select></label></div>;
 return <AtlasShell layout="index" brand={<V1Brand/>} floatingNavigation={<V1FloatingNavigation/>} railLabel={'Indice '+title} stageLabel="Anteprima contenuto" expandStage={false}
  stage={<div className="cbv1-cai__stage cbv1-cai__stage--editorial"><span className="cbv1-cai__stage-eyebrow">{selected?selected.organization:'COMMUNITY / CIMA BECCO'}</span><strong>{selected?.title??title.toLocaleUpperCase('it-IT')+'.'}</strong>
   <p>{selected?(selected.description??(selected.start?'Inizio dichiarato: '+date(selected.start)+'. Iscrizioni e programma da riconfermare.':selected.announcement?'Annuncio pubblicato il '+date(selected.date)+'. Data del corso e iscrizioni da verificare sulla fonte.':'Aggiornamento dalla fonte ufficiale.')):'Seleziona un contenuto per consultare i dettagli.'}</p>
   {selected?.source==='published'&&kind==='course'&&<div>{selected.location&&<p>Luogo: {selected.location}</p>}<p>Prezzo: {selected.fee==null?'non comunicato':new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(selected.fee/100)} · Posti: {selected.places??'non comunicati'}</p>{selected.sessions?.map(session=><p key={session.starts_at}>Sessione: {date(session.starts_at)}{session.ends_at?' – '+date(session.ends_at):''}</p>)}</div>}
   {selected&&<a href={selected.href} target={selected.external?'_blank':undefined} rel={selected.external?'noopener noreferrer':undefined}>{selected.external?'Apri la fonte ufficiale':'Apri la bacheca'} ↗</a>}</div>}>
  <IndexTemplate title={title} description={kind==='course'?'Corsi pubblicati da sezioni CAI e palestre, insieme ai corsi CAI acquisiti dalle fonti ufficiali.':'Notizie delle organizzazioni e aggiornamenti dalle fonti CAI.'} filters={filters}
   items={filtered.slice(0,limit)} getKey={i=>i.id} emptyMessage={status||'Nessun risultato per questi filtri.'}
   resultLabel={n=>`${n} di ${filtered.length} risultati`} renderRow={i=><IndexResultRow href={i.source==='published'?i.href:undefined} title={i.title} eyebrow={i.organization+' · '+(i.kind==='gym'?'PALESTRA':'CAI')}
    summary={(i.start?'Inizio: '+date(i.start):i.announcement?'Annuncio: '+date(i.date)+' · inizio da verificare':'Pubblicato: '+date(i.date))+(i.source==='cai'&&kind==='course'?' · iscrizioni da verificare':'')}
    highlighted={selected?.id===i.id} onActivate={i.source==='cai'?()=>setSelected(i):undefined} actionLabel={'Anteprima: '+i.title}/>}/>
  {status&&items.length>0&&<p role="status">{status}</p>}
  {filtered.length>limit&&<button className="cbv1-index__more" onClick={()=>setLimit(n=>n+24)}>Mostra altri risultati ({filtered.length-limit} rimanenti)</button>}
 </AtlasShell>;
}
