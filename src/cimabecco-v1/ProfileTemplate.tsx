import { AtlasIcon } from '../components/AtlasIcon';
import type { ReactNode } from 'react';
import { DossierTemplate } from './DossierTemplate';
import { DossierPageShell } from './DossierPageShell';
import { useActivitySpotlight } from './ActivitySpotlight';
import {activityName,displayCommunityTitle} from '../lib/communityTracks';
import {ProfileTrackPhoto} from '../components/ProfileTrackPhoto';

/** All records in this component must already pass the public projection RLS.
 * It never fetches a route, profile, photo or GPS coordinate itself. */
export type PublicProfileActivity = {
  id:string;
  name:string;
  href?:string;
  detail?:string;
  /** Only a slug already present in the public Atlas manifest. Never a private GPX. */
  atlasSlug?:string;
  date?:string;
};
export function ProfileTemplate({
  title, summary, activities, feed = [], feedAvailable = true, history, renderPreview, cover, actions, tracks = [],
}:{
  title:string;
  summary:ReactNode;
  activities:readonly PublicProfileActivity[];
  feed?:readonly PublicProfileActivity[];
  feedAvailable?:boolean;
  tracks?:readonly {id:string;title:string;activity:string;created_at?:string;photo_path?:string}[];
  history?:ReactNode;
  cover?:ReactNode;
  actions?:ReactNode;
  renderPreview?:(activity:PublicProfileActivity)=>ReactNode;
}){
  const spotlight=useActivitySpotlight(activities,item=>item.id);
  const selected=spotlight.activeItem;
  const timeline=[...feed,...tracks.map(track=>({id:'track:'+track.id,name:displayCommunityTitle(track.title),href:'/#attivita/'+track.id,detail:activityName(track.activity)+' · Traccia condivisa',date:track.created_at}))].sort((a,b)=>(b.date??'').localeCompare(a.date??''));
  const progress=feed.length+tracks.length;
  const rank=progress>=20?'Stambecco navigato':progress>=10?'Gambe di sentiero':progress>=3?'Scarponi rodati':'Esploratore in partenza';
  const preview=selected?renderPreview?.(selected):null;
  const stage=selected&&preview?<div className="cbv1-profile__map-preview">
    {preview}
    <div className="cbv1-profile__map-caption">
      <strong>Preferito condiviso</strong>
      <p>Tracciato pubblico dell’Atlante, non posizione o attività svolta dall’utente.</p>
      {selected.href&&<a href={selected.href}>Apri scheda</a>}
      <div><button type="button" className="cbv1-profile__reset" onClick={spotlight.showCover}>Mostra copertina</button></div>
    </div>
  </div>:<div className="cbv1-profile__stage" aria-live="polite">
    {!selected&&cover}
    <span className="cbv1-profile__stage-kicker">
      {selected?'PREFERITO CONDIVISO':'PROFILO PUBBLICO / CIMA BECCO'}
    </span>
    {!selected&&<span className="cb-profile-stage-avatar" aria-hidden="true">{title.slice(0,1).toUpperCase()}</span>}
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
      onFocus={()=>spotlight.preview(item.id)}>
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
      identityMedia={<span className="profile-avatar placeholder" aria-hidden="true" style={{width:64,height:64}}>{title.slice(0,1).toUpperCase()}</span>}
      metrics={<div className="cb-profile-public-metrics"><span><strong>{feed.length}</strong><small>attività condivise</small></span><span><strong>{tracks.length}</strong><small>tracce pubbliche</small></span><span><strong>{activities.length}</strong><small>preferiti</small></span></div>}
      actions={actions}
      sections={[
        {id:'cbv1-profile-progress',eyebrow:'IL TUO PASSAPORTO DI MONTAGNA',title:'OGNI USCITA CONTA.',content:<div className="cb-profile-rank"><span>✦ LIVELLO COMMUNITY</span><strong>{rank}</strong><p>{progress} tra attività e tracce visibili sul profilo. Il livello racconta i contenuti condivisi, non la capacità tecnica.</p><div className="cb-profile-rank__badges"><span>{tracks.length?'✓':'○'} Prima traccia</span><span>{feed.length?'✓':'○'} Prima attività</span><span>{progress>=10?'✓':'○'} Dieci storie</span></div></div>},
        ...(tracks.length?[{id:'cbv1-profile-tracks',title:'LE TRACCE CONDIVISE.',content:<div className="cb-profile-tracks">{tracks.map(track=><a className="cb-profile-track" href={'/#attivita/'+track.id} key={track.id}>{track.photo_path&&<ProfileTrackPhoto path={track.photo_path}/>}<span><strong>{displayCommunityTitle(track.title)}</strong><small>{activityName(track.activity)} · GPX della community</small></span></a>)}</div>}]:[]),
        {id:'cbv1-profile-feed',eyebrow:'DIARIO PUBBLICO',title:'STORIE E ATTIVITÀ.',content:timeline.length?<ol className="cbv1-profile__activities">{timeline.map(item=><li className="cbv1-profile__activity cbv1-profile__activity--feed" key={item.id}>
          {item.href?<a href={item.href}><strong>{item.name}</strong><small>{item.detail}{item.date?' · '+new Date(item.date).toLocaleDateString('it-IT'):''}</small></a>:<span className="cbv1-profile__activity-info"><strong>{item.name}</strong><small>{item.detail}{item.date?' · '+new Date(item.date).toLocaleDateString('it-IT'):''}</small></span>}
        </li>)}</ol>:<p>{feedAvailable?'Nessuna attività condivisa per ora.':'Diario pubblico temporaneamente non disponibile.'}</p>},
        ...(history?[{id:'cbv1-profile-contributions',eyebrow:'CONTRIBUTI VISIBILI',
          title:'CONTRIBUTI PUBBLICATI.',content:history}]:[]),
        ...(activities.length?[{id:'cbv1-profile-activities',eyebrow:'PREFERITI CONDIVISI',
          title:'PREFERITI SALVATI.',content:<><p>{activities.length} preferiti condivisi mostrati. Non sono attività registrate.</p>{activityContent}</>}]:[]),
      ]}/>
  </DossierPageShell>;
}
