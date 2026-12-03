import { readFile } from 'node:fs/promises';

const load = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const [gyms, cai, configured] = await Promise.all([
  load('../public/data/atlas/climbing-gyms-v1.json'),
  load('../public/data/atlas/cai-organizations-v1.json'),
  load('./qa-org-board-allowlist.json'),
]);
const [mode, ...rest] = process.argv.slice(2);
if (rest.length || !['--report','--local-sql'].includes(mode)) throw new Error('Use exactly --report or --local-sql.');
if (cai.isPublished !== true || !Array.isArray(cai.entities) || !Array.isArray(gyms.gyms)) {
  throw new Error('Expected published canonical Atlas inputs.');
}
if (!Array.isArray(configured) || configured.length < 2 || configured.length > 8) {
  throw new Error('A small reviewed allowlist (2–8) is required.');
}

const keys = new Set(), slugs = new Set(), rows = [];
for (const item of configured) {
  const { kind, atlasId, expectedSlug } = item;
  const input = kind === 'gym' ? gyms.gyms : kind === 'cai' ? cai.entities : null;
  if (!input || Object.keys(item).sort().join(',') !== 'atlasId,expectedSlug,kind') {
    throw new Error('Unexpected allowlist fields or kind.');
  }
  const idPattern = kind === 'gym' ? /^it-gym-[0-9]+$/ : /^org:cai:(sezione|sottosezione):[a-zA-Z0-9-]+$/;
  if (typeof atlasId !== 'string' || !idPattern.test(atlasId)) throw new Error('Invalid canonical ID.');
  const found = input.filter(row => (kind === 'gym' ? row.id : row.organizationId || row.id) === atlasId);
  if (found.length !== 1 || found[0].slug !== expectedSlug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(expectedSlug)) {
    throw new Error('Allowlist identity changed or is ambiguous: ' + atlasId);
  }
  const row = found[0];
  const label = kind === 'gym' ? row.name : row.displayName || row.name;
  if (typeof label !== 'string' || !label.trim() || label.trim().length > 200 ||
      keys.has(kind + ':' + atlasId) || slugs.has(kind + ':' + expectedSlug)) {
    throw new Error('Invalid or duplicate allowlist identity: ' + atlasId);
  }
  keys.add(kind + ':' + atlasId);
  slugs.add(kind + ':' + expectedSlug);
  rows.push({ kind, atlasId, slug: expectedSlug, label });
}
if (!rows.some(row => row.kind === 'gym') || !rows.some(row => row.kind === 'cai')) {
  throw new Error('Both CAI and gym are required in the pilot.');
}

if (mode === '--report') {
  console.log(JSON.stringify({ canonicalCounts: { gyms: gyms.gyms.length, cai: cai.entities.length }, pilot: rows }, null, 2));
} else {
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const values = rows.map(r => [r.kind,r.atlasId,r.slug,r.label].map(quote).join(',')).map(r => '(' + r + ')').join(',\n');
  console.log(`-- Disposable CI only; never run against an Atlante/Supabase hosted connection.
begin;
set local standard_conforming_strings=on;
do $guard$
begin
  if current_database() <> 'cb_org_disposable_ci' then
    raise exception 'not the disposable CI database';
  end if;
end
$guard$;
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values
${values};
commit;`);
}
