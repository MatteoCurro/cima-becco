import {lazy,Suspense,useEffect,useMemo,useState,useRef,type ReactNode} from 'react';
import {supabase} from '../lib/api';
import {loadMyAtlasCompletions,loadMyClimbingCompletions,
  setAtlasCountConsent,setClimbingCountConsent,
  type AtlasCompletionRow,type ClimbingCompletionRow} from '../lib/atlasCompletions';
import {loadCuratedClimbing,type CuratedClimbingRow} from '../lib/climbingCurated';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {routeDetailHref} from '../lib/navigation';
import {ferrataHref,loadFerrataDossiers,type FerrataDossier} from '../lib/ferrataRelease';
import {loadReviewedVieferrate,type ReviewedVieferrate} from '../lib/ferrataVieferrateReviewed';
import {loadPublicFavoriteTitles} from '../lib/publicFavoriteTitles';
import {AtlasIcon} from './AtlasIcon';
import {accountActivityLocation,activityKey} from '../lib/accountActivityLocation';
import {useActivitySpotlight} from '../cimabecco-v1/ActivitySpotlight';
const AtlasRoutePreview=lazy(()=>import('./AtlasRoutePreview'));
const AccountActivityMap=lazy(()=>import('./AccountActivityMap'));
const icons={trail:'route',ferrata:'quickdraw',climbing_route:'mountain'} as const;

