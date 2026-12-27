import { lazy, Suspense, useEffect, useState } from 'react';
import { SUPABASE_CONFIGURED, supabase, fetchCommunityRoutes } from '../lib/api';
import { loadRouteManifest } from '../lib/routeTiles';
import { loadPublicFavoriteTitles } from '../lib/publicFavoriteTitles';
import { ProfileCoverImage,PROFILE_COVER_ENABLED } from './ProfileCover';
import {canonicalFavoritesEnabled,readPublicCanonicalFavorites,canonicalEntityHref,canonicalKindLabel} from '../lib/canonicalFavorites';
import { routeLink } from '../lib/routes';
import { useHash } from '../lib/accountRoute';
import { usePageTitle } from '../lib/pageTitle';
import type { Route } from '../types';
import {ClimbingContributionHistory} from './ClimbingContributionHistory';
import {ProfileTemplate, type PublicProfileActivity} from '../cimabecco-v1/ProfileTemplate';
import {DossierPageShell} from '../cimabecco-v1/DossierPageShell';
import {DossierTemplate} from '../cimabecco-v1/DossierTemplate';
import {loadCuratedClimbing} from '../lib/climbingCurated';
import {buildClimbingPermalinks} from '../lib/climbingPermalinks.mjs';
import {ferrataHref,loadFerrataDossiers} from '../lib/ferrataRelease';
import {loadReviewedVieferrate} from '../lib/ferrataVieferrateReviewed';
import {ProfileSocialActions} from './ProfileSocialActions';
const AtlasRoutePreview = lazy(() => import('./AtlasRoutePreview'));

/** Public nickname and bio projection; privacy opt-out remains authoritative.
 * Never query the private profiles or private completion tables.
 */
interface PublishedProfile {
  display_name: string;
  bio: string;
  user_id: string;
  show_saved_routes: boolean;
  cover_path?: string|null;
}
interface PublicProfile {
  username: string;
  bio: string;
  saved: PublicProfileActivity[];
  userId: string;
  coverPath?:string|null;
  feed:PublicProfileActivity[];
  feedAvailable:boolean;
  tracks:{id:string;title:string;activity:string;created_at?:string;photo_path?:string}[];
}
type SharedActivity={kind:'trail'|'ferrata'|'climbing_route';entity_id:string;completed_at:string};
function isSharedActivity(row:Record<string,unknown>):row is Record<string,unknown>&SharedActivity {
  return ['trail','ferrata','climbing_route'].includes(String(row.kind))&&typeof row.entity_id==='string'&&typeof row.completed_at==='string'&&!Number.isNaN(Date.parse(row.completed_at));
}

function handleFromHash(hash: string): string | null {
  try {
    if (!hash.startsWith('#profilo/')) return null;
    const handle = decodeURIComponent(hash.slice('#profilo/'.length));
    return /^[A-Za-z0-9_.-]{3,24}$/.test(handle) ? handle : null;
  } catch {
    return null;
  }
}

export function PublicProfilePage() {
  const hash=useHash();
  if(hash==='#profilo'||hash==='#profilo/')return <PublicProfilesLanding/>;
  const username=handleFromHash(hash);
  return <PublicProfileView key={username ?? ''} username={username}/>;
}

