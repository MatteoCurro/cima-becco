/** Fail if an archived theme is reintroduced into the runtime. */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
const path = name => new URL('../'+name,import.meta.url);
const read = name => readFileSync(path(name),'utf8');
const tokens = read('src/cimabecco-v1/theme/_tokens.scss');
const theme = ['src/cimabecco-v1/theme/_shell.scss',
  'src/cimabecco-v1/theme/_shared-components.scss',
  'src/cimabecco-v1/theme/_catalogs.scss',
  'src/cimabecco-v1/theme/_trail-and-summit.scss',
  'src/cimabecco-v1/theme/_trekking.scss',
  'src/cimabecco-v1/theme/_dossiers-and-profile.scss',
  'src/cimabecco-v1/theme/_home-and-navigation.scss',
  'src/cimabecco-v1/theme/_template-refinements.scss'].map(read).join('\n');
const main = read('src/main.tsx');
for(const forbidden of ['terraFormaOriginalScoped.css','terraFormaIntegration.css','cb-terra-forma','cimabecco:design']) {
  if(main.includes(forbidden)) throw Error('Legacy theme is active: '+forbidden);
}
for(const name of ['src/styles.css',
  'src/design.css',
  'src/cimabecco-v1/tokens.css',
  'src/cimabecco-v1/base.css',
  'src/cimabecco-v1/layout.css',
  'src/cimabecco-v1/cimabecco-v1.css','src/terraFormaOriginalScoped.css','src/terraFormaIntegration.css','src/components/TerraFormaLanding.tsx','src/cimaPolish.css','src/cimaSystem.css','src/cimaWorkspace.css','src/components/HomeEditorial.tsx','src/components/TrailHero.tsx','src/components/homeEditorial.css','src/homeHeroV2.css']) {
  if(existsSync(path(name))) throw Error('Historical presentation must live in Git history: '+name);
}
for(const token of ['--cbv1-font-display:', '--cbv1-font-body:', '--cbv1-green:', '--cbv1-pink:']) {
  if(tokens.split(token).length!==2 || theme.includes(token)) throw Error('Token must be declared once: '+token);
}
for(const token of ['.cbv1-shell','.cbv1-dossier-shell','.cbv1-index__title','.cbv1-profile__stage','cbv1-home-text-in','prefers-reduced-motion','.cbv1-mobile-views','.cbv1-home-map']) {
  if(!theme.includes(token)) throw Error('Missing canonical rule: '+token);
}
if(/html\.cb-cimabecco-v1\s*,\s*(?:\/\*[\s\S]*?\*\/\s*)?\.cbv1-shell\s*\{/.test(theme)) throw Error('Shell must never target the document root');
if(theme.includes('cb-terra-forma')) throw Error('V1 depends on the historical root class');
if(!tokens.includes('--cbv1-rail-width: 42%')||!theme.includes('var(--cbv1-rail-width)'))throw Error('Studio 03/04 requires a single 42/58 shell');
const chrome=read('src/components/siteChrome.css');
if(!chrome.includes('.cbv1-floating-nav-root')||!chrome.includes('inset:0 0 auto'))throw Error('The atlas header belongs to SiteChrome');
console.log('CimaBecco: one root, one theme, shared shell and real home.');

// Reject every stale runtime import before the expensive browser build.
const retiredImports = /(?:^|\/)(?:cimabecco-v1|tokens|layout|base|styles|design)\.css$/;
function checkImports(folder) {
  for (const entry of readdirSync(folder, {withFileTypes:true})) {
    const child = new URL(entry.name+(entry.isDirectory()?'/':''),folder);
    if(entry.isDirectory()) { checkImports(child); continue; }
    if(!/\.[jt]sx?$/.test(entry.name)) continue;
    const source=readFileSync(child,'utf8');
    for(const match of source.matchAll(/\bimport\s+(?:[^;'"\n]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
      if(match[1].startsWith('.') && retiredImports.test(match[1].split('?')[0])) throw Error('Retired CSS import: '+child.pathname+' → '+match[1]);
    }
  }
}
checkImports(path('src/'));

// All activity indexes are application routes using the one canonical shell.
const activityIndex=read('src/components/ActivityIndexPage.tsx');
for(const primitive of ['AtlasShell','IndexTemplate','IndexResultRow','V1FloatingNavigation'])if(!activityIndex.includes('<'+primitive))throw Error('Missing canonical activity index primitive: '+primitive);
if(activityIndex.includes('<V1Categories')||read('src/cimabecco-v1/DossierPageShell.tsx').includes('<V1Categories'))throw Error('Duplicate category navigation returned to an internal template');
if(existsSync(path('public/assets/cb-directory-v1.js'))||read('scripts/public_activity_directory.mjs').includes('staticOnly:true')||read('scripts/build_seo.mjs').includes('.cima-directory-nav'))throw Error('A separate activity directory presentation has returned');

const activityDossier=read('src/components/ActivityDossierPage.tsx');
for(const primitive of ['DossierPageShell','DossierTemplate','DetailMetrics','DetailFacts','AlpineAtlasMap'])if(!activityDossier.includes('<'+primitive))throw Error('Missing canonical activity dossier primitive: '+primitive);
if(read('scripts/c2c_route_pages.mjs').includes('staticOnly:true'))throw Error('A separate static-only activity dossier presentation has returned');
