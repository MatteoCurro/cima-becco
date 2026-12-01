import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { ExploreNavigation } from '../components/ExploreNavigation';
import { SiteHeader, Wordmark } from '../components/SiteChrome';
import type { ExploreKind } from '../lib/exploreNavigation';

/** Niente duplicati: brand, categorie, account e fullscreen Esplora già esistenti. */
export function V1Brand() {
  return <Wordmark />;
}
export function V1Categories({ active }: { active: ExploreKind }) {
  return <ExploreNavigation active={active} />;
}

/**
 * Il menu fullscreen deve uscire dal contenitore della mappa:
 * un portal evita che stage isolation/overflow taglino l'overlay.
 * La nav rimane comunque visivamente sovrapposta allo stage.
 */
export function V1FloatingNavigation({search}:{search?:ReactNode}={}) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="cbv1-floating-nav-root">
      <SiteHeader center={null} floating overlaySearch={search}/>
    </div>,
    document.body,
  );
}
