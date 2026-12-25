import { useState } from 'react';
import { COMMUNITY_ARCHIVE_ENABLED, errorText } from '../lib/api';
import { accountHref, useAccountRoute, useHash } from '../lib/accountRoute';
import { acceptSuggestedUsername, useAuthUser } from '../lib/auth';
import { useMyRoutes } from '../lib/myRoutes';
import { openImportHere } from '../lib/contribute';
import { UploadIcon } from './icons';
import { AccountIdentity, AccountProfileTabs } from './AccountIdentity';
import {AtlasIcon} from './AtlasIcon';
import { AccountRoutes } from './AccountRoutes';
import { AccountSaved } from './AccountSaved';
import { AccountStats } from './AccountStats';
import { AccountCompleted } from './AccountCompleted';
import {ClimbingContributionHistory} from './ClimbingContributionHistory';
import { AuthModal } from './AuthModal';
import { PrivateAccountFrame } from './PrivateAccountFrame';
import {CommunitySocial} from './CommunitySocial';
import {CommunityTracks} from './CommunityTracks';

import {MyContentAssignments,myContentView} from './MyContentAccount';
import {accountContentHref} from '../lib/accountNavigation';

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

  return (
    <PrivateAccountFrame overlays={authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}>
        {user ? (
          <>
            <AccountIdentity user={user} view={view} showNavigation={!overview&&view!=='stats'} />
            <div className="cb-personal-grid" data-view={overview?'activities':content!=='overview'?content:view}>
              {(overview||view==='stats'||view==='saved')&&<div className="cb-personal-main">
                {(overview || view === 'stats') && <AccountCompleted key={user.id} userId={user.id} summaryOnly={view === 'stats'}
                  navigation={<AccountProfileTabs view={view} action={<details className="cb-personal-record">
                    <summary className="ac-btn primary"><AtlasIcon name="plus" size={18}/> Registra attività</summary>
                    <div className="cb-personal-record__menu">
                      <a href="/#routes">Sentiero</a><a href="/#ferrate">Ferrata</a><a href="/#falesie">Arrampicata</a>
                      <a href="#import" onClick={openImportHere}><UploadIcon size={16}/> Analizza GPX</a>
                    </div>
                  </details>}/>} />}
                {view === 'saved' && route.page === 'account' && <AccountSaved tab={route.savedTab} />}
                {overview && COMMUNITY_ARCHIVE_ENABLED &&
                  <AccountRoutes user={user} routes={routes} error={error} onRetry={reload} />}
                {view === 'stats' && route.page === 'account' && COMMUNITY_ARCHIVE_ENABLED &&
                  <details className="ac-card">
                    <summary>Statistiche delle tracce archiviate (non attività svolte)</summary>
                    <AccountStats routes={routes} error={error} onRetry={reload} tab={route.statsTab} />
                  </details>}
              </div>}
              {content==='assignments'&&<section className="ac-card cb-my-content__body">
                  <h2 className="ac-h2">Schede assegnate</h2>
                  <MyContentAssignments key={user.id} accountId={user.id} heading={false} />
                </section>}
              {content==='contributions'&&<section className="cb-personal-main">
                <ClimbingContributionHistory key={user.id} userId={user.id}/>
                <a className="ac-btn soft" href={accountContentHref.assignments}>Schede assegnate</a>
              </section>}
              {content==='social'&&<section className="cb-personal-main"><CommunitySocial userId={user.id}/></section>}
              {content==='tracks'&&<section className="cb-personal-main"><CommunityTracks userId={user.id}/></section>}
              {overview&&user.usernameSuggested&&<aside className="cb-personal-tools" aria-label="Azioni del diario">
                {(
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
              </aside>}
              {overview&&<div className="cb-personal-bottom"><a href={accountContentHref.assignments}>Schede che gestisco</a></div>}
            </div>
          </>
        ) : (
          <div className="ac-signed-out">
            <h1 className="cbv1-dossier__title">Il mio Becco.</h1>
            <p>Accedi per consultare i tuoi percorsi, le statistiche e i luoghi salvati.</p>
            <div className="cbv1-profile-landing__actions">
              <button type="button" className="ac-btn primary" onClick={() => setAuthOpen(true)}>Accedi</button>
              <a href="/#profilo">Scopri Il mio Becco</a>
            </div>
          </div>
        )}
    </PrivateAccountFrame>
  );
}
