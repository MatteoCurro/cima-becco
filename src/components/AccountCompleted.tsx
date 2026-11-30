import {useEffect,useMemo,useState} from 'react';
import {loadMyAtlasCompletions,loadMyClimbingCompletions,
  setAtlasCountConsent,setClimbingCountConsent,
  type AtlasCompletionRow,type ClimbingCompletionRow} from '../lib/atlasCompletions';
import {loadCuratedClimbing,type CuratedClimbingRow} from '../lib/climbingCurated';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {routeDetailHref} from '../lib/navigation';
import {ferrataHref} from '../lib/ferrataRelease';
import './atlasCompletion.css';

const fmt=(n:number)=>n.toLocaleString('it-IT');
function readable(id:string):string{return id.replace(/^cragguide:/,'').replace(/[-_]/g,' ');}
type MyTick={kind:'climbing_route'|'trail'|'ferrata';id:string;date:string;public:boolean};
export function AccountCompleted({userId}:{userId:string}){
  const [ticks,setTicks]=useState<MyTick[]>([]);
  const [catalog,setCatalog]=useState<CuratedClimbingRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;setLoading(true);setError(null);
    void Promise.all([loadMyClimbingCompletions(userId),loadMyAtlasCompletions(userId)])
      .then(async([climbs,atlas]:[ClimbingCompletionRow[],AtlasCompletionRow[]])=>{
        if(!active)return;
        setTicks([
          ...climbs.map(r=>({kind:'climbing_route' as const,id:r.route_id,date:r.climbed_at,public:r.count_public})),
          ...atlas.map(r=>({kind:r.entity_kind,id:r.entity_id,date:r.completed_at,public:r.count_public})),
        ].sort((a,b)=>b.date.localeCompare(a.date)));
        if(climbs.length){
          const data=await loadCuratedClimbing().catch(()=>null);
          if(active&&data)setCatalog(data.records);
        }
      }).catch(()=>{if(active)setError('Impossibile caricare il diario dei completamenti.');})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[userId]);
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
    const key=row.kind+':'+row.id;setBusy(key);setError(null);
    try{
      if(row.kind==='climbing_route')await setClimbingCountConsent(userId,row.id,enabled);
      else await setAtlasCountConsent(userId,row.kind,row.id,enabled);
      setTicks(old=>old.map(r=>r.kind===row.kind&&r.id===row.id?{...r,public:enabled}:r));
    }catch{setError('Non è stato possibile aggiornare la preferenza di condivisione.');}
    finally{setBusy(null);}
  };
  return <section className="cb-account-completed" aria-labelledby="cb-account-completed-title">
    <h2 id="cb-account-completed-title">Le mie imprese</h2>
    <p>Qui ritrovi vie salite, sentieri e ferrate completati. La lista è privata:
      solo se lo scegli, la tua spunta contribuisce al conteggio anonimo sulle schede pubbliche.</p>
    <div className="cb-account-completed-summary">
      <span><strong>{fmt(summaries.climbing_route)}</strong> vie</span>
      <span><strong>{fmt(summaries.trail)}</strong> sentieri</span>
      <span><strong>{fmt(summaries.ferrata)}</strong> ferrate</span>
    </div>
    {loading&&<p role="status">Caricamento delle tue attività…</p>}
    {error&&<p role="alert">{error}</p>}
    {!loading&&!ticks.length&&!error&&<p>Ancora nessuna attività spuntata. Apri una scheda e usa “L’ho fatto” per iniziare.</p>}
    {ticks.length>0&&<ul>{ticks.map(row=><li key={row.kind+':'+row.id}>
      <div>
        <a href={url(row)}>{row.kind==='climbing_route'
          ?names.get(row.id)||readable(row.id):readable(row.id)}</a>
        <small style={{display:'block'}}>{row.kind==='climbing_route'?'Via':row.kind==='trail'?'Sentiero':'Ferrata'}
          {' '}· {new Date(row.date).toLocaleDateString('it-IT')}</small>
      </div>
      <label><input type="checkbox" checked={row.public} disabled={busy===row.kind+':'+row.id}
        onChange={event=>{void privacy(row,event.target.checked);}}/>
        Conta anonimamente</label>
    </li>)}</ul>}
  </section>;
}
