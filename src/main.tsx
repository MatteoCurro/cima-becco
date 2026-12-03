import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './cimabecco-v1/tokens.css';
import './cimabecco-v1/base.css';
import './styles.css';
import './design.css';
import './map/mapControls.css';
import './exploreNavigation.css';
import './routeDetail.css';
import './cimabecco-v1/layout.css';
import './cimabecco-v1/cimabecco-v1.css';
import { initAnalytics } from './lib/analytics';

// The only supported presentation, independent of URL and saved preview choices.
document.documentElement.classList.add('cb-cimabecco-v1');
document.documentElement.dataset.cbDesign = 'cimabecco-v1';
// Static crawler/no-JS document styling must never participate in the V1 cascade.
// Direct permalinks and hash navigation must load the same interactive theme.
document.getElementById('cb-seo-fallback-style')?.remove();

const container = document.getElementById('root');
if (!container) throw new Error('#root missing from index.html');

initAnalytics();

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
