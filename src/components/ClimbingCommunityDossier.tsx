import {useMemo,useState} from 'react';
import {DetailFacts,DetailLayout,DetailSectionHeading} from './DetailPrimitives';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {AuthModal} from './AuthModal';
import {ClimbingVectorCover} from './ClimbingVectorCover';
import {ClimbingContributionPanel} from './ClimbingContributionPanel';
import {ClimbingIdentityProposalPanel} from './ClimbingIdentityProposalPanel';
import type {CuratedClimbingCatalog} from '../lib/climbingCurated';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {CLIMBING_FIELDS,type ClimbingState} from '../lib/climbingContributions';
import './climbingCuratedDossier.css';

type Links=ReturnType<typeof buildClimbingPermalinks>;
export function ClimbingCommunityDossier({state,catalog,links}:{
  state:ClimbingState;catalog:CuratedClimbingCatalog|null;links:Links;
}){
 const [picking,setPicking]=useState(false);
 const [point,setPoint]=useState<{lat:number;lng:number}|null>(null);
 const [authOpen,setAuthOpen]=useState(false);
 const lat=typeof state.facts.latitude==='number'?state.facts.latitude:null;
 const lng=typeof state.facts.longitude==='number'?state.facts.longitude:null;
 const sitePoint=lat!==null&&lng!==null?{lat,lng}:null;
 const selected=useMemo(()=>({
  id:state.entity_id,kind:'site' as const,name:String(state.facts.name||'Falesia community'),
  parentId:null,point:sitePoint?{lat:sitePoint.lat,lon:sitePoint.lng}:undefined,
 }),[state.entity_id,state.facts.name,sitePoint?.lat,sitePoint?.lng]);
 const rows=CLIMBING_FIELDS.filter(f=>f.kinds.includes('site')&&state.facts[f.key]!=null)
  .map(f=>({label:f.label,value:String(state.facts[f.key])}));
 return <div className="cb-climb-dossier-g1">
  <DetailLayout backHref="/falesie/" backLabel="Tutte le falesie"
   sidebarLabel={'Mappa della nuova falesia '+selected.name}
   className="cb-climb-detail-layout" sidebar={<div className="cb-climb-map-column">
    <section className="cb-climb-map-frame">
      <span className="cb-climb-label">ATLANTE / FALESIA COMMUNITY</span>
      <h2>Posizione proposta e revisionata</h2>
      {sitePoint?<AlpineAtlasMap places={[]} kind="borgo"
       selectedPoint={{...sitePoint,name:selected.name,icon:'△'}}
       naturalPoints={point?[{slug:'community-draft-coordinate',name:'Punto scelto (da verificare)',
         lat:point.lat,lng:point.lng,subtype:'draft'}]:[]}
       onCoordinatePick={picking?newPoint=>{setPoint(newPoint);setPicking(false);}:undefined}
       caption="Punto di nuova falesia approvato dalla community" height="min(66vh,640px)"/>:
       <p>Coordinate non disponibili.</p>}
      <p className="cb-climb-map-note">Coordinate inserite dalla community e revisionate.
        Non attestano l'accesso, la sicurezza o la posizione di ogni via.</p>
    </section>
   </div>}>
   <nav className="cb-climb-trail"><a href="/falesie/">Falesie</a> / {selected.name}</nav>
   <div className="cb-climb-dossier-cover"><ClimbingVectorCover/>
     <small>ILLUSTRAZIONE VETTORIALE · SCHEDA COMMUNITY</small></div>
   <header className="cb-climb-dossier-hero">
     <span className="cb-climb-label">FALESIA / COMMUNITY REVISIONATA · V{state.version}</span>
     <h1>{selected.name}</h1>
     <p>Questa falesia è stata proposta da un utente e revisionata: non fa ancora
       parte del catalogo ufficiale G1. Nomi, posizioni e caratteristiche sono
       registrati con storico delle modifiche.</p>
   </header>
   <section className="cb-climb-detail-section">
    <DetailSectionHeading kicker="INFORMAZIONI PROPOSTE" title="Dati della falesia"/>
    <DetailFacts rows={rows}/>
    <p className="cb-climb-detail-footnote">I valori mancanti non sono stati stimati.</p>
   </section>
   <ClimbingContributionPanel selected={selected} sitePoint={sitePoint}
     mapPicked={point} onPickModeChange={setPicking} onSignIn={()=>setAuthOpen(true)}/>
   {catalog&&<ClimbingIdentityProposalPanel state={state} catalog={catalog}
     links={links} onSignIn={()=>setAuthOpen(true)}/>}
  </DetailLayout>
  {authOpen&&<AuthModal onClose={()=>setAuthOpen(false)}/>}
 </div>;
}
