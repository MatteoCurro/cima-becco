import { AtlasIcon } from './AtlasIcon';
import { lazy, Suspense, useEffect, useState } from 'react';
import { SUPABASE_CONFIGURED, supabase, fetchCommunityRoutes } from '../lib/api';
import { loadRouteManifest } from '../lib/routeTiles';
import { loadPublicFavoriteTitles } from '../lib/publicFavoriteTitles';
import { ProfileCoverImage,PROFILE_COVER_ENABLED } from './ProfileCover';
import {canonicalFavoritesEnabled,readPublicCanonicalFavorites,canonicalEntityHref,canonicalKindLabel} from '../lib/canonicalFavorites';
import { routeLink } from '../lib/routes';
import { useHash } from '../lib/accountRoute';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { usePageTitle } from '../lib/pageTitle';
import type { Route } from '../types';
import '../alpineAtlas.css';
import {ClimbingContributionHistory} from './ClimbingContributionHistory';
import {ProfileTemplate, type PublicProfileActivity} from '../cimabecco-v1/ProfileTemplate';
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
  const username = handleFromHash(useHash());
  return <PublicProfileView key={username ?? ''} username={username} />;
}

function PublicProfileView({username}: {username: string | null}) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  usePageTitle(username ? 'Profilo di ' + username : 'Profili Cima Becco');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setMissing(false);
    setProfile(null);

    if (!SUPABASE_CONFIGURED || !username) {
      setLoading(false);
      setMissing(true);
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
      if (!active) return;
      setProfile({
        username: data.display_name,
        bio: data.bio || '',
        saved,
        userId:data.user_id,
        coverPath:data.cover_path??null,
      });
    })()
      .catch(() => { if (active) setMissing(true); })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [username]);

  // Solo la proiezione pubblica gia' autorizzata dalla query sopra entra nel
  // nuovo tema: non richiedere nuove tabelle o GPS dei visitatori.
  const v1Design=typeof document!=='undefined'&&
    document.documentElement.classList.contains('cb-cimabecco-v1');
  if(v1Design&&profile){
    return <div className="cbv1-public-profile-page">
      <ProfileTemplate title={profile.username}
        cover={PROFILE_COVER_ENABLED&&profile.coverPath?<ProfileCoverImage ownerId={profile.userId} path={profile.coverPath}/>:undefined}
        summary={profile.bio||'Il diario rimane privato, salvo scelta esplicita.'}
        history={<ClimbingContributionHistory userId={profile.userId} publicOnly/>}
        activities={profile.saved}
        renderPreview={item => item.atlasSlug ? <Suspense fallback={<div className="cbv1-profile__map-state" role="status">Caricamento della mappa…</div>}>
          <AtlasRoutePreview key={item.atlasSlug} slug={item.atlasSlug} />
        </Suspense> : null}/>
    </div>;
  }
  return (
    <div className="cb-atlas-page">
      <SiteHeader center={null} compact sticky />
      <main className="cb-atlas-shell cb-public-profile-page">
        <div className="cb-atlas-overline">CIMA BECCO / PROFILI PUBBLICI</div>
        {loading ? <p>Carico il profilo pubblico…</p> : profile ? (
          <>
            <h1>{profile.username}</h1>
            <p className="cb-atlas-lead">{profile.bio || 'Il profilo è pubblico; il diario e le attività restano privati salvo scelta dell’utente.'}</p>
            {profile.userId&&<ClimbingContributionHistory userId={profile.userId!} publicOnly/>}
            {profile.saved.length > 0 && (
              <section className="cb-atlas-nearby">
                <h2>PERCORSI SALVATI E CONDIVISI <span>{profile.saved.length}</span></h2>
                <div className="cb-atlas-routes">
                  {profile.saved.map(item=>item.href
                    ? <a key={item.id} href={item.href}>
                        <strong>{item.name}</strong>
                        <span>{item.detail} <AtlasIcon name="arrow-up-right" size={14}/></span>
                      </a>
                    : <div key={item.id}><strong>{item.name}</strong> <span>{item.detail}</span></div>)}
                </div>
              </section>
            )}
          </>
        ) : (
          <div className="cb-atlas-empty">
            <h1>QUI NON C’È NESSUNO. ANCORA.</h1>
            <p>{SUPABASE_CONFIGURED
              ? 'Il profilo non esiste o è stato impostato come privato dal proprietario.'
              : 'I profili sono in preparazione. Nessun dato personale è pubblicato senza consenso.'}</p>
            <a href="#routes">Esplora i sentieri <AtlasIcon name="arrow-up-right" size={14}/></a>
          </div>
        )}
        {missing && SUPABASE_CONFIGURED && (
          <p className="cb-atlas-sourcing">I contenuti privati non sono accessibili pubblicamente.</p>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
