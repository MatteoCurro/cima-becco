/** Controlla il CSS reale da disco; jsdom può ignorare gli import ?raw. */
import { readFileSync } from 'node:fs';

const files = [
  'src/alpineExplore.css',
  'src/locationProfile.css',
  'src/alpineMap.css','src/exploreNavigation.css',
  'src/routeDetail.css','src/alpineAtlas.css','src/map/mapControls.css','src/components/elevationProfile.css',
  'src/cimabecco-v1/theme/_base.scss',
  'src/cimabecco-v1/theme/_interaction-shell.scss',
  'src/cimabecco-v1/theme/_venue-results.scss',
  'src/cimabecco-v1/theme/_gpx.scss',
  'src/cimabecco-v1/theme/_map-interaction.scss',
  'src/cimabecco-v1/theme/_filters.scss',
  'src/cimabecco-v1/theme/_dialogs.scss',
  'src/cimabecco-v1/theme/_account-controls.scss',
  'src/cimabecco-v1/theme/_training.scss',
  'src/cimabecco-v1/theme/_venue-detail.scss',
  'src/cimabecco-v1/theme/_controls.scss',
  'src/cimabecco-v1/theme/_results-presentation.scss',
  'src/cimabecco-v1/theme/_venue-media.scss',
  'src/cimabecco-v1/theme/_modal-forms.scss',
  'src/cimabecco-v1/theme/_account.scss',
  'src/cimabecco-v1/theme/_gpx-presentation.scss',
  'src/cimabecco-v1/theme/_venue-presentation.scss',
  'src/cimabecco-v1/theme/_media-lightbox.scss',
  'src/cimabecco-v1/theme/_route-and-detail.scss',
  'src/cimabecco-v1/theme/_catalog-presentation.scss',
  'src/cimabecco-v1/theme/_shell.scss',
  'src/cimabecco-v1/theme/_shared-components.scss',
  'src/cimabecco-v1/theme/_catalogs.scss',
  'src/cimabecco-v1/theme/_trail-and-summit.scss',
  'src/cimabecco-v1/theme/_trekking.scss',
  'src/cimabecco-v1/theme/_dossiers-and-profile.scss',
  'src/cimabecco-v1/theme/_home-and-navigation.scss',
  'src/cimabecco-v1/theme/_template-refinements.scss',
  'src/cimabecco-v1/theme/_tokens.scss',
  'src/cimabecco-v1/theme/_mixins.scss',
  'src/cimabecco-v1/theme/utilities.scss',
  'src/cimabecco-v1/theme/foundation.scss',
  'src/cimabecco-v1/theme/theme.scss',
];
const cssByFile = new Map();
for (const file of files) {
  const css = readFileSync(new URL('../'+file,import.meta.url),'utf8');
  cssByFile.set(file,css);
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g,'')
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g,'""');
  let level=0;
  for (let i=0;i<stripped.length;i++) {
    if(stripped[i]==='{')level++;
    if(stripped[i]==='}')level--;
    if(level<0)throw Error('CSS con parentesi di chiusura in eccesso: '+file);
  }
  if(level!==0)throw Error('CSS con regole non chiuse: '+file+' ('+level+')');
  console.log('OK CSS bilanciato',file);
}
const explore=cssByFile.get('src/alpineExplore.css');
const theme=['src/cimabecco-v1/theme/_shell.scss',
  'src/cimabecco-v1/theme/_shared-components.scss',
  'src/cimabecco-v1/theme/_catalogs.scss',
  'src/cimabecco-v1/theme/_trail-and-summit.scss',
  'src/cimabecco-v1/theme/_trekking.scss',
  'src/cimabecco-v1/theme/_dossiers-and-profile.scss',
  'src/cimabecco-v1/theme/_home-and-navigation.scss',
  'src/cimabecco-v1/theme/_template-refinements.scss'].map(path=>cssByFile.get(path)).join('\n');
if(!explore.includes('.cb-explore-screen{height:100vh;height:100dvh'))
  throw Error('Manca il layout viewport per i luoghi');
if(!explore.includes('container-type:inline-size')||!explore.includes('@container'))
  throw Error('Mancano container queries per le card');
if(explore.includes('height:calc(100dvh - 205px)'))
  throw Error('Il vecchio valore fisso di altezza è ancora presente');
if(!theme.includes('.cbv1-home .editorialHero')||!theme.includes('.cbv1-home-map'))
  throw Error('Manca la home editoriale V1');
console.log('OK layout adattivo e hero editoriale');
