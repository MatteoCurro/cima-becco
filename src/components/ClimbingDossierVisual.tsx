/** Editorial climbing presentation reusing the Refuge / Detail primitives.
 * Data comes only from explicit source facts and OSM relation graph.
 */
import {useState,type ReactNode} from 'react';
import {FaIcon,type FaIconName} from './FaIcon';
import './refugeProfile.css';
import {DetailMetrics,DetailSectionHeading} from './DetailPrimitives';
import {sourceBoltsCount,sourcePitchesCount,sourceRouteLength,
  sourceOrientation,sourceRock,sourceWallHeightM,sourceBaseElevationM,
  type ClimbingCragSummary,type ClimbingTechnicalFact} from '../lib/climbingTechnicalMetadata';
import type {ClimbingOsmInventoryRecord,ClimbingOpenBetaRoute} from '../lib/climbingRichSources';

const fmt=(v:number)=>v.toLocaleString('it-IT',{maximumFractionDigits:1});
export const sourceName=(r:ClimbingOsmInventoryRecord)=>
  r.name||({route:'Via',crag:'Falesia',area:'Area',route_top:'Riferimento'}[r.sourceKind]+
    ' senza nome · ID '+r.id.replace('osm:',''));
const grade=(r:ClimbingOsmInventoryRecord)=>
  r.gradeReported ? r.gradeReported+(r.gradeSystemReported?' · '+r.gradeSystemReported:'') : 'Grado non censito';

type HeroMetric={label:string;value:string;icon:FaIconName};
export function climbingSourceOverview(
  r:ClimbingOsmInventoryRecord,summary:ClimbingCragSummary|null,
  parent:ClimbingOsmInventoryRecord|null,
):string{
  if(r.sourceKind==='route'){
    const phrases=[r.gradeReported
      ? 'Via con grado '+r.gradeReported+(r.gradeSystemReported?' nella scala '+r.gradeSystemReported:' (scala non specificata)')
      : 'Via censita senza un grado dichiarato'];
    const length=sourceRouteLength(r);
    if(length!=='Non censito')phrases.push('lunghezza riportata '+length);
    const pitches=sourcePitchesCount(r);
    if(pitches!==null)phrases.push(pitches===1?'1 tiro dichiarato':pitches+' tiri dichiarati');
    if(parent)phrases.push('collegata secondo OpenStreetMap a '+sourceName(parent));
    return phrases.join(', ')+'. La posizione è quella dell’oggetto cartografato, non un attacco verificato.';
  }
  const kind=r.sourceKind==='area'?'Area di arrampicata':'Falesia';
  const phrases=[kind+' documentata da OpenStreetMap'];
  if(summary&&summary.routesCensused>0){
    phrases.push('con '+summary.routesCensused+' vie direttamente collegate nella fonte');
    if(summary.routesGraded>0)
      phrases.push(summary.routesGraded+' delle quali con grado dichiarato');
  }
  const rock=sourceRock(r),orientation=sourceOrientation(r),height=sourceWallHeightM(r);
  if(rock)phrases.push('roccia indicata: '+rock);
  if(orientation)phrases.push('orientamento riportato: '+orientation);
  if(height!==null)phrases.push('altezza della parete dichiarata: '+fmt(height)+' m');
  return phrases.join(', ')+'. L’elenco non è necessariamente completo e non documenta lo stato attuale delle protezioni.';
}
export function climbingSourceMetrics(
  r:ClimbingOsmInventoryRecord,summary:ClimbingCragSummary|null,
):HeroMetric[]{
  if(r.sourceKind==='route'){
    const res:HeroMetric[]=[];
    if(r.gradeReported)res.push({label:'Grado originale',value:r.gradeReported,icon:'mountain'});
    if(sourceRouteLength(r)!=='Non censito')
      res.push({label:'Lunghezza',value:sourceRouteLength(r),icon:'route'});
    const pitches=sourcePitchesCount(r);
    if(pitches!==null)res.push({label:'Tiri dichiarati',value:fmt(pitches),icon:'signal'});
    const bolts=sourceBoltsCount(r);
    if(bolts!==null)res.push({label:'Spit riportati',value:fmt(bolts),icon:'bolt'});
    return res;
  }
  const res:HeroMetric[]=[];
  if(summary)res.push({label:'Vie collegate OSM',value:fmt(summary.routesCensused),icon:'route'});
  if(r.routeCountReported!=null)
    res.push({label:'Vie dichiarate',value:fmt(r.routeCountReported),icon:'signal'});
  if(summary?.routesGraded)res.push({label:'Vie con grado',value:fmt(summary.routesGraded),icon:'mountain'});
  const height=sourceWallHeightM(r),elev=sourceBaseElevationM(r);
  if(height!==null)res.push({label:'Altezza parete fonte',value:fmt(height)+' m',icon:'mountain'});
  if(elev!==null)res.push({label:'Quota OSM',value:fmt(elev)+' m',icon:'location-dot'});
  return res;
}
export function ClimbingHero({kind,name,overview,metrics}:{kind:'via'|'falesia'|'area'|'openbeta';
  name:string;overview:string;metrics:HeroMetric[]}){
  return <header className="cb-climb-hero cb-refuge-hero">
    <div className="cb-climb-topographic" aria-label="Illustrazione topografica astratta, non fotografia del luogo">
      <FaIcon name="mountain" size={62}/>
      <span>CIMA BECCO / ARRAMPICATA</span>
      <small>ATLANTE DEI LUOGHI · DOCUMENTO DI FONTE G0</small>
    </div>
    <div>
      <span className="cb-refuge-kicker"><FaIcon name="mountain" size={13}/>
        {kind==='via'?'VIA DI ARRAMPICATA':kind==='area'?'AREA DI ARRAMPICATA':
          kind==='openbeta'?'VIA · OPENBETA':'FALESIA / PARETE'}
      </span>
      <h1>{name}</h1>
      <p className="cb-refuge-intro cb-climb-intro">{overview}</p>
      {metrics.length>0&&<DetailMetrics items={metrics.map(m=>({
        label:m.label,value:<><FaIcon name={m.icon} size={17}/> {m.value}</>,
      }))} label="Informazioni tecniche principali"/>}
      <p className="cb-climb-gate-caption"><FaIcon name="triangle-exclamation" size={13}/>
        Scheda documentale G0 · La fonte non certifica condizioni, protezioni o accesso.</p>
    </div>
  </header>;
}
const ICONS:[RegExp,FaIconName][]=[
  [/grado|difficolt|inclinaz/i,'mountain'],
  [/lunghezz|altezz|svilupp|quota|tiri/i,'route'],
  [/spit|chiod|punti fissi|rinvii|corda|sosta|ancoraggi|protezion/i,'bolt'],
  [/roccia|litologia/i,'mountain'],
  [/esposizione|orientamento/i,'compass'],
  [/vie|settori|pareti|sottoaree|multipitch/i,'route'],
  [/accesso|restrizion/i,'location-dot'],
  [/posizion|coordinate/i,'map'],
];
export const climbingFactIcon=(label:string):FaIconName=>
  ICONS.find(([pattern])=>pattern.test(label))?.[1]||'mountain';
