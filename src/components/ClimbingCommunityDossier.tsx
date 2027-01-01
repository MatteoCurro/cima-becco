import {useMemo,useState} from 'react';
import {DetailFacts,DetailSectionHeading} from './DetailPrimitives';
import {DossierPageShell} from '../cimabecco-v1/DossierPageShell';
import {DossierHero} from '../cimabecco-v1/DossierTemplate';
import {AlpineAtlasMap} from './AlpineAtlasMap';
import {AuthModal} from './AuthModal';
import {ClimbingVectorCover} from './ClimbingVectorCover';
import {ClimbingContributionPanel} from './ClimbingContributionPanel';
import {ClimbingCommunityGallery} from './ClimbingCommunityGallery';
import {ClimbingCommunityChildren} from './ClimbingCommunityChildren';
import {CLIMBING_FIELDS,type ClimbingState} from '../lib/climbingContributions';

export function ClimbingCommunityDossier({state}:{state:ClimbingState}){
 const [wallVersion,setWallVersion]=useState(0);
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
  <DossierPageShell category="falesie" scrollStage backHref="/falesie/" backLabel="Tutte le falesie"
   stageLabel={'Mappa della nuova falesia '+selected.name}
   stage={<div className="cb-climb-map-column" id="cb-community-map">
    <section className="cb-climb-map-frame">
      <span className="cb-climb-label">ATLANTE / FALESIA COMMUNITY</span>
      <h2>Posizione condivisa dalla community</h2>
      {sitePoint?<AlpineAtlasMap places={[]} kind="borgo"
       selectedPoint={{...sitePoint,name:selected.name,icon:'mountain'}}
       naturalPoints={point?[{slug:'community-draft-coordinate',name:'Punto scelto (da verificare)',
         lat:point.lat,lng:point.lng,subtype:'draft'}]:[]}
       onCoordinatePick={picking?newPoint=>{setPoint(newPoint);setPicking(false);}:undefined}
       caption="Posizione condivisa della falesia" height="min(66vh,640px)"/>:
       <p>Coordinate non disponibili.</p>}
    </section>
   </div>}>
   <nav className="cb-climb-trail"><a href="/falesie/">Falesie</a> / {selected.name}</nav>
   <DossierHero eyebrow={'FALESIA / COMMUNITY · V'+state.version}
     title={selected.name}
     summary={<>Questa falesia è stata condivisa da un utente: i dati non sono verificati automaticamente. Le modifiche restano tracciate e possono essere revocate.{sitePoint&&<div><a className="cb-climb-location-link" href="#cb-community-map">⌖ Vedi la posizione sulla mappa →</a></div>}</>}/>
   <ClimbingCommunityGallery key={selected.id} siteId={selected.id} routes={[]} onPublished={()=>setWallVersion(v=>v+1)} onSignIn={()=>setAuthOpen(true)}/>
   <div className="cb-climb-dossier-cover"><ClimbingVectorCover/>
     <small>ILLUSTRAZIONE VETTORIALE · SCHEDA COMMUNITY</small></div>
   <section className="cb-climb-detail-section">
    <DetailSectionHeading kicker="INFORMAZIONI PROPOSTE" title="Dati della falesia"/>
    <DetailFacts rows={rows}/>
    <p className="cb-climb-detail-footnote">I valori mancanti non sono stati stimati.</p>
   </section>
   <ClimbingCommunityChildren key={wallVersion} parentId={selected.id} onSignIn={()=>setAuthOpen(true)}/>
   <ClimbingContributionPanel selected={selected} sitePoint={sitePoint}
     mapPicked={point} onPickModeChange={setPicking} onSignIn={()=>setAuthOpen(true)}/>
  </DossierPageShell>
  {authOpen&&<AuthModal onClose={()=>setAuthOpen(false)}/>}
 </div>;
}
