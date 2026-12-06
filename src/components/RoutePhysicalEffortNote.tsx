import { scopedRoutePhysicalEffort } from '../lib/routeClassification';

type Evidence=Parameters<typeof scopedRoutePhysicalEffort>[0];
export function effortPreviewEnabled() {
  return import.meta.env.DEV && typeof window!=='undefined' &&
    new URLSearchParams(window.location.search).get('impegno')==='1';
}

export function RoutePhysicalEffortNote({evidence}:{evidence:Evidence}) {
  const effort=scopedRoutePhysicalEffort(evidence);
  return <div role="group" aria-label="Impegno fisico Cima Becco" className="cb-location-muted-note">
    <strong>{effort.label}{effort.tag?' · '+effort.tag:''}</strong>
    <p>{effort.metrics?effort.metrics+'. ':''}{effort.why} Non è un grado tecnico.</p>
  </div>;
}
