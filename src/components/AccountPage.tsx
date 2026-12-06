import { AtlasIcon } from './AtlasIcon';
import { useState } from 'react';
import { COMMUNITY_ARCHIVE_ENABLED, errorText } from '../lib/api';
import { accountHref, useAccountRoute, useHash } from '../lib/accountRoute';
import { acceptSuggestedUsername, useAuthUser } from '../lib/auth';
import { useMyRoutes } from '../lib/myRoutes';
import { AccountIdentity } from './AccountIdentity';
import { Breadcrumb } from './AccountParts';
import { AccountRoutes } from './AccountRoutes';
import { AccountSaved } from './AccountSaved';
import { AccountStats } from './AccountStats';
import { AccountCompleted } from './AccountCompleted';
import {ClimbingContributionHistory} from './ClimbingContributionHistory';
import {ClimbingModerationPanel} from './ClimbingModerationPanel';
import { AuthModal } from './AuthModal';
import { DossierPageShell } from '../cimabecco-v1/DossierPageShell';
import { PublicProfileSettings } from './PublicProfileSettings';
import { GPX_CONTRIBUTION_ENABLED } from './gpxContributionApi';

import {MyContentAccountNav,MyContentAssignments,MyContentDesk,myContentView} from './MyContentAccount';

const contentDeskEnabled = import.meta.env.VITE_EDITORIAL_ACCOUNT_WORKSPACE_ENABLED === 'true';

const VIEW_LABEL = { routes: 'Your routes', stats: 'Stats', saved: 'Saved' } as const;

/**
 * The profile (#account…): an identity card on the left and one panel on the
 * right (your routes, stats or saved), each with its own address.
 */
export function AccountPage() {
  const user = useAuthUser();
  const route = useAccountRoute();
  const { routes, error, reload } = useMyRoutes();
  const [authOpen, setAuthOpen] = useState(false);
  const [acceptingName, setAcceptingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const view = route.page === 'account' ? route.view : 'routes';

  const content = myContentView(useHash());
  const overview = view==='routes' && content==='overview';
  const label = content==='assignments'?'Schede assegnate':content==='contributions'?'Proposte e contributi':VIEW_LABEL[view];

  // Avoid a second navigation and the Atlas cover when managing account content.
  if(contentDeskEnabled&&user&&content!=='overview')
    return <MyContentDesk key={user.id+':'+content} accountId={user.id} view={content}/>;

  return (
    <div className="cbv1-account-page">
      <DossierPageShell category="routes" backHref="/#routes" backLabel="Esplora Cima Becco"
        railLabel="Il mio Becco" stageLabel="Copertina del profilo privato"
        stage={<div className="cbv1-profile__stage">
          <span className="cbv1-profile__stage-kicker">COMMUNITY / IL MIO BECCO</span>
          <strong>{user?'@'+user.username:'Il mio Becco.'}</strong>
          <p>Identità, attività e contributi. Le informazioni non vengono condivise automaticamente.</p>
          {user?<a href="/#settings/profile" className="cbv1-profile__reset">Impostazioni del profilo <AtlasIcon name="arrow-up-right" size={14}/></a>:
            <button type="button" className="cbv1-profile__reset" onClick={()=>setAuthOpen(true)}>Accedi <AtlasIcon name="arrow-up-right" size={14}/></button>}
        </div>}>
      <div className="ac cbv1-account-content">
        {user ? (
          <>
            <Breadcrumb trail={[{ label: 'Map', href: '#map' }, { label: user.username, href: '#account' }, { label }]} />
            <div className="cbv1-account-flow">
              <AccountIdentity user={user} routes={routes} view={view} />
              <div className="ac-content">
                {contentDeskEnabled&&overview ? <section className="ac-card cb-my-content__body" aria-labelledby="account-content-start">
                  <h2 className="ac-h2" id="account-content-start">I miei contenuti</h2>
                  <p>Apri le schede che gestisci o controlla le proposte che hai inviato.</p>
                  <MyContentAccountNav />
                </section> : <MyContentAccountNav />}
                {content==='assignments'&&<section className="ac-card cb-my-content__body">
                  <MyContentAssignments key={user.id} accountId={user.id} />
                </section>}
                {overview && user.usernameSuggested && (
                  <section className="ac-card" aria-label="Scegli il tuo nome da battaglia">
                    <h2 className="ac-h2">Il Becco ti ha battezzato. Purtroppo.</h2>
                    <p>Ti abbiamo assegnato <strong>@{user.username}</strong> come nome provvisorio. Puoi inventarne uno tuo, sfidare il generatore oppure tenere questo. Non cambierà da solo.</p>
                    <div className="ac-savebar">
                      <a className="ac-btn ink" href={accountHref.settings('profile')}>Scegli il mio nome</a>
                      <button className="ac-btn soft" type="button" disabled={acceptingName}
                        onClick={() => {
                          setAcceptingName(true);
                          setNameError(null);
                          void acceptSuggestedUsername()
                            .catch((err: unknown) => setNameError(errorText(err)))
                            .finally(() => setAcceptingName(false));
                        }}
                      >{acceptingName ? 'Salvataggio…' : 'Me lo tengo'}</button>
                    </div>
                    {nameError && <p className="review-error" role="alert">{nameError}</p>}
                  </section>
                )}
                {overview && <PublicProfileSettings />}
                {overview && (COMMUNITY_ARCHIVE_ENABLED
                  ? <AccountRoutes user={user} routes={routes} error={error} onRetry={reload} />
                  : <section className="ac-card">
                      <h2 className="ac-h2">Il tuo spazio su Cima Becco</h2>
                      <p>Puoi gestire la tua identità, i luoghi salvati e la visibilità del profilo. Nessuna traccia viene condivisa automaticamente.</p>
                      {GPX_CONTRIBUTION_ENABLED&&<a className="ac-btn soft" href={import.meta.env.BASE_URL+'#import'}>Importa un GPX</a>}
                    </section>
                )}
                {overview && <AccountCompleted userId={user.id} />}
                {(overview || content==='contributions') && <ClimbingContributionHistory key={user.id} userId={user.id}/>}
                {overview && user.isAdmin && <ClimbingModerationPanel enabled={true}/>}
                {view === 'stats' && route.page === 'account' && (
                  <AccountStats routes={routes} error={error} onRetry={reload} tab={route.statsTab} />
                )}
                {view === 'saved' && route.page === 'account' && <AccountSaved tab={route.savedTab} />}
              </div>
            </div>
          </>
        ) : (
          <div className="ac-signed-out">
            <h1 className="cbv1-dossier__title">Il mio Becco.</h1>
            <p>Accedi per consultare i tuoi percorsi, le statistiche e i luoghi salvati.</p>
            <button type="button" className="ac-btn primary" onClick={() => setAuthOpen(true)}>
              Accedi
            </button>
          </div>
        )}
      </div>
      </DossierPageShell>
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
    </div>
  );
}
