import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './cimabecco-v1/theme/foundation.scss';
import './map/mapControls.css';
import './exploreNavigation.css';
import './routeDetail.css';
import './cimabecco-v1/theme/utilities.scss';
import './cimabecco-v1/theme/theme.scss';
import { initAnalytics } from './lib/analytics';
import { initStatisticsConsent } from './lib/statisticsConsent';
import { StatisticsConsentBanner } from './components/StatisticsConsent';

// The only supported presentation, independent of URL and saved preview choices.
document.documentElement.classList.add('cb-cimabecco-v1');
document.documentElement.dataset.cbDesign = 'cimabecco-v1';

const container = document.getElementById('root');
if (!container) throw new Error('#root missing from index.html');

// The prerender stylesheet belongs to the static HTML only; it targets generic
// header, main and footer elements and must not style the mounted app.
document.querySelector('link[href*="/seo-prerender-"]')?.remove();

initAnalytics();
initStatisticsConsent();

createRoot(container).render(
  <StrictMode>
    <App />
    <StatisticsConsentBanner />
  </StrictMode>,
);
