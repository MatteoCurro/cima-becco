import { AtlasIcon } from '../components/AtlasIcon';
import type { ReactNode } from 'react';
import { DossierTemplate } from './DossierTemplate';
import { DossierPageShell } from './DossierPageShell';
import { useActivitySpotlight } from './ActivitySpotlight';

/** All records in this component must already pass the public projection RLS.
 * It never fetches a route, profile, photo or GPS coordinate itself. */
export type PublicProfileActivity = {
  id:string;
  name:string;
  href?:string;
  detail?:string;
};
export function ProfileTemplate({
  title, summary, activities, history,
}:{
  title:string;
  summary:ReactNode;
  activities:readonly PublicProfileActivity[];
  history?:ReactNode;
}){
  const spotlight=useActivitySpotlight(activities,item=>item.id);
  const selected=spotlight.activeItem;
  const stage=<div className="cbv1-profile__stage" aria-live="polite">
    <span className="cbv1-profile__stage-kicker">
      {selected?'PREFERITO CONDIVISO':'PROFILO PUBBLICO / CIMA BECCO'}
    </span>
    <strong>{selected?selected.name:title}</strong>
    <p>{selected
      ?selected.detail||'Percorso salvato volontariamente; non è un’uscita registrata.'
      :'Qui trovi solo i contenuti che questa persona ha scelto di rendere visibili.'}</p>
    {selected&&<button type="button" className="cbv1-profile__reset"
      onClick={spotlight.showCover}>Mostra copertina</button>}
  </div>;
  const activityContent=<div className="cbv1-profile__activities"
    onPointerLeave={spotlight.onListPointerLeave} onBlur={spotlight.onListBlur}>
    {activities.map(item=><div key={item.id} className="cbv1-profile__activity"
      onPointerEnter={event=>spotlight.onRowPointerEnter(event,item.id)}
      onFocus={()=>spotlight.select(item.id)}>
      <button type="button" aria-pressed={spotlight.activeId===item.id}
        onClick={()=>spotlight.select(item.id)}
        aria-label={'Mostra anteprima di '+item.name}><AtlasIcon name="eye" size={16}/></button>
      {item.href ? <a href={item.href}>
        <strong>{item.name}</strong>
        <small>{item.detail || 'Percorso salvato e condiviso'}</small>
      </a> : <span className="cbv1-profile__activity-info">
        <strong>{item.name}</strong>
        <small>{item.detail || 'Scheda non disponibile'}</small>
      </span>}
      {item.href && <span aria-hidden="true"><AtlasIcon name="arrow-up-right" size={14}/></span>}
    </div>)}
  </div>;
  return <DossierPageShell category="routes" stage={stage}
    stageLabel={selected?'Anteprima preferito condiviso':'Copertina del profilo pubblico'}
    railLabel={'Profilo pubblico di '+title}
    backHref="/#routes" backLabel="Esplora Cima Becco">
    <DossierTemplate eyebrow="COMMUNITY / PROFILO PUBBLICO"
      title={title} summary={summary}
      sections={[
        ...(history?[{id:'cbv1-profile-contributions',eyebrow:'CONTRIBUTI VISIBILI',
          title:'CONTRIBUTI PUBBLICATI.',content:history}]:[]),
        ...(activities.length?[{id:'cbv1-profile-activities',eyebrow:'PREFERITI CONDIVISI',
          title:'PERCORSI SALVATI.',content:activityContent}]:[]),
      ]}/>
  </DossierPageShell>;
}