function PublicProfileStage({kicker,title,copy}:{kicker:string;title:string;copy:string}){
  return <div className="cbv1-profile__stage"><span className="cbv1-profile__stage-kicker">{kicker}</span>
    <strong>{title}</strong><p>{copy}</p></div>;
}
function PublicProfilesLanding(){
  usePageTitle('Il mio Becco');
  return <div className="cbv1-profile-state"><DossierPageShell category="routes"
    backHref="/#map" backLabel="Torna all’Atlante" railLabel="Il mio Becco"
    stageLabel="Presentazione di Il mio Becco"
    stage={<PublicProfileStage kicker="COMMUNITY / CIMA BECCO" title="La montagna, come la vivi tu."
      copy="Salva ciò che vuoi ritrovare. Pubblica soltanto ciò che scegli."/>}>
    <DossierTemplate eyebrow="IL MIO BECCO" title="Il tuo spazio. Senza rumore."
      summary="Attività, preferiti e contributi in un’unica interfaccia. Il diario rimane privato; il profilo pubblico è una scelta separata."
      actions={<div className="cbv1-profile-landing__actions"><a href="/#account">Apri Il mio Becco</a><a href="/#settings/profile">Gestisci profilo pubblico</a></div>}
      sections={[
        {id:'profilo-pubblico',eyebrow:'PROFILO PUBBLICO',title:'MOSTRA SOLO QUELLO CHE SCEGLI.',content:<p>Nickname, biografia, contributi e tracce condivise. Le attività che scegli di mantenere private non compaiono nel profilo pubblico.</p>},
        {id:'diario-privato',eyebrow:'DIARIO',title:'IL RESTO RIMANE TUO.',content:<p>Registrazioni e statistiche restano nella tua area personale. Per ogni GPX puoi scegliere se condividerlo o mantenerlo privato.</p>},
      ]}/>
  </DossierPageShell></div>;
}
function PublicProfileState({loading=false}:{loading?:boolean}){
  const title=loading?'Caricamento del profilo…':'QUI NON C’È NESSUNO. ANCORA.';
  const copy=loading?'Stiamo leggendo la proiezione pubblica autorizzata.':'Il profilo non esiste oppure il proprietario ha scelto di mantenerlo privato.';
  return <div className="cbv1-profile-state"><DossierPageShell category="routes"
    backHref="/#profilo" backLabel="Il mio Becco" railLabel={title}
    stageLabel="Stato del profilo pubblico"
    stage={<PublicProfileStage kicker="PROFILO PUBBLICO" title={loading?'Un momento.':'Nessun dato esposto.'} copy={copy}/>}>
    <DossierTemplate eyebrow="COMMUNITY / PROFILO PUBBLICO" title={title} summary={copy}
      actions={!loading?<div className="cbv1-profile-landing__actions"><a href="/#profilo">Scopri Il mio Becco</a><a href="/#routes">Esplora i percorsi</a></div>:undefined}
      sections={[]}/>
  </DossierPageShell></div>;
}

