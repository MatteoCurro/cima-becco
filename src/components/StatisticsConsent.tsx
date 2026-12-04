import { useEffect, useRef, useState } from 'react';
import { STATISTICS_CHANGED_EVENT, STATISTICS_OPEN_EVENT, statisticsChoice, statisticsEnabled, updateStatisticsChoice } from '../lib/statisticsConsent';
import './StatisticsConsent.scss';

export function StatisticsPreferencesButton({ className, onOpen }: { className?: string; onOpen?: () => void }) {
  if (!statisticsEnabled()) return null;
  return <button type="button" className={className} onClick={() => { window.dispatchEvent(new Event(STATISTICS_OPEN_EVENT)); onOpen?.(); }}>
    Preferenze statistiche
  </button>;
}

export function StatisticsConsentBanner() {
  const [shown, setShown] = useState(() => statisticsEnabled() && statisticsChoice() === null);
  const [settings, setSettings] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (shown && settings) heading.current?.focus(); }, [shown, settings]);
  useEffect(() => {
    if (!statisticsEnabled()) return;
    const open = () => { setSettings(true); setShown(true); };
    const close = () => { setShown(false); setSettings(false); };
    window.addEventListener(STATISTICS_OPEN_EVENT, open);
    window.addEventListener(STATISTICS_CHANGED_EVENT, close);
    return () => {
      window.removeEventListener(STATISTICS_OPEN_EVENT, open);
      window.removeEventListener(STATISTICS_CHANGED_EVENT, close);
    };
  }, []);
  if (!shown) return null;
  return <aside className="cb-statistics-consent" aria-labelledby="cb-statistics-consent-title">
    <h2 id="cb-statistics-consent-title" tabIndex={-1} ref={heading}>{settings ? 'Preferenze statistiche' : 'Statistiche facoltative'}</h2>
    <p>Con il tuo consenso usiamo Google Analytics per contare le visite alle pagine dell’Atlante. Puoi continuare senza accettare e cambiare scelta in qualsiasi momento. <a href="/#privacy">Informativa su cookie e privacy</a>.</p>
    <div className="cb-statistics-consent__actions">
      <button type="button" onClick={() => updateStatisticsChoice('declined')}>Rifiuta</button>
      <button type="button" onClick={() => updateStatisticsChoice('accepted')}>Accetta statistiche</button>
    </div>
    {settings && statisticsChoice() !== null && <button className="cb-statistics-consent__close" type="button" onClick={() => {setSettings(false);setShown(false);}}>Chiudi senza modifiche</button>}
  </aside>;
}
