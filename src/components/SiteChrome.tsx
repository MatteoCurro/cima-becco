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
import { Mark } from './icons';
import { exploreGroups } from '../lib/exploreNavigation';
import { SiteSearch } from './SearchBar';

/** Marchio condiviso: segno brutalista e tipografia già in uso nel sito. */
export function Wordmark({ size = 36, href = '/#' }: { size?: number; href?: string }) {
  return (
    <a className="wordmark" href={href} aria-label="Cima Becco — home" title="Non è un cervo. Grazie.">
      {typeof document!=='undefined'&&document.documentElement.classList.contains('cb-terra-forma')
        ? <span className="brandShape" aria-hidden="true"><svg viewBox="0 0 42 42" fill="none" width={size} height={size}>
            <path d="M8 37L21 8 34 37" stroke="currentColor" strokeWidth="4.2"/>
            <path d="M5 4v5c0 6 6 8 10 13l6 8 6-8C31 17 37 15 37 9V4" stroke="currentColor" strokeWidth="4.2"/>
            <path d="M21 0v5" stroke="#ed2c79" strokeWidth="2.3"/>
          </svg></span>
        : <Mark size={size}/>}
      <span className="wordmark-text"><b>CIMA</b><em>BECCO</em></span>
    </a>
  );
}

/**
 * The one header every page uses: logo on the left, the page's own control
 * (search) in the centre, and the same actions on the right. It keeps one
 * fixed size, so a sticky header never resizes on scroll.
 */