export function ClimbingFacts({items}:{items:ClimbingTechnicalFact[]}){
  const present=items.filter(f=>f.value!=='Non censito'&&f.value!=='Non disponibile');
  const absent=items.filter(f=>f.value==='Non censito'||f.value==='Non disponibile');
  const list=(data:ClimbingTechnicalFact[])=><dl className="cb-climb-illustrated-facts">
    {data.map(item=><div key={item.label}>
      <span className="cb-climb-fact-icon"><FaIcon name={climbingFactIcon(item.label)} size={17}/></span>
      <div><dt>{item.label}</dt><dd>{item.value}</dd>
        {item.note&&<small>{item.note}</small>}</div>
    </div>)}
  </dl>;
  return <>{present.length?list(present):
    <p className="cb-climb-muted">La fonte non contiene ancora i metadati tecnici di questa scheda.</p>}
    {absent.length>0&&<details className="cb-climb-missing">
      <summary>Altri campi non censiti ({absent.length})</summary>
      {list(absent)}
    </details>}
  </>;
}
export function ClimbingSection({id,kicker,title,icon,description,children}:{
  id:string;kicker:string;title:string;icon:FaIconName;description?:string;children:ReactNode}){
  return <section id={id} className="cb-detail-group cb-refuge-block cb-climb-section">
    <div className="cb-refuge-block-heading">
      <span className="cb-refuge-block-icon"><FaIcon name={icon} size={19}/></span>
      <DetailSectionHeading kicker={kicker} title={title} description={description}/>
    </div>{children}
  </section>;
}
export function ClimbingRouteExplorer({routes,selectedId,onFocus}:{
  routes:ClimbingOsmInventoryRecord[];selectedId?:string|null;
  onFocus?:(route:ClimbingOsmInventoryRecord)=>void;
}){
  const [query,setQuery]=useState('');
  const [limit,setLimit]=useState(40);
  const needle=query.trim().toLocaleLowerCase('it-IT');
  const visible=needle?routes.filter(r=>[sourceName(r),r.gradeReported??'',r.id]
    .join(' ').toLocaleLowerCase('it-IT').includes(needle)):routes;
  return <div className="cb-climb-route-explorer">
    {routes.length>12&&<label className="cb-climb-route-search">
      <FaIcon name="route" size={16}/>
      <span className="sr-only">Cerca una via della falesia</span>
      <input value={query} onChange={event=>{setQuery(event.target.value);setLimit(40);}}
        type="search" placeholder="Cerca una via per nome o grado…"/>
      <small>{visible.length} / {routes.length}</small>
    </label>}
    <div className="cb-climb-route-grid">
      {visible.slice(0,limit).map(route=><div key={route.id}
        className={'cb-climb-route-tile'+(selectedId===route.id?' is-current':'')}>
        <span className="cb-climb-route-num" aria-hidden="true">
          <FaIcon name="route" size={15}/>
        </span>
        <div className="cb-climb-route-copy">
          <a href={import.meta.env.BASE_URL+'falesie/?via='+encodeURIComponent(route.id)}>
            <strong>{sourceName(route)}</strong></a>
          <span>{grade(route)}
            {sourceRouteLength(route)!=='Non censito'?' · '+sourceRouteLength(route):''}
          </span>
        </div>
        {onFocus&&<button type="button" className="cb-climb-route-focus"
          onClick={()=>onFocus(route)} aria-label={'Mostra sulla mappa '+sourceName(route)}>
          <FaIcon name="location-dot" size={15}/>
        </button>}
        <a className="cb-climb-route-open"
          href={import.meta.env.BASE_URL+'falesie/?via='+encodeURIComponent(route.id)}
          aria-label={'Apri scheda della via '+sourceName(route)}>
          <FaIcon name="arrow-right" size={16}/>
        </a>
      </div>)}
    </div>
    {visible.length===0&&<p>Nessuna via corrisponde alla ricerca.</p>}
    {visible.length>limit&&<button type="button" className="cb-climb-showmore"
      onClick={()=>setLimit(n=>n+80)}>Mostra altre {Math.min(80,visible.length-limit)} vie</button>}
    <p className="cb-climb-muted">Le vie sono collegate secondo la relazione della fonte OSM.
      Le coordinate non identificano necessariamente l'attacco, i singoli tiri o le soste.</p>
  </div>;
}
export function ClimbingRoutePager({routes,index,parent,href}:{
  routes:ClimbingOsmInventoryRecord[];index:number;
  parent:ClimbingOsmInventoryRecord|null;href:(r:ClimbingOsmInventoryRecord)=>string;
}){
  if(index<0||!parent)return null;
  const before=index>0?routes[index-1]:null,after=index+1<routes.length?routes[index+1]:null;
  return <nav className="cb-climb-route-pager" aria-label="Navigazione tra le vie della stessa falesia">
    {before?<a href={href(before)}><FaIcon name="chevron-left" size={13}/>
      <span><small>Via precedente</small><strong>{sourceName(before)}</strong></span></a>:
      <span className="cb-climb-route-pager-empty">Prima via nell'elenco</span>}
    <a className="cb-climb-route-pager-parent" href={import.meta.env.BASE_URL+'falesie/?luogo='+
      encodeURIComponent(parent.id)}>
      <FaIcon name="mountain" size={16}/> <span><small>Falesia / area</small>
        <strong>{sourceName(parent)}</strong></span></a>
    {after?<a href={href(after)}><span><small>Via successiva</small>
      <strong>{sourceName(after)}</strong></span><FaIcon name="chevron-right" size={13}/></a>:
      <span className="cb-climb-route-pager-empty">Ultima via nell'elenco</span>}
  </nav>;
}
export function OpenBetaClimbingHero({r}:{r:ClimbingOpenBetaRoute}){
  const name=r.name||'Via senza nome · '+r.id.replace('openbeta:climb:','');
  const grades=Object.entries(r.gradesReported).map(([scale,value])=>value+' ('+scale+')');
  const detail=[grades.length?'grado dichiarato '+grades.join(' · '):'grado non dichiarato',
    r.lengthM!=null?'lunghezza '+fmt(r.lengthM)+' m':null].filter(Boolean).join(', ');
  return <ClimbingHero kind="openbeta" name={name}
    overview={'Via censita da OpenBeta: '+detail+
      '. Identità della falesia non verificata con altre fonti; non è assegnata a una parete per semplice vicinanza.'}
    metrics={[...grades.slice(0,1).map(value=>({label:'Grado',value,icon:'mountain' as const})),
      ...(r.lengthM!=null?[{label:'Lunghezza',value:fmt(r.lengthM)+' m',icon:'route' as const}]:[])]}/>;
}
