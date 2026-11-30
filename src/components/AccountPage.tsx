import { useState } from 'react';
import { COMMUNITY_ARCHIVE_ENABLED, errorText } from '../lib/api';
import { accountHref } from '../lib/accountRoute';
import { useAccountRoute } from '../lib/accountRoute';
import { acceptSuggestedUsername, useAuthUser } from '../lib/auth';
import { useMyRoutes } from '../lib/myRoutes';
import { AccountIdentity } from './AccountIdentity';
import { Breadcrumb } from './AccountParts';
import { AccountRoutes } from './AccountRoutes';
import { AccountSaved } from './AccountSaved';
import { AccountStats } from './AccountStats';
import { AuthModal } from './AuthModal';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { PublicProfileSettings } from './PublicProfileSettings';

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

  return (
    <div className="info-page ac">
      <SiteHeader sticky />
      <main className="ac-main">
        {user ? (
          <>
            <Breadcrumb trail={[{ label: 'Map', href: '#map' }, { label: user.username, href: '#account' }, { label: VIEW_LABEL[view] }]} />
            <div className="ac-grid">
              <AccountIdentity user={user} routes={routes} view={view} />
              <div className="ac-content">
                {view === 'routes' && user.usernameSuggested && (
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
                {view === 'routes' && (COMMUNITY_ARCHIVE_ENABLED
                  ? <AccountRoutes user={user} routes={routes} error={error} onRetry={reload} />
                  : <section className="ac-card">
                      <h2 className="ac-h2">Il tuo spazio su Cima Becco</h2>
                      <p>Puoi già gestire la tua identità, i luoghi salvati e la visibilità del profilo. Il diario dei percorsi e la pubblicazione dei GPX arriveranno in seguito: nessuna traccia viene condivisa automaticamente.</p>
                    </section>
                )}
                {view === 'routes' && user.isAdmin && <section className="ac-card" aria-label="Area riservata revisione arrampicata">
                  <h2 className="ac-h2">Gestione falesie e vie</h2>
                  <p>Bozze e conflitti d'identità da validare; contenuti protetti dal database, non presenti nel catalogo pubblico.</p>
                  <a className="ac-btn ink" href="#admin/falesie">Apri revisione riservata</a>
                </section>}
                {view === 'routes' && <PublicProfileSettings />}
                {view === 'stats' && route.page === 'account' && (
                  <AccountStats routes={routes} error={error} onRetry={reload} tab={route.statsTab} />
                )}
                {view === 'saved' && route.page === 'account' && <AccountSaved tab={route.savedTab} />}
              </div>
            </div>
          </>
        ) : (
          <div className="ac-signed-out">
            <h1 className="ac-h2">Your profile</h1>
            <p>Log in to see your routes, stats and saved places.</p>
            <button type="button" className="ac-btn primary" onClick={() => setAuthOpen(true)}>
              Log in
            </button>
          </div>
        )}
      </main>
      <SiteFooter openSourcePill />
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
    </div>
  );
}
