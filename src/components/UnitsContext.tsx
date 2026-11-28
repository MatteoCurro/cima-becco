import { createContext, useContext, type ReactNode } from 'react';
import { formatDistanceIn, formatHeight, type Units } from '../lib/units';

/** Cima Becco: quote solo in metri, distanze solo in metri/chilometri. */
interface UnitsApi {
  units: Units;
  height: (metres: number) => string;
  distance: (metres: number) => string;
}

const metricUnits: UnitsApi = {
  units: 'metric',
  height: (m) => formatHeight(m),
  distance: (m) => formatDistanceIn(m),
};

const UnitsContext = createContext<UnitsApi>(metricUnits);

/** Compatibilità con i componenti esistenti, senza preferenze né conversioni. */
export function UnitsProvider({ children }: { children: ReactNode }) {
  return <UnitsContext.Provider value={metricUnits}>{children}</UnitsContext.Provider>;
}

export function useUnits(): UnitsApi {
  return useContext(UnitsContext);
}
