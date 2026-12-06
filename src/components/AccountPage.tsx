import { useState } from 'react';
import { COMMUNITY_ARCHIVE_ENABLED, errorText } from '../lib/api';
import { accountHref, useAccountRoute, useHash } from '../lib/accountRoute';
import { acceptSuggestedUsername, useAuthUser } from '../lib/auth';
import { useMyRoutes } from '../lib/myRoutes';
import { openImportHere } from '../lib/contribute';
import { UploadIcon } from './icons';
import { AccountIdentity } from './AccountIdentity';
import { AccountRoutes } from './AccountRoutes';
import { AccountSaved } from './AccountSaved';
import { AccountStats } from './AccountStats';
import { AccountCompleted } from './AccountCompleted';
import {ClimbingContributionHistory} from './ClimbingContributionHistory';
import {ClimbingModerationPanel} from './ClimbingModerationPanel';
import { AuthModal } from './AuthModal';
import { SiteFooter, SiteHeader } from './SiteChrome';
import './accountDiary.css';
import { PublicProfileSettings } from './PublicProfileSettings';

import {MyContentAccountNav,MyContentAssignments,MyContentDesk,myContentView} from './MyContentAccount';

const contentDeskEnabled = import.meta.env.VITE_EDITORIAL_ACCOUNT_WORKSPACE_ENABLED === 'true';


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

  // Avoid a second navigation and the Atlas cover when managing account content.
  if(contentDeskEnabled&&user&&content!=='overview')
    return <MyContentDesk key={user.id+':'+content} accountId={user.id} view={content}/>;

  return (
    <div className="cbv1-account-page">
      <SiteHeader center={null} />
      <main className="ac cb-personal-shell">
        {user ? (
          <>
            <AccountIdentity user={user} view={view} />
            <div className="cb-personal-grid">
              <div className="cb-personal-main">
                {(overview || view === 'stats') && <AccountCompleted key={user.id} userId={user.id} summaryOnly={view === 'stats'} />}
                {view === 'saved' && route.page === 'account' && <AccountSaved tab={route.savedTab} />}
                {overview && COMMUNITY_ARCHIVE_ENABLED &&
                  <AccountRoutes user={user} routes={routes} error={error} onRetry={reload} />}
                {view === 'stats' && route.page === 'account' && COMMUNITY_ARCHIVE_ENABLED &&
                  <details className="ac-card">
                    <summary>Statistiche delle tracce archiviate (non attività svolte)</summary>
                    <AccountStats routes={routes} error={error} onRetry={reload} tab={route.statsTab} />
                  </details>}
              </div>
              <aside className="cb-personal-tools" aria-label="Gestione account">
                {contentDeskEnabled&&overview ? <section className="ac-card cb-my-content__body" aria-labelledby="account-content-start">
                  <h2 className="ac-h2" id="account-content-start">I miei contenuti</h2>
                  <p>Apri le schede che gestisci o controlla le proposte che hai inviato.</p>
                  <MyContentAccountNav managementOnly />
                </section> : <MyContentAccountNav managementOnly />}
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
                {overview && <a className="ac-btn soft cb-personal-import" href="#import" onClick={openImportHere}>
                  <UploadIcon size={18} /> Analizza GPX
                </a>}
                {overview && <PublicProfileSettings />}
                {(overview || content==='contributions') && <ClimbingContributionHistory key={user.id} userId={user.id}/>}
                {overview && user.isAdmin && <ClimbingModerationPanel enabled={true}/>}
              </aside>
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
      </main>
      <SiteFooter />
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
    </div>
  );
}
