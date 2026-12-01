/** Prevent CimaBecco V1 from turning into per-category CSS overrides. */
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../'+path,import.meta.url), 'utf8');
const theme = read('src/cimabecco-v1/cimabecco-v1.css');
const adapter = read('src/terraFormaIntegration.css');
const oldZip = read('src/terraFormaOriginalScoped.css');
const required = ['--cbv1-font-display:', '--cbv1-font-body:',
  '.cbv1-shell--balanced', '.cbv1-dossier-shell',
  '.cbv1-index__title', '.cbv1-profile__stage',
  'cbv1-home-text-in', 'prefers-reduced-motion'];
for (const token of required) {
  if (!theme.includes(token)) throw Error('Missing shared V1 theme rule: '+token);
}
for (const token of ['--cbv1-font-display:', '--cbv1-font-body:',
  '--cbv1-green:', '--cbv1-pink:']) {
  const count=theme.split(token).length-1;
  if (count!==1) throw Error('Shared V1 token must be defined once: '+token+' ('+count+')');
}
if (adapter.includes('html.cb-terra-forma.cb-cimabecco-v1')) {
  throw Error('New CimaBecco V1 rules belong in the V1 theme, not the Terra adapter');
}
if (oldZip.includes('cbv1-')||oldZip.includes('cb-cimabecco-v1')) {
  throw Error('Historic Terra prototype CSS must not import CimaBecco V1 rules');
}
console.log('CimaBecco V1 CSS owns shared shell, profile, home and dossier tokens.');