export function SiteHeader({ center = <SiteSearch />, sticky = false, floating = false }: { center?: ReactNode; sticky?: boolean; floating?: boolean }) {
  const [exploreOpen, setExploreOpen] = useState(false);
  const headerRef=useRef<HTMLElement>(null);
  const isTerra=floating || (typeof document!=='undefined'&&document.documentElement.classList.contains('cb-terra-forma'));
  useEffect(()=>{
    if(!exploreOpen)return;
    const closeOutside=(event:PointerEvent)=>{
      if(event.target instanceof Node && !headerRef.current?.contains(event.target))setExploreOpen(false);
    };
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setExploreOpen(false);};
    const onHash=()=>setExploreOpen(false);
    const previousOverflow=document.body.style.overflow;
    if(isTerra)document.body.style.overflow='hidden';
    document.addEventListener('pointerdown',closeOutside);
    document.addEventListener('keydown',onKey);
    window.addEventListener('hashchange',onHash);
    return ()=>{
      document.removeEventListener('pointerdown',closeOutside);
      if(isTerra)document.body.style.overflow=previousOverflow;
      document.removeEventListener('keydown',onKey);
      window.removeEventListener('hashchange',onHash);
    };
  },[exploreOpen,isTerra]);
  return (
    <header ref={headerRef} className={`site-header${sticky ? ' sticky' : ''}${floating ? ' cbv1-header--floating' : ''}`}>
      <div className="site-header-row">
        {!floating && <div className="site-header-left"><Wordmark /></div>}
        <div className="site-header-center">{center}</div>
        <div className="site-header-right">
          <button type="button" className="site-header-cta cb-explore-trigger" aria-controls="cb-explore-menu" aria-expanded={exploreOpen} onClick={() => setExploreOpen(v => !v)}><FaIcon name="compass" size={14}/> Esplora</button>
          <a className="site-header-cta cb-plan-link" href="/#pianifica" aria-label="Pianifica un percorso"><FaIcon name="route" size={14}/> Pianifica</a>
          <a className="site-header-cta" href="/#import" onClick={openImportHere} aria-label="Carica GPX" data-tip="Carica GPX">
            <FaIcon name="arrow-up-right-from-square" size={14}/>
            <span className="site-header-cta-label" aria-hidden="true">Carica GPX</span>
          </a>
          <HeaderControls />
          {COMMUNITY_ACCOUNTS_READY && <AccountMenu />}
        </div>
      </div>
      {exploreOpen && (isTerra ?
        <div id="cb-explore-menu" className="exploreOverlay" role="dialog" aria-modal="true" aria-label="Esplora Cima Becco">
          <div className="exploreInner">
            <div className="exploreTop">
              <span className="brandOverline">CIMA BECCO / L'ATLANTE DELLA MONTAGNA</span>
              <button type="button" className="overlayClose" aria-label="Chiudi Esplora"
                onClick={()=>setExploreOpen(false)}>Chiudi ×</button>
            </div>
            <h2>Fuori, <em>c'è tutto.</em></h2>
            <p className="exploreIntro">Scegli una direzione. La mappa ti porta lì.</p>
            <div className="megaGroups">
              {exploreGroups.map((group,index)=><section key={group.title}>
                <span className="megaHeading">{String(index+1).padStart(2,'0')} / {group.title.toLocaleUpperCase('it-IT')}</span>
                {group.items.map(item=>item.href
                  ?<a key={item.label} href={item.href} onClick={()=>setExploreOpen(false)}>
                    {item.label}<span aria-hidden="true">↗</span></a>
                  :<span key={item.label} className="cb-tf-unavailable">{item.label} · presto</span>)}
              </section>)}
              <section className="megaSpecial">
                <span className="megaHeading">IL FOCUS DEL GIORNO</span>
                <a href="/" onClick={()=>setExploreOpen(false)}>Scopri la zona di oggi <span aria-hidden="true">↗</span></a>
                <p>Un territorio diverso ogni giorno. Le connessioni sono quelle documentate nell'Atlante.</p>
                <a href="/#pianifica" onClick={()=>setExploreOpen(false)}>Pianifica un percorso <span aria-hidden="true">↗</span></a>
                <a href="/?design=classic" className="cb-tf-classic" onClick={()=>setExploreOpen(false)}>Torna alla grafica precedente <span aria-hidden="true">↗</span></a>
              </section>
            </div>
          </div>
        </div> :
        <nav id="cb-explore-menu" className="cb-explore-menu" aria-label="Esplora Cima Becco">
          {exploreGroups.map(group=><section key={group.title}><strong>{group.title}</strong>
            {group.items.map(item=>item.href?<a key={item.label} href={item.href} onClick={()=>setExploreOpen(false)}>{item.label}</a>
              :<span key={item.label}>{item.label} · prossimamente</span>)}</section>)}
          <section><strong>Strumenti</strong><a href="/#pianifica" onClick={()=>setExploreOpen(false)}>Pianifica un percorso</a>
            <a href="/?design=cimabecco-v1" onClick={()=>setExploreOpen(false)}>Passa alla nuova grafica CimaBecco</a></section>
        </nav>)};
    </header>
  );
}

/**
 * The same footer on every page. On the map it sits at the end of the list,
 * so it only shows once you have scrolled past the results.
 */
export function SiteFooter({ openSourcePill = false }: { openSourcePill?: boolean }) {
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [beccoClicks, setBeccoClicks] = useState(0);
  const beccoLines = [
    'Non è un cervo. E non accetta reclami.',
    'Stambecco sbloccato. Polpacci venduti separatamente.',
    'Se cercavi la discesa, lui non è il tipo giusto.',
    'Do veto more? Chiedilo al becco.',
  ];
  return (
    <footer className={`site-footer${openSourcePill ? ' site-footer--featured' : ''}`}>
      <div className="site-footer-inner">
        <div className="site-footer-cols">
          <div>
            <h3>Vai a vedere</h3>
            <a href="/#map">Cime e montagne</a>
            <a href="/#routes">Escursioni e sentieri</a>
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
            <a href="/fonti-e-crediti/">Fonti e crediti</a>
            <a href="/#privacy">Privacy</a>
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
          <span>Un progetto sperimentale. <a href="/fonti-e-crediti/">Fonti, attribuzioni e licenze</a></span>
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
