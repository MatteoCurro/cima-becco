import {lazy,Suspense,useEffect,useMemo,useState} from 'react';
import {loadMyAtlasCompletions,loadMyClimbingCompletions,
  setAtlasCountConsent,setClimbingCountConsent,
  type AtlasCompletionRow,type ClimbingCompletionRow} from '../lib/atlasCompletions';
import {loadCuratedClimbing,type CuratedClimbingRow} from '../lib/climbingCurated';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {routeDetailHref} from '../lib/navigation';
import {ferrataHref} from '../lib/ferrataRelease';
import {loadPublicFavoriteTitles} from '../lib/publicFavoriteTitles';
import './atlasCompletion.css';
import {useActivitySpotlight} from '../cimabecco-v1/ActivitySpotlight';
const AtlasRoutePreview=lazy(()=>import('./AtlasRoutePreview'));

const fmt=(n:number)=>n.toLocaleString('it-IT');
function readable(id:string):string{return id.replace(/^cragguide:/,'').replace(/[-_]/g,' ');}
type MyTick={kind:'climbing_route'|'trail'|'ferrata';id:string;date:string;public:boolean};
type DiaryFilter='all'|MyTick['kind'];
const diaryFilters=[
  {id:'all',label:'Tutte'},
  {id:'trail',label:'Sentieri'},
  {id:'ferrata',label:'Ferrate'},
  {id:'climbing_route',label:'Vie'},
] as const;
export function AccountCompleted({userId,summaryOnly=false}:{userId:string;summaryOnly?:boolean}){
  const [ticks,setTicks]=useState<MyTick[]>([]);
  const [catalog,setCatalog]=useState<CuratedClimbingRow[]>([]);
  const [trailNames,setTrailNames]=useState<ReadonlyMap<string,string>>(new Map());
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [filter,setFilter]=useState<DiaryFilter>('all');
  const [expanded,setExpanded]=useState(false);
  const [request,setRequest]=useState(0);
  const [privacyError,setPrivacyError]=useState<string|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;setLoading(true);setError(null);
    void Promise.all([loadMyClimbingCompletions(userId),loadMyAtlasCompletions(userId)])
      .then(([climbs,atlas]:[ClimbingCompletionRow[],AtlasCompletionRow[]])=>{
        if(!active)return;
        setTicks([
          ...climbs.map(r=>({kind:'climbing_route' as const,id:r.route_id,date:r.climbed_at,public:r.count_public})),
          ...atlas.map(r=>({kind:r.entity_kind,id:r.entity_id,date:r.completed_at,public:r.count_public})),
        ].sort((a,b)=>b.date.localeCompare(a.date)));
        // Optional titles must not hold up the actual activity list or its counters.
        if(!summaryOnly){
          if(climbs.length)void loadCuratedClimbing()
            .then(data=>{if(active)setCatalog(data.records);}).catch(()=>{});
          const trails=atlas.filter(row=>row.entity_kind==='trail').map(row=>row.entity_id);
          if(trails.length)void loadPublicFavoriteTitles(trails)
            .then(titles=>{if(active)setTrailNames(titles);}).catch(()=>{});
        }
      }).catch(()=>{if(active)setError('Impossibile caricare il diario dei completamenti.');})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[userId,request,summaryOnly]);
  const names=useMemo(()=>new Map(catalog.map(r=>[r.id,r.name])),[catalog]);
  const links=useMemo(()=>buildClimbingPermalinks(catalog),[catalog]);
  const summaries=useMemo(()=>({
    climbing_route:ticks.filter(r=>r.kind==='climbing_route').length,
    trail:ticks.filter(r=>r.kind==='trail').length,
    ferrata:ticks.filter(r=>r.kind==='ferrata').length,
  }),[ticks]);
  const url=(r:MyTick):string=>r.kind==='climbing_route'
    ?links.byRecord.get(r.id)?.path||'/falesie/'
    :r.kind==='ferrata'?ferrataHref(r.id):routeDetailHref(r.id,'curated');
  const privacy=async(row:MyTick,enabled:boolean)=>{
    const key=row.kind+':'+row.id;setBusy(key);setPrivacyError(null);
    try{
      if(row.kind==='climbing_route')await setClimbingCountConsent(userId,row.id,enabled);
      else await setAtlasCountConsent(userId,row.kind,row.id,enabled);
      setTicks(old=>old.map(r=>r.kind===row.kind&&r.id===row.id?{...r,public:enabled}:r));
    }catch{setPrivacyError('Non è stato possibile aggiornare la preferenza di condivisione.');}
    finally{setBusy(null);}
  };
  const kindLabel={climbing_route:'Via',trail:'Sentiero',ferrata:'Ferrata'} as const;
  const filteredTicks=useMemo(()=>filter==='all'?ticks:ticks.filter(row=>row.kind===filter),[filter,ticks]);
  const visibleTicks=useMemo(()=>expanded?filteredTicks:filteredTicks.slice(0,5),[expanded,filteredTicks]);
  const previewTicks=useMemo(()=>visibleTicks.filter(row=>row.kind==='trail'),[visibleTicks]);
  const spotlight=useActivitySpotlight(previewTicks,row=>row.id);
  return <section className="cb-account-completed" aria-labelledby="cb-account-completed-title">
    <span className="cb-personal-kicker">Attività private</span>
    <h2 id="cb-account-completed-title">{summaryOnly?'Statistiche delle attività':'Il tuo diario'}</h2>
    <p>Qui contano solo le attività che hai segnato con “L’ho fatto”, non i preferiti o i GPX caricati.</p>
    {loading&&<p role="status">Caricamento delle tue attività…</p>}
    {error&&<p role="alert">{error}</p>}
    {privacyError&&<p role="alert">{privacyError}</p>}
    {error&&<button type="button" className="ac-btn soft" onClick={()=>setRequest(n=>n+1)}>Riprova</button>}
    {!loading&&!error&&<div className="cb-account-completed-summary" aria-label="Completamenti registrati">
      <span><strong>{fmt(summaries.trail)}</strong> Sentieri</span>
      <span><strong>{fmt(summaries.ferrata)}</strong> Ferrate</span>
      <span><strong>{fmt(summaries.climbing_route)}</strong> Vie</span>
    </div>}
    {!loading&&!ticks.length&&!error&&<p>Ancora niente da raccontare al Becco. Apri una scheda e usa “L’ho fatto” per iniziare.</p>}
    {summaryOnly&&<p>Chilometri, dislivello e riepiloghi per grado non sono ancora disponibili per le tue uscite.</p>}
    {!summaryOnly&&!loading&&!error&&ticks.length>0&&<>
      <h3>Attività registrate</h3>
      <p>La data indica quando hai spuntato l’attività. La lista rimane privata. Se scegli “Conta anonimamente”, contribuisci solo al conteggio sulla scheda.</p>
      <div className="cb-account-completed-summary" role="group" aria-label="Filtra le attività">
        {diaryFilters.map(({id,label})=><button key={id} type="button"
          className={`ac-btn ${filter===id?'ink':'soft'}`} aria-pressed={filter===id} aria-controls="account-diary-list"
          onClick={()=>{if(filter!==id){setFilter(id);setExpanded(false);spotlight.showCover();}}}>
          {label}
        </button>)}
      </div>
      {filteredTicks.length===0&&<p role="status">Nessuna attività di questo tipo.</p>}
      <ul id="account-diary-list" onPointerLeave={spotlight.onListPointerLeave} onBlur={spotlight.onListBlur}>
        {visibleTicks.map(row=><li key={row.kind+':'+row.id}
          onPointerEnter={event=>row.kind==='trail'&&spotlight.onRowPointerEnter(event,row.id)}>
        <div>
          <a href={url(row)}>{row.kind==='climbing_route'
            ?names.get(row.id)||readable(row.id):row.kind==='trail'?trailNames.get(row.id)||readable(row.id):readable(row.id)}</a>
          <small>{kindLabel[row.kind]} · <time dateTime={row.date}>{new Date(row.date).toLocaleDateString('it-IT')}</time></small>
          {row.kind==='trail'&&<button type="button" className="ac-link" aria-pressed={spotlight.activeId===row.id}
            onClick={()=>spotlight.select(row.id)}>Anteprima mappa</button>}
        </div>
        <label><input type="checkbox" checked={row.public} disabled={busy===row.kind+':'+row.id}
          onChange={event=>{void privacy(row,event.target.checked);}}/>
          Conta anonimamente</label>
      </li>)}</ul>
      {spotlight.activeItem&&<section className="cb-personal-diary-map" aria-label="Anteprima sentiero del diario">
        <Suspense fallback={<div className="cbv1-profile__map-state" role="status">Caricamento della mappa…</div>}>
          <AtlasRoutePreview key={spotlight.activeItem.id} slug={spotlight.activeItem.id}/>
        </Suspense>
        <div className="cbv1-profile__map-caption"><p>Geometria dell’Atlante, non traccia GPS registrata da te.</p>
          <button type="button" className="ac-btn soft" onClick={spotlight.showCover}>Chiudi mappa</button>
        </div>
      </section>}
      {filteredTicks.length>5&&<button type="button" className="ac-btn soft" aria-controls="account-diary-list"
        aria-expanded={expanded} onClick={()=>setExpanded(old=>!old)}>
        {expanded?'Mostra meno':'Mostra tutte le attività'}
      </button>}
    </>}
  </section>;
}
