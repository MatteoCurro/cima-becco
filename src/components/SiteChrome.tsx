import { StatisticsPreferencesButton } from './StatisticsConsent';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import './siteChrome.css';
import './brandMark.css';
import './fontAwesome.css';
import { FaIcon } from './FaIcon';
import { openImportHere, requestAddPlace } from '../lib/contribute';
import { AccountMenu } from './AccountMenu';
import { COMMUNITY_ACCOUNTS_READY } from '../lib/communityAccess';
import { HeaderControls } from './HeaderControls';
import { CoverageModal, useCoverage } from './Coverage';
import { Mark, ExternalLinkIcon, MenuIcon, CloseIcon } from './icons';
import { exploreGroups, ACTIVITY_DIRECTORIES, activityDirectoryHref } from '../lib/exploreNavigation';
import { SiteSearch } from './SearchBar';

/** Marchio condiviso: segno brutalista e tipografia già in uso nel sito. */
export function Wordmark({ size = 36, href = '/#', negative = false }: { size?: number; href?: string; negative?: boolean }) {
  return (
    <a className={negative?'wordmark wordmark--negative':'wordmark'} href={href} aria-label="Cima Becco — home">
      <span className="brandShape" aria-hidden="true"><svg viewBox="0 0 42 42" fill="none" width={size} height={size}>
            <path d="M8 37L21 8 34 37" stroke="currentColor" strokeWidth="4.2"/>
            <path d="M5 4v5c0 6 6 8 10 13l6 8 6-8C31 17 37 15 37 9V4" stroke="currentColor" strokeWidth="4.2"/>
            <path d="M21 0v5" stroke="#ed2c79" strokeWidth="2.3"/>
          </svg></span>
      <span className="wordmark-text"><b>CIMA</b><em>BECCO</em></span>
    </a>
  );
}

/**
 * The one header every page uses: logo on the left, the page's own control
 * (search) in the centre, and the same actions on the right. It keeps one
 * fixed size, so a sticky header never resizes on scroll.
 */
export function SiteHeader({ center = <SiteSearch />, sticky = false, floating = false, compact = false, overlaySearch }: { center?: ReactNode; sticky?: boolean; floating?: boolean; compact?: boolean; overlaySearch?: ReactNode }) {
  const minimal = floating || compact;
  const [exploreOpen, setExploreOpen] = useState(false);
  const headerRef=useRef<HTMLElement>(null);
  const triggerRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!exploreOpen)return;
    const closeOutside=(event:PointerEvent)=>{
      if(event.target instanceof Node && !headerRef.current?.contains(event.target))setExploreOpen(false);
    };
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape'){setExploreOpen(false);triggerRef.current?.focus();}};
    const onHash=()=>setExploreOpen(false);
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    document.addEventListener('pointerdown',closeOutside);
    document.addEventListener('keydown',onKey);
    window.addEventListener('hashchange',onHash);
    return ()=>{
      document.removeEventListener('pointerdown',closeOutside);
      document.body.style.overflow=previousOverflow;
      document.removeEventListener('keydown',onKey);
      window.removeEventListener('hashchange',onHash);
    };
  },[exploreOpen]);
  return (
    <header ref={headerRef} className={`site-header${sticky ? ' sticky' : ''}${floating ? ' cbv1-header--floating' : ''}${compact ? ' cbv1-header--compact' : ''}`}>
      <div className="site-header-row">
        <div className={`site-header-left${floating ? ' cbv1-mobile-brand' : ''}`}><Wordmark /></div>
        <div className="site-header-center">{floating?<nav className="cbv1-header-links" aria-label="Navigazione principale">
          <a href="/#map">Mappa</a><a href="/itinerari/">Itinerari</a><a href="/#rifugi">Rifugi</a>
        </nav>:center}</div>
        <div className="site-header-right">
          {minimal&&COMMUNITY_ACCOUNTS_READY&&<AccountMenu labelled={!compact}/>}
          {minimal&&COMMUNITY_ACCOUNTS_READY&&<span className="cbv1-floating-divider" aria-hidden="true"/>}
          <button type="button" className="site-header-cta cb-explore-trigger" ref={triggerRef} aria-controls="cb-explore-menu" aria-expanded={exploreOpen} onClick={() => setExploreOpen(v => !v)}>Esplora <MenuIcon size={19}/></button>
          {!minimal&&<><a className="site-header-cta cb-plan-link" href="/#pianifica" aria-label="Pianifica un percorso"><FaIcon name="route" size={14}/> Pianifica</a>
          <a className="site-header-cta" href="/#import" onClick={openImportHere} aria-label="Carica GPX" data-tip="Carica GPX">
            <FaIcon name="arrow-up-right-from-square" size={14}/>
            <span className="site-header-cta-label" aria-hidden="true">Carica GPX</span>
          </a>
          <HeaderControls />
          {COMMUNITY_ACCOUNTS_READY && <AccountMenu />}</>}
        </div>
      </div>
      {exploreOpen && (
        <div id="cb-explore-menu" className="exploreOverlay" role="dialog" aria-modal="true" aria-label="Esplora Cima Becco">
          <div className="exploreInner">
            <div className="exploreTop">
              <Wordmark negative/>
              <button type="button" className="overlayClose" aria-label="Chiudi Esplora"
                onClick={()=>{setExploreOpen(false);triggerRef.current?.focus();}}>Chiudi <CloseIcon size={16}/></button>
            </div>
            <h2>Esplora.</h2>
            {minimal && <div className="cbv1-global-search">{overlaySearch??<SiteSearch />}</div>}
            <div className="megaGroups">
              {exploreGroups.map((group)=><section key={group.title}>
                <span className="megaHeading">{group.title}</span>
                {group.items.map(item=>item.href
                  ?<a key={item.label} href={item.href} onClick={()=>setExploreOpen(false)}>
                    {item.label}<ExternalLinkIcon size={20}/></a>
                  :<span key={item.label} className="cbv1-unavailable">{item.label} · presto</span>)}
              </section>)}
              <section className="megaSpecial">
                <span className="megaHeading">IL FOCUS DEL GIORNO</span>
                <a href="/" onClick={()=>setExploreOpen(false)}>Scopri la zona di oggi <ExternalLinkIcon size={20}/></a>
                <a href="/#pianifica" onClick={()=>setExploreOpen(false)}>Pianifica un percorso <ExternalLinkIcon size={20}/></a>
                <a href="/#import" onClick={event=>{setExploreOpen(false);openImportHere(event);}}>Carica GPX <ExternalLinkIcon size={20}/></a>
                {COMMUNITY_ACCOUNTS_READY&&<a href="/#account" onClick={()=>setExploreOpen(false)}>Il mio Becco <ExternalLinkIcon size={20}/></a>}
                <StatisticsPreferencesButton className="cb-statistics-menu-link" onOpen={() => setExploreOpen(false)} />
              </section>
            </div>
          </div>
        </div>)}
    </header>
  );
}