const fmt=(n:number)=>n.toLocaleString('it-IT');
function unknownTitle(kind:MyTick['kind']){return (kind==='trail'?'Sentiero':kind==='ferrata'?'Ferrata':'Via')+' (titolo non disponibile)';}
type MyTick={kind:'climbing_route'|'trail'|'ferrata';id:string;date:string;public:boolean};
export function AccountCompleted({userId,summaryOnly=false,navigation}:{userId:string;summaryOnly?:boolean;navigation?:ReactNode}){
  const [ticks,setTicks]=useState<MyTick[]>([]);
  const [catalog,setCatalog]=useState<CuratedClimbingRow[]>([]);
  const [official,setOfficial]=useState<FerrataDossier[]>([]);
  const [reviewed,setReviewed]=useState<ReviewedVieferrate[]>([]);
  const lock=useRef(false);
  const [trailNames,setTrailNames]=useState<ReadonlyMap<string,string>>(new Map());
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [expanded,setExpanded]=useState(false);
  const [discipline,setDiscipline]=useState<'all'|MyTick['kind']>('all');
  const [request,setRequest]=useState(0);
  const [privacyError,setPrivacyError]=useState<string|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  const [shared,setShared]=useState<Set<string>|null>(null);
  useEffect(()=>{
    let active=true;setLoading(true);setError(null);
    setShared(null);
    void (async ()=>{
      const {data,error}=await supabase.rpc('cima_my_profile_activity');
      if(active&&!error&&Array.isArray(data))setShared(new Set(data.map((r:{kind:string;entity_id:string})=>r.kind+':'+r.entity_id)));
    })().catch(()=>{});
    void Promise.all([loadMyClimbingCompletions(userId),loadMyAtlasCompletions(userId)])
      .then(([climbs,atlas]:[ClimbingCompletionRow[],AtlasCompletionRow[]])=>{
        if(!active)return;
        setTicks([
          ...climbs.map(r=>({kind:'climbing_route' as const,id:r.route_id,date:r.climbed_at,public:r.count_public})),
          ...atlas.map(r=>({kind:r.entity_kind,id:r.entity_id,date:r.completed_at,public:r.count_public})),
        ].sort((a,b)=>b.date.localeCompare(a.date)));
        if(!summaryOnly){
          // Optional public metadata must not block private activity rendering.
          if(climbs.length)void loadCuratedClimbing().then(data=>{if(active)setCatalog(data.records)}).catch(()=>{});
          void loadPublicFavoriteTitles(atlas.filter(row=>row.entity_kind==='trail').map(row=>row.entity_id))
            .then(titles=>{if(active)setTrailNames(titles)}).catch(()=>{});
          if(atlas.some(row=>row.entity_kind==='ferrata')){
            void loadFerrataDossiers().then(data=>{if(active)setOfficial(data)}).catch(()=>{});
            void loadReviewedVieferrate().then(data=>{if(active)setReviewed(data)}).catch(()=>{});
          }
        }
      }).catch(()=>{if(active)setError('Impossibile caricare il diario dei completamenti.');})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[userId,request,summaryOnly]);
  const names=useMemo(()=>new Map(catalog.map(r=>[r.id,r.name])),[catalog]);
  const links=useMemo(()=>buildClimbingPermalinks(catalog),[catalog]);
  const locations=useMemo(()=>accountActivityLocation(catalog,links,official,reviewed),[catalog,links,official,reviewed]);
  const name=(row:MyTick)=>row.kind==='climbing_route'?names.get(row.id)||unknownTitle(row.kind):
    row.kind==='trail'?trailNames.get(row.id)||unknownTitle(row.kind):locations.ferratas.get(row.id)?.name||unknownTitle(row.kind);
  const summaries=useMemo(()=>({
    climbing_route:ticks.filter(r=>r.kind==='climbing_route').length,
    trail:ticks.filter(r=>r.kind==='trail').length,
    ferrata:ticks.filter(r=>r.kind==='ferrata').length,
  }),[ticks]);
  const url=(r:MyTick):string=>r.kind==='climbing_route'
    ?links.byRecord.get(r.id)?.path||'/falesie/'
    :r.kind==='ferrata'?ferrataHref(r.id):routeDetailHref(r.id,'curated');
  const privacy=async(row:MyTick,enabled:boolean)=>{
    if(lock.current)return;
    lock.current=true;
    const key=activityKey(row);setBusy(key);setPrivacyError(null);
    try{
      if(row.kind==='climbing_route')await setClimbingCountConsent(userId,row.id,enabled);
      else await setAtlasCountConsent(userId,row.kind,row.id,enabled);
      setTicks(old=>old.map(r=>r.kind===row.kind&&r.id===row.id?{...r,public:enabled}:r));
    }catch{setPrivacyError('Non è stato possibile aggiornare la preferenza di condivisione.');}
    finally{lock.current=false;setBusy(null);}
  };
  const kindLabel={climbing_route:'Via',trail:'Sentiero',ferrata:'Ferrata'} as const;
  const shareProfile=async(row:MyTick,enabled:boolean)=>{
    if(lock.current)return;
    lock.current=true;const key=activityKey(row);setBusy(key);setPrivacyError(null);
    try{
      const {data,error}=await supabase.rpc('cima_set_profile_activity',{p_kind:row.kind,p_id:row.id,p_visible:enabled});
      if(error||data!==true)throw Error('Condivisione non salvata');
      setShared(previous=>{const next=new Set(previous??[]), id=row.kind+':'+row.id;enabled?next.add(id):next.delete(id);return next;});
    }catch{setPrivacyError('Non è stato possibile aggiornare la visibilità sul profilo.');}
    finally{lock.current=false;setBusy(null);}
  };
  const filteredTicks=useMemo(()=>discipline==='all'?ticks:ticks.filter(row=>row.kind===discipline),[ticks,discipline]);
  const visibleTicks=useMemo(()=>expanded?filteredTicks:filteredTicks.slice(0,5),[expanded,filteredTicks]);
  const spotlight=useActivitySpotlight(visibleTicks,activityKey);
  const selected=visibleTicks.find(row=>activityKey(row)===spotlight.pinnedId)??visibleTicks[0]??null;
  const point=selected?locations.point(selected):null;
  return <section className="cb-account-completed" aria-labelledby="cb-account-completed-title">
    {!loading&&!error&&<div className="cb-account-completed-summary" aria-label="Completamenti registrati">
      {([['trail','Sentieri fatti'],['ferrata','Ferrate fatte'],['climbing_route','Vie chiuse']] as const).map(([id,label])=>
        <span key={id}><strong>{fmt(summaries[id])}</strong><small>{label}</small></span>)}
    </div>}
    {navigation}
    <div className="cb-personal-activity-heading">
      <h2 id="cb-account-completed-title">{summaryOnly?'Statistiche delle attività':'Il tuo diario'}</h2>
      <a className="ac-btn soft" href={summaryOnly?'#account':'#account/stats'}>{summaryOnly?'Torna alle attività':'Statistiche'}</a>
    </div>
    {loading&&<p role="status">Caricamento delle tue attività…</p>}
    {error&&<p role="alert">{error}</p>}
    {privacyError&&<p role="alert">{privacyError}</p>}
    {error&&<button type="button" className="ac-btn soft" onClick={()=>setRequest(n=>n+1)}>Riprova</button>}
    {!loading&&!ticks.length&&!error&&<p>Ancora niente da raccontare al Becco. Apri una scheda e usa “L’ho fatto” per iniziare.</p>}
    {summaryOnly&&<p>Chilometri, dislivello e riepiloghi per grado non sono ancora disponibili per le tue uscite.</p>}
    {summaryOnly&&!loading&&!error&&<section aria-label="Passaporto personale">
      <h3>Il tuo passaporto</h3>
      <p><strong>{ticks.length?'PRIMO BECCO':'PRIMA O POI SI PARTE'}</strong> · {ticks.length?'Prima attività registrata.':'Registra la tua prima attività per ottenere Primo Becco.'}</p>
      <p><strong>{ticks.length>=5?'MERENDEROS':'PROSSIMA TAPPA · MERENDEROS'}</strong> · {Math.min(ticks.length,5)} / 5 attività distinte registrate.</p>
      <small>Un riconoscimento privato basato sulle attività che hai dichiarato. Non è una certificazione e non compare sul profilo pubblico.</small>
    </section>}
    {!summaryOnly&&!loading&&!error&&ticks.length>0&&<div className="cb-personal-activity-grid">
      <div className="cb-personal-activity-list">
        <div className="cb-personal-activity-heading"><h3>Ultime attività</h3><small>{fmt(filteredTicks.length)} risultati</small></div>
        <div className="cb-personal-discipline" role="group" aria-label="Filtra attività">
          {([['all','Tutte'],['trail','Sentieri'],['ferrata','Ferrate'],['climbing_route','Arrampicata']] as const).map(([id,label])=>
            <button key={id} type="button" className="ac-btn soft" aria-pressed={discipline===id}
              onClick={()=>{setDiscipline(id);setExpanded(false);spotlight.showCover();}}>{label}</button>)}
        </div>
        {!filteredTicks.length&&<p>Nessuna attività di questa disciplina.</p>}
        <ul id="account-diary-list">
          {visibleTicks.map(row=><li key={activityKey(row)}>
            <button type="button" className="cb-personal-activity-select" aria-pressed={selected?activityKey(selected)===activityKey(row):false}
              onClick={()=>spotlight.select(activityKey(row))}>
              <span className="cb-personal-activity-icon"><AtlasIcon name={icons[row.kind]} size={28}/></span>
              <span><small>{kindLabel[row.kind]} · <time dateTime={row.date}>{new Date(row.date).toLocaleDateString('it-IT')}</time></small>
                <strong>{name(row)}</strong></span>
              <AtlasIcon name="chevron-right" size={18}/>
            </button>
          </li>)}
        </ul>
        {filteredTicks.length>5&&<button type="button" className="ac-btn soft" aria-controls="account-diary-list" aria-expanded={expanded}
          onClick={()=>setExpanded(old=>!old)}>{expanded?'Mostra meno':'Mostra tutte le attività'}</button>}
      </div>
      {selected&&<aside className="cb-personal-activity-preview" aria-label="Anteprima attività">
        {(selected.kind==='trail'||point)&&<div className="cb-personal-diary-map">
          <Suspense fallback={<div className="cbv1-profile__map-state" role="status">Caricamento della mappa…</div>}>
            {selected.kind==='trail'?<AtlasRoutePreview slug={selected.id}/>:point?<AccountActivityMap location={point}/>:null}
          </Suspense>
        </div>}
        <small>{kindLabel[selected.kind]}</small>
        <h3>{name(selected)}</h3>
        <p>Segnata il <time dateTime={selected.date}>{new Date(selected.date).toLocaleDateString('it-IT')}</time></p>
        <small>{selected.kind==='trail'?'Traccia dell’Atlante, non registrazione GPS personale.':point?.label??'Anteprima geografica non disponibile.'}</small>
        <a className="ac-btn soft" href={url(selected)}>Apri dettaglio <AtlasIcon name="chevron-right" size={16}/></a>
        <details key={activityKey(selected)} className="cb-personal-activity-options">
          <summary>Privacy dell’attività</summary>
          <label><input type="checkbox" checked={selected.public} disabled={busy!==null}
            onChange={event=>void privacy(selected,event.target.checked)}/> Conta anonimamente</label>
          <small>Il diario resta privato. Condividi soltanto il conteggio sulla scheda.</small>
          {shared&&<><label><input type="checkbox" checked={shared.has(selected.kind+':'+selected.id)} disabled={busy!==null}
            onChange={event=>void shareProfile(selected,event.target.checked)}/> Mostra questa attività sul mio profilo pubblico</label>
            <small>Se il profilo è pubblico saranno visibili attività e data. Puoi revocare la condivisione qui.</small></>}
        </details>
      </aside>}
    </div>}
  </section>;
}
