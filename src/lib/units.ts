/** Cima Becco usa esclusivamente il sistema metrico.
 * Dati e calcoli rimangono in metri, con visualizzazione in m/km.
 * Nessuna preferenza di unità viene conservata: ignoriamo anche il vecchio
 * valore "hillgpx.units=imperial" rimasto nei browser prima della migrazione.
 */
export type Units = 'metric';

/** Mantiene compatibilità con le chiamate esistenti, ma restituisce sempre metric. */
export function loadUnits(): Units {
  return 'metric';
}

/** Rimuove soltanto l'eventuale preferenza obsoleta del vecchio progetto. */
export function saveUnits(_units: Units): void {
  try {
    window.localStorage.removeItem('hillgpx.units');
  } catch {
    // La navigazione funziona comunque se lo storage del browser è bloccato.
  }
}

export function formatHeight(metres: number, _units?: Units): string {
  return `${Math.round(metres)} m`;
}

export function formatRadius(metres: number, _units?: Units): string {
  return `${Math.round(metres / 1000)} km`;
}

export function formatDistanceIn(metres: number, _units?: Units): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`;
}

export function formatDistanceShort(metres: number, _units?: Units): string {
  return metres < 1000
    ? `${Math.round(metres)} m`
    : `${Math.round((metres / 1000) * 10) / 10} km`;
}
