import { AtlasIcon } from './AtlasIcon';
import { useEffect, useState } from 'react';
import { SUPABASE_CONFIGURED, supabase, fetchCommunityRoutes } from '../lib/api';
import { SiteFooter, SiteHeader } from './SiteChrome';
import {useHash} from '../lib/accountRoute';
import { usePageTitle } from '../lib/pageTitle';
import type { Route } from '../types';
import '../alpineAtlas.css';
import {ClimbingContributionHistory} from './ClimbingContributionHistory';
import {ProfileTemplate, type PublicProfileActivity} from '../cimabecco-v1/ProfileTemplate';

/** Public nickname and bio projection; privacy opt-out remains authoritative.
 * Never query the private profiles or private completion tables.
 */
interface PublishedProfile {
  display_name: string;
  bio: string;
  user_id: string;
  show_saved_routes: boolean;
}
interface PublicProfile {
  username: string;
  bio: string;
  saved: string[];
  userId: string;
}

function handleFromHash(hash: string): string | null {
  try {
    const handle = decodeURIComponent(hash.replace(/^#profilo\//, '')).slice(0, 80);
    return /^[A-Za-z0-9_.-]{3,24}$/.test(handle) ? handle : null;
  } catch {
    return null;
  }
}

export function PublicProfilePage() {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const hash=useHash();
  const username = hash.startsWith('#profilo/')?handleFromHash(hash):null;
  const shown=profile?.username===username?profile:null;
  usePageTitle(username ? 'Profilo di ' + username : 'Profili Cima Becco');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setMissing(false);
    setProfile(null);
    setRoutes([]);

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
        .select('user_id,display_name,bio,show_saved_routes')
        .eq('display_name', username)
        .eq('is_public', true)
        .maybeSingle<PublishedProfile>();
      if (error || !data) throw new Error('Profilo non pubblicato');

      let saved: string[] = [];
      if (data.show_saved_routes) {
        const { data: rows, error: savedError } = await supabase
          .from('cima_public_saved_routes')
          .select('route_slug')
          .eq('user_id', data.user_id)
          .limit(200);
        if (!savedError) saved = (rows ?? []).map((row) => row.route_slug);
      }
      // Existing community route archive is optional and unrelated to Atlas.
      const community = saved.length ? await fetchCommunityRoutes().catch(() => []) : [];
      if (!active) return;
      setRoutes(community);
      setProfile({
        username: data.display_name,
        bio: data.bio || '',
        saved,
        userId:data.user_id,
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
  if(v1Design&&shown){
    const publicActivities:PublicProfileActivity[]=shown.saved.map(slug=>{
      const route=routes.find(item=>item.slug===slug);
      return {
        id:slug, name:route?.name||'Percorso non disponibile',
        href:route?'#route/'+encodeURIComponent(slug):undefined,
        detail:route?(route.distanceM/1000).toFixed(1)+' km · lunghezza del percorso':
          'Percorso salvato · scheda non disponibile',
      };
    });
    return <div className="cbv1-public-profile-page">
      <ProfileTemplate title={shown.username}
        summary={shown.bio||'Il diario rimane privato, salvo scelta esplicita.'}
        history={<ClimbingContributionHistory userId={shown.userId} publicOnly/>}
        activities={publicActivities}/>
    </div>;
  }
  return (
    <div className="cb-atlas-page">
      <SiteHeader sticky />
      <main className="cb-atlas-shell cb-public-profile-page">
        <div className="cb-atlas-overline">CIMA BECCO / PROFILI PUBBLICI</div>
        {loading ? <p>Carico il profilo pubblico…</p> : shown ? (
          <>
            <h1>{shown.username}</h1>
            <p className="cb-atlas-lead">{shown.bio || 'Il profilo è pubblico; il diario e le attività restano privati salvo scelta dell’utente.'}</p>
            {shown.userId&&<ClimbingContributionHistory userId={shown.userId!} publicOnly/>}
            {shown.saved.length > 0 && (
              <section className="cb-atlas-nearby">
                <h2>PERCORSI SALVATI E CONDIVISI <span>{shown.saved.length}</span></h2>
                <div className="cb-atlas-routes">
                  {shown.saved.map((slug) => {
                    const route = routes.find((r) => r.slug === slug);
                    return (
                      route ? <a key={slug} href={'#route/' + encodeURIComponent(slug)}>
                        <strong>{route.name}</strong>
                        <span>{(route.distanceM / 1000).toFixed(1)} km <AtlasIcon name="arrow-up-right" size={14}/></span>
                      </a> : <p key={slug}>Percorso salvato · scheda non disponibile</p>
                    );
                  })}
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
