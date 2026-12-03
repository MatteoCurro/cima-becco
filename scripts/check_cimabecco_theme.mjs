/** Fail if an archived theme is reintroduced into the runtime. */
import { readFileSync, existsSync } from 'node:fs';
const path = name => new URL('../'+name,import.meta.url);
const read = name => readFileSync(path(name),'utf8');
const tokens = read('src/cimabecco-v1/tokens.css');
const theme = read('src/cimabecco-v1/cimabecco-v1.css');
const main = read('src/main.tsx');
for(const forbidden of ['terraFormaOriginalScoped.css','terraFormaIntegration.css','cb-terra-forma','cimabecco:design']) {
  if(main.includes(forbidden)) throw Error('Legacy theme is active: '+forbidden);
}
for(const name of ['src/terraFormaOriginalScoped.css','src/terraFormaIntegration.css','src/components/TerraFormaLanding.tsx','src/cimaPolish.css','src/cimaSystem.css','src/cimaWorkspace.css','src/components/HomeEditorial.tsx','src/components/TrailHero.tsx','src/components/homeEditorial.css','src/homeHeroV2.css']) {
  if(existsSync(path(name))) throw Error('Historical presentation must live in Git history: '+name);
}
for(const token of ['--cbv1-font-display:', '--cbv1-font-body:', '--cbv1-green:', '--cbv1-pink:']) {
  if(tokens.split(token).length!==2 || theme.includes(token)) throw Error('Token must be declared once: '+token);
}
for(const token of ['.cbv1-shell--balanced','.cbv1-dossier-shell','.cbv1-index__title','.cbv1-profile__stage','cbv1-home-text-in','prefers-reduced-motion','.cbv1-mobile-brand','.cbv1-home-map']) {
  if(!theme.includes(token)) throw Error('Missing canonical rule: '+token);
}
if(/html\.cb-cimabecco-v1\s*,\s*(?:\/\*[\s\S]*?\*\/\s*)?\.cbv1-shell\s*\{/.test(theme)) throw Error('Shell must never target the document root');
if(theme.includes('cb-terra-forma')) throw Error('V1 depends on the historical root class');
console.log('CimaBecco: one root, one theme, shared shell and real home.');
