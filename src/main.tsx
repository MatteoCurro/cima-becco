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
import './terraFormaInternal.css';
import { initAnalytics } from './lib/analytics';

// Fully reversible preview: ?design=classic / ?design=terra, persisted locally.
const designOverride=new URLSearchParams(window.location.search).get('design');
if(designOverride==='terra'||designOverride==='classic'){
  try{window.localStorage.setItem('cimabecco:design',designOverride);}catch{/* optional */}
}
let chosenDesign=import.meta.env.VITE_TERRA_FORMA_DEFAULT==='true'?'terra':'classic';
try{chosenDesign=designOverride==='terra'||designOverride==='classic'
  ?designOverride:window.localStorage.getItem('cimabecco:design')||chosenDesign;}catch{
  if(designOverride==='classic')chosenDesign='classic';
}
document.documentElement.classList.toggle('cb-terra-forma',chosenDesign!=='classic');

const container = document.getElementById('root');
if (!container) throw new Error('#root missing from index.html');

initAnalytics();

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
