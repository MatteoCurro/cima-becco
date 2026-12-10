import {sourceCreditsHref} from '../lib/editorialCreditCleanup.mjs';
import { AtlasIcon } from '../components/AtlasIcon';
import type { ReactNode } from 'react';
import type { ExploreKind } from '../lib/exploreNavigation';
import { AtlasShell } from './AtlasShell';
import {AtlasEditorialPublished} from '../components/AtlasEditorialPublished';
import {CanonicalPublishedNote} from '../components/CanonicalPublishedNote';
import {CanonicalFavoriteButton} from '../components/CanonicalFavorite';
import {canonicalFavoritesEnabled} from '../lib/canonicalFavorites';
import { V1Brand, V1Categories, V1FloatingNavigation } from './V1Navigation';

/**
 * Unica cornice dei dossier V1: CAI, falesie e futuri adapter geografici.
 * I dati e le interazioni appartengono agli adapter; qui soltanto struttura.
 * La foto-topo puo' essere piu' alta della finestra: lo stage ha uno scroll
 * indipendente sul desktop, ma non viene tagliato sul telefono.
 */
export function DossierPageShell({
  category, stage, children, backHref, backLabel, stageLabel, railLabel, scrollStage = false, search,
}: {
  category: ExploreKind;
  stage: ReactNode;
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
  stageLabel?: string;
  railLabel?: string;
  scrollStage?: boolean;
  search?: ReactNode;
}) {
  return <AtlasShell
    layout="balanced"
    expandStage={!scrollStage}
    className={scrollStage ? "cbv1-dossier-shell cbv1-dossier-shell--scroll-stage" : "cbv1-dossier-shell"}
    brand={<V1Brand />}
    categories={<V1Categories active={category} />}
    floatingNavigation={<V1FloatingNavigation search={search}/>}
    railHeading={backHref ? <a className="cbv1-dossier__back" href={backHref}>
      <span aria-hidden="true"><AtlasIcon name="arrow-left" size={14}/></span> {backLabel ?? 'Torna all’indice'}
    </a> : undefined}
    stage={stage}
    stageLabel={stageLabel ?? 'Foto, topo o posizione verificata'}
    railLabel={railLabel ?? 'Dossier e informazioni'}
  >{canonicalFavoritesEnabled()&&<CanonicalFavoriteButton/>}{children}<CanonicalPublishedNote/><AtlasEditorialPublished/><footer className="cb-location-muted-note"><a href={sourceCreditsHref(category,import.meta.env.BASE_URL)}>Fonti e crediti</a></footer></AtlasShell>;
}