function PublicProfileView({username}: {username: string | null}) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  usePageTitle(username ? 'Profilo di ' + username : 'Profili Cima Becco');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setProfile(null);

    if (!SUPABASE_CONFIGURED || !username) {
      setLoading(false);
      return;
    }

    void (async () => {
      // Only rows explicitly declared public pass the server-side RLS policy.
      // Never query public.profiles: its private accounts must not be enumerable.
      const { data, error } = await supabase
        .from('cima_public_profiles')
        .select('user_id,display_name,bio,show_saved_routes'+(PROFILE_COVER_ENABLED?',cover_path':''))
        .eq('display_name', username)
        .eq('is_public', true)
        .maybeSingle<PublishedProfile>();
      if (error || !data) throw new Error('Profilo non pubblicato');

      let saved: PublicProfileActivity[] = [];
      if (data.show_saved_routes) {
        const { data: rows, error: savedError } = await supabase
          .from('cima_public_saved_routes')
          .select('route_slug')
          .eq('user_id', data.user_id)
          .limit(200);
        // The optional list may be unavailable; it must not hide an otherwise public profile.
        const slugs = savedError ? [] : [...new Set((rows ?? []).map(row=>row.route_slug)
          .filter(slug=>typeof slug==='string' && /^[a-z0-9-]{1,160}$/.test(slug)))];
        if (slugs.length) {
          const [manifest, publicTitles] = await Promise.all([
            loadRouteManifest().catch(()=>null), loadPublicFavoriteTitles(slugs),
          ]);
          const isAtlas = (slug: string) => Boolean(manifest && Object.prototype.hasOwnProperty.call(manifest.lookup,slug));
          // Reuse the optional legacy public archive only for non-Atlas favorites.
          const community = slugs.some(slug=>!isAtlas(slug))
            ? await fetchCommunityRoutes().catch(()=>[] as Route[]) : [];
          const communityBySlug = new Map(community.filter(route => route.source === 'community' && !route.held && !route.rejected).map(route=>[route.slug,route]));
          saved=slugs.map((slug, index)=>{
            const route=communityBySlug.get(slug);
            if (isAtlas(slug)) return {
              id:slug, name:publicTitles.get(slug) ?? ('Percorso salvato '+(index+1)), href:routeLink(slug), atlasSlug:slug,
              detail:'Apri la scheda del sentiero',
            };
            if (route) return {
              id:slug, name:route.name, href:routeLink(slug,false),
              detail: (route.distanceM/1000).toFixed(1)+' km · dati del percorso',
            };
            return {id:slug,name:'Percorso salvato '+(index+1),detail:'Scheda non disponibile'};
          });
        }
      }
      if(canonicalFavoritesEnabled()){
        const entities=await readPublicCanonicalFavorites(data.user_id).catch(()=>[]);
        saved.push(...entities.map(row=>({id:'entity:'+row.entity_id,name:row.display_name,href:canonicalEntityHref(row),detail:canonicalKindLabel(row.kind)})));
      }
      let feed:PublicProfileActivity[]=[];
      let shared:Record<string,unknown>[]=[];
      let feedAvailable=false;
      try{const response=await supabase.rpc('cima_profile_activity',{p_user:data.user_id});
        if(!response.error&&Array.isArray(response.data)){shared=response.data;feedAvailable=true;}
      }catch{/* Feed is optional until the public projection is installed. */}
      if(shared.length){
        const valid=shared.filter(isSharedActivity);
        const [titles,climbing,ferratas,reviewed]=await Promise.all([
          loadPublicFavoriteTitles(valid.filter(r=>r.kind==='trail').map(r=>r.entity_id)).catch(()=>new Map<string,string>()),
          valid.some(r=>r.kind==='climbing_route')?loadCuratedClimbing().catch(()=>null):Promise.resolve(null),
          valid.some(r=>r.kind==='ferrata')?loadFerrataDossiers().catch(()=>null):Promise.resolve(null),
          valid.some(r=>r.kind==='ferrata')?loadReviewedVieferrate().catch(()=>null):Promise.resolve(null),
        ]);
        const climbNames=new Map((climbing?.records??[]).map(r=>[r.id,r.name]));
        const climbLinks=climbing?buildClimbingPermalinks(climbing.records):null;
        const ferrataNames=new Map([...(ferratas??[]),...(reviewed??[])].map(r=>[r.slug,r.name]));
        feed=valid.map(r=>({id:r.kind+':'+r.entity_id,date:r.completed_at,
          name:r.kind==='trail'?titles.get(r.entity_id)??'Sentiero':r.kind==='ferrata'?ferrataNames.get(r.entity_id)??'Ferrata':climbNames.get(r.entity_id)??'Via di arrampicata',
          detail:r.kind==='trail'?'Sentiero completato':r.kind==='ferrata'?'Ferrata completata':'Via registrata',
          href:r.kind==='trail'&&titles.has(r.entity_id)?routeLink(r.entity_id):r.kind==='ferrata'&&ferrataNames.has(r.entity_id)?ferrataHref(r.entity_id):r.kind==='climbing_route'?climbLinks?.byRecord.get(r.entity_id)?.path:undefined,
        }));
      }
      let tracks:{id:string;title:string;activity:string;created_at?:string;photo_path?:string}[]=[];
      try{const response=await supabase.from('cima_community_tracks').select('id,title,activity,created_at').eq('owner_id',data.user_id).eq('visible',true).order('created_at',{ascending:false}).limit(100);
        if(!response.error&&Array.isArray(response.data))tracks=response.data;
      }catch{/* La sezione tracce è facoltativa fino all'attivazione. */}
      if(tracks.length){try{const result=await supabase.from('cima_community_track_photos').select('track_id,storage_path').in('track_id',tracks.slice(0,12).map(t=>t.id)).eq('status','approved').order('created_at',{ascending:true});
        if(!result.error&&Array.isArray(result.data)){const first=new Map<string,string>();for(const p of result.data)if(!first.has(p.track_id))first.set(p.track_id,p.storage_path);tracks=tracks.map(t=>({...t,photo_path:first.get(t.id)}));}
      }catch{/* Il profilo rimane consultabile anche senza anteprime fotografiche. */}}
      if (!active) return;
      setProfile({
        username: data.display_name,
        bio: data.bio || '',
        saved,
        userId:data.user_id,
        coverPath:data.cover_path??null,
        feed,
        feedAvailable,
        tracks,
      });
    })()
      .catch(() => undefined)
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [username]);

  if(profile){
    return <div className="cbv1-public-profile-page">
      <ProfileTemplate title={profile.username}
        cover={PROFILE_COVER_ENABLED&&profile.coverPath?<ProfileCoverImage ownerId={profile.userId} path={profile.coverPath}/>:undefined}
        summary={profile.bio||'Il diario rimane privato, salvo scelta esplicita.'}
        history={<ClimbingContributionHistory userId={profile.userId} publicOnly/>}
        activities={profile.saved}
        feed={profile.feed}
        feedAvailable={profile.feedAvailable}
        actions={<ProfileSocialActions userId={profile.userId}/>}
        tracks={profile.tracks}
        renderPreview={item => item.atlasSlug ? <Suspense fallback={<div className="cbv1-profile__map-state" role="status">Caricamento della mappa…</div>}>
          <AtlasRoutePreview key={item.atlasSlug} slug={item.atlasSlug} />
        </Suspense> : null}/>
    </div>;
  }
  return <PublicProfileState loading={loading}/>;

}
