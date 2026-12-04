/** First frame of the real MapLibre camera, not an artificial terrain image.
 * The V1 home begins level and tilts into its DEM scene after map readiness.
 * Classic, dossiers and reduced-motion users do not receive forced motion. */
export function initialAtlasPitch(activePitch:number,presentation:'home'|'index'|'detail',
  v1:boolean,reducedMotion:boolean):number {
  return v1 && presentation==='home' && activePitch>0 && !reducedMotion
    ? Math.max(0, activePitch-19) : activePitch;
}
