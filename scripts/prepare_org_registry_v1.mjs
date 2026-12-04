import { readFile } from 'node:fs/promises';

const read = async (name) => JSON.parse(await readFile(new URL('../public/data/atlas/' + name, import.meta.url), 'utf8'));
const [gyms, cai] = await Promise.all([read('climbing-gyms-v1.json'), read('cai-organizations-v1.json')]);
const targets = [
  ...gyms.gyms.map((row) => ['gym', row.id, row.slug, row.name]),
  ...cai.entities.map((row) => ['cai', row.organizationId || row.id, row.slug, row.displayName || row.name]),
];
if (!gyms.gyms.length || !cai.entities.length) throw new Error('Empty catalog');
const keys = new Set(), slugs = new Set();
for (const [kind,id,slug,name] of targets) {
  if (typeof id !== 'string' || (kind === 'gym' ? !/^it-gym-[0-9]+$/.test(id) :
      !/^org:cai:(sezione|sottosezione):[a-zA-Z0-9-]+$/.test(id))) throw new Error('Invalid Atlas ID: ' + id);
  if (typeof slug !== 'string' || slug.length>160 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new Error('Invalid slug for ' + id);
  }
  if (typeof name !== 'string' || !name.trim() || name.trim().length>200) throw new Error('Invalid name for ' + id);
  if (keys.has(kind + ':' + id) || slugs.has(kind + ':' + slug)) throw new Error('Duplicate Atlas identity: ' + id);
  keys.add(kind + ':' + id);
  slugs.add(kind + ':' + slug);
}
const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
const values = targets.map((row) => '(' + row.map(quote).join(',') + ')').join(',\n');
console.log(`-- Generated for manual staging review; does not execute or grant access.
begin;
set local standard_conforming_strings=on;
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values
${values}
on conflict(kind,atlas_id) do update set slug=excluded.slug,display_name=excluded.display_name;
commit;
`);
