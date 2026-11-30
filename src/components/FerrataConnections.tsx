import { useEffect, useMemo, useState } from 'react';
import { loadAlpinePlaces, alpinePlaceLink, type AlpinePlace } from '../lib/alpinePlaces';
import { loadDataset } from '../lib/venues';
import { straightLineKm } from '../lib/nearbyAtlas';
import { ferrataHref, loadFerrataDossiers } from '../lib/ferrataRelease';
import { loadReviewedVieferrate } from '../lib/ferrataVieferrateReviewed';
import { routePresentationCategory } from '../lib/routeClassification';
import { routeDetailHref, homeHref } from '../lib/navigation';
import { FaIcon } from './FaIcon';
import { DetailSectionHeading } from './DetailPrimitives';
import './atlasNearby.css';

type LinkKind='ferrata'|'rifugio'|'bivacco'|'cima'|'paese'|'sentiero';
interface Connection {id:string;name:string;kind:LinkKind;href:string;distanceKm:number;verified:boolean}
const LIMIT_PER_GROUP=4;
const MAX_KM=20;
const noun:Record<LinkKind,string>={ferrata:'Ferrata',rifugio:'Rifugio',bivacco:'Bivacco',cima:'Cima',paese:'Paese',sentiero:'Sentiero'};
const icon:Record<LinkKind,'route'|'tent'|'map'|'location-dot'|'person-hiking'>={
  ferrata:'route',rifugio:'tent',bivacco:'tent',cima:'map',paese:'location-dot',sentiero:'person-hiking',
};
const nearby=(origin:{lat:number;lng:number},p:{lat:number;lng:number},maxKm=MAX_KM)=>{
  if(![origin.lat,origin.lng,p.lat,p.lng].every(Number.isFinite))return null;
  const km=straightLineKm(origin,p);
  return km>0.02&&km<=maxKm?km:null;
};

/** Relazioni spaziali leggibili; nessun nearest-match diventa un accesso o un sameAs. */
export function FerrataConnections({lat,lng,slug}:{lat:number;lng:number;slug:string}){
  const [connections,setConnections]=useState<Connection[]>([]);
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{
    let active=true;
    void Promise.all([
      loadFerrataDossiers().catch(()=>[]),
      loadReviewedVieferrate().catch(()=>[]),
      loadAlpinePlaces().then(x=>x.places).catch(()=>[] as AlpinePlace[]),
      loadDataset().catch(()=>null),
    ]).then(([official,reviewed,places,dataset])=>{
      if(!active)return;
      const origin={lat,lng};
      const links:Connection[]=[];
      const add=(id:string,name:string,kind:LinkKind,href:string,pos:{lat:number;lng:number},verified=true)=>{
        const distanceKm=nearby(origin,pos);
        if(distanceKm!==null&&name&&href)links.push({id,name,kind,href,distanceKm,verified});
      };
      for(const row of official)add('official:'+row.id,row.name,'ferrata',ferrataHref(row.slug),row.geo.point);
      for(const row of reviewed)add('reviewed:'+row.sourceId,row.name,'ferrata',ferrataHref(row.slug),row.geo);
      for(const p of places){
        if(p.kind==='rifugio'||p.kind==='bivacco'||p.kind==='borgo'){
          if(p.quality?.seoIndexable===false)continue;
          add('place:'+p.kind+':'+p.slug,p.name,p.kind==='borgo'?'paese':p.kind,alpinePlaceLink(p),p);
        }
      }
      for(const v of dataset?.venues??[]){
        if(v.type==='hill'&&v.slug)add('summit:'+v.slug,v.name,'cima',homeHref('venue/'+v.slug),v);
      }
      for(const route of dataset?.routes??[]){
        if(route.source!=='curated'||!route.coordinates?.length)continue;
        const c=routePresentationCategory(route);
        if(c.kind!=='ferrata'&&c.kind!=='attrezzato')continue;
        // A catalogued route has an independent geometry. It is not automatically
        // the same entity as the ferrata dossier with a similar name.
        const first=route.coordinates[0];
        add('route:'+route.slug,route.name,c.kind==='ferrata'?'ferrata':'sentiero',
          routeDetailHref(route.slug,route.source),{lat:first[1],lng:first[0]},c.evidence==='catalogued');
      }
      const dedup=new Map<string,Connection>();
      for(const item of links){
        if((item.kind==='ferrata'&&item.href===ferrataHref(slug))||item.id==='route:'+slug)continue;
        // Deduplicate exact source names in the same kilometre only for display.
        // Do not mutate canonical identifiers or merge unrelated entities.
        const key=item.kind+':'+item.name.trim().toLocaleLowerCase('it-IT').replace(/\\s+/g,' ');
        const previous=dedup.get(key);
        if(!previous||item.distanceKm<previous.distanceKm)dedup.set(key,item);
      }
      setConnections([...dedup.values()].sort((a,b)=>a.distanceKm-b.distanceKm||a.name.localeCompare(b.name,'it')));
      setLoaded(true);
    }).catch(()=>{if(active)setLoaded(true);});
    return()=>{active=false;};
  },[lat,lng,slug]);
  const groups=useMemo(()=>[
    {key:'ferrate',title:'Altre ferrate e itinerari attrezzati',kinds:['ferrata','sentiero']},
    {key:'rifugi',title:'Rifugi e bivacchi',kinds:['rifugio','bivacco']},
    {key:'cime',title:'Cime nei dintorni',kinds:['cima']},
    {key:'paesi',title:'Paesi e località',kinds:['paese']},
  ].map(group=>({...group,items:connections.filter(x=>group.kinds.includes(x.kind)).slice(0,LIMIT_PER_GROUP)})),[connections]);
  return <section className="cb-location-section cb-detail-group cb-ferrata-connections" id="cb-ferrata-connections">
    <DetailSectionHeading kicker="ATLANTE / RELAZIONI" title="Esplora i dintorni"
      description="Distanze geografiche in linea d’aria: vicinanza non significa accesso diretto, attacco della ferrata, attraversamento né percorribilità."/>
    {!loaded&&<p className="cb-location-muted-note" role="status">Ricerca dei luoghi cartografati nei dintorni…</p>}
    {loaded&&connections.length===0&&<p className="cb-location-muted-note">
      Non risultano altre schede sufficientemente vicine e collegabili. <a href={ferrataHref('').replace(/\\/$/,'/')}>Consulta l'indice ferrate</a>.
    </p>}
    {groups.map(group=>group.items.length>0&&<div className="cb-ferrata-connection-group" key={group.key}>
      <h3>{group.title}</h3>
      <div className="cb-nearby-entities-grid">{group.items.map(item=><a className="cb-nearby-entity" key={item.id} href={item.href}>
        <span className="cb-nearby-entity-icon"><FaIcon name={icon[item.kind]} size={20}/></span>
        <span className="cb-nearby-entity-content">
          <small>{noun[item.kind]} · {item.distanceKm.toLocaleString('it-IT',{maximumFractionDigits:1})} km{item.verified?'':' · tipologia da verificare'}</small>
          <strong>{item.name}</strong>
          <span>Distanza in linea d’aria</span>
        </span><span className="cb-nearby-entity-open" aria-hidden="true">↗</span>
      </a>)}</div>
    </div>)}
  </section>;
}