/**
 * The same footer on every page. On the map it sits at the end of the list,
 * so it only shows once you have scrolled past the results.
 */
export function SiteFooter({ openSourcePill = false, compact = false }: { openSourcePill?: boolean; compact?: boolean }) {
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [beccoClicks, setBeccoClicks] = useState(0);
  const beccoLines = [
    'Non è un cervo. E non accetta reclami.',
    'Stambecco sbloccato. Polpacci venduti separatamente.',
    'Se cercavi la discesa, lui non è il tipo giusto.',
    'Do veto more? Chiedilo al becco.',
  ];
  if (compact) return <footer className="site-footer site-footer--compact">
    <a href="/fonti-e-crediti/">Fonti e crediti</a>
    <a href="/#routes">Rete sentieristica</a>
    <a href="/fonti-e-crediti/?sezione=sicurezza">Sicurezza</a>
    <a href="/#privacy">Privacy</a>
    <a href="/#contact">Contatti</a>
    <StatisticsPreferencesButton className="site-footer-link" />
  </footer>;
  return (
    <footer className={`site-footer${openSourcePill ? ' site-footer--featured' : ''}`}>
      <div className="site-footer-inner">
        <div className="site-footer-cols">
          <div>
            <h3>Vai a vedere</h3>
            <a href="/#map">Cime e montagne</a>
            {ACTIVITY_DIRECTORIES.map(item=><a key={item.id} href={activityDirectoryHref(item.path)}>{item.menuLabel}</a>)}
            <a href="/ferrate/">Vie ferrate verificate</a>
            <a href="/#rifugi">Rifugi</a>
            <a href="/#bivacchi">Bivacchi</a>
            <a href="/#paesi">Paesi di montagna</a>
            <a href="/#atlante/trekking">Alte Vie e Sentiero Italia</a>
            <a href="/#pianifica">Pianifica un percorso</a>
            <button type="button" className="site-footer-link" aria-haspopup="dialog" onClick={() => setCoverageOpen(true)}>Cosa c'è nella mappa</button>
          </div>
          <div>
            <h3>Cima Becco</h3>
            <a href="/#community">Il progetto</a>
            <a href="/#atlante/rifugi">Atlante completo</a>
            <a href="/#statistiche">Statistiche del laboratorio</a>
            <a href="/catalogo/">Catalogo completo</a>
            <a href="/#routes">Rete sentieristica</a>
            <a href="/fonti-e-crediti/">Fonti e crediti</a>
            <a href="/fonti-e-crediti/?sezione=sicurezza">Sicurezza</a>
            <a href="/#privacy">Privacy</a>
            <StatisticsPreferencesButton className="site-footer-link" />
            <a href="/#contact">Contatti</a>
          </div>
          <div>
            <h3>Un sentiero in più</h3>
            <a href="/#import" onClick={openImportHere}>Importa un GPX</a>
            <button type="button" className="site-footer-link" onClick={requestAddPlace}>Segnala una cima mancante</button>
            <a href="/#terms">Contributi e licenze</a>
          </div>
        </div>
        <div className="site-footer-base">
          <span>© Cima Becco · Ogni cima, un nuovo percorso.</span>

          <div className="cb-footer-egg" data-awake={beccoClicks > 0}>
            <button type="button" className="cb-footer-egg-trigger" onClick={() => setBeccoClicks(n => n + 1)}
              aria-label="Stuzzica lo stambecco. Sblocca una battuta." title="Sì, il logo si può stuzzicare.">
              <Mark size={32} />
            </button>
            <span className="cb-footer-egg-copy" aria-live="polite">
              {beccoClicks > 0 ? beccoLines[(beccoClicks - 1) % beccoLines.length] : 'Non stuzzicare lo stambecco.'}
            </span>
          </div>
        </div>
      </div>
      {coverageOpen && <FooterCoverage onClose={() => setCoverageOpen(false)} />}
    </footer>
  );
}

/** "What's mapped", opened from the footer; the numbers load only once it is asked for. */
function FooterCoverage({ onClose }: { onClose: () => void }) {
  const coverage = useCoverage();
  return coverage ? <CoverageModal coverage={coverage} onClose={onClose} /> : null;
}
