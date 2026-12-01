import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import './design.css';
import './cimaPolish.css';
import './cimaSystem.css';
import './cimaWorkspace.css';
import './exploreNavigation.css';
import './routeDetail.css';
// Terra Forma: the untouched V.1 declarations (scoped) + one React mapping layer.
import './terraFormaOriginalScoped.css';
import './terraFormaIntegration.css';
import { initAnalytics } from './lib/analytics';

import { resolveSiteDesign } from './lib/siteDesign';

// Production rolls out V1; the independent classic/Terra switches remain available.
let designStorage: Storage | undefined;
try { designStorage = window.localStorage; } catch { /* optional */ }
const chosenDesign = resolveSiteDesign({
  search: window.location.search,
  storage: designStorage,
  v1Default: import.meta.env.VITE_CIMABECCO_V1_DEFAULT === 'true',
  terraDefault: import.meta.env.VITE_TERRA_FORMA_DEFAULT === 'true',
});
document.documentElement.classList.toggle('cb-terra-forma', chosenDesign !== 'classic');
document.documentElement.classList.toggle('cb-cimabecco-v1', chosenDesign === 'cimabecco-v1');
document.documentElement.dataset.cbDesign = chosenDesign;

const container = document.getElementById('root');
if (!container) throw new Error('#root missing from index.html');

initAnalytics();

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
