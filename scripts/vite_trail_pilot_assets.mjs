import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const specs = [
  { enabled:'VITE_TRAIL_AREA_PILOT', path:'CB_TRAIL_PILOT_PACK', name:'trail-search-pilot-v1',
    dataset:'italy-legacy-pilot-not-complete',
    file:/^cell-\d+_\d+-([a-f0-9]{12})\.json$/,
    entry:(cell)=>cell },
  { enabled:'VITE_TRAIL_REGION_NETWORK_PILOT', path:'CB_TRAIL_REGIONAL_PACK', name:'trail-region-network-g0-dev',
    dataset:'osm-region-network-g0',
    file:/^network-\d+_\d+-([a-f0-9]{12})\.json$/,
    entry:(cell)=>cell.file },
];

/** A flagged build cannot ship a missing/incomplete or silently modified pack. */
export function trailPilotAssets(env) {
  const assets = new Map();
  if (env.VITE_TRAIL_REGION_NETWORK_PILOT==='true' && env.VITE_TRAIL_AREA_PILOT!=='true')
    throw new Error('Regional trail pilot requires VITE_TRAIL_AREA_PILOT=true.');
  for (const spec of specs) {
    if (env[spec.enabled]!=='true') continue;
    const root=env[spec.path];
    if (!root) throw new Error('Set '+spec.path+' to a staged trail sample.');
    const manifest=readFileSync(join(root,'manifest.json'));
    const parsed=JSON.parse(manifest);
    if (parsed.version!==1 || parsed.dataset!==spec.dataset || parsed.degrees!==.125 ||
        !parsed.cells || typeof parsed.cells!=='object' || Array.isArray(parsed.cells) ||
        !Object.keys(parsed.cells).length) throw new Error('Invalid trail pilot manifest: '+spec.name);
    assets.set('data/'+spec.name+'/manifest.json',manifest);
    for (const [key,cell] of Object.entries(parsed.cells)) {
      if (!/^\d+:\d+$/.test(key)) throw new Error('Invalid trail cell: '+key);
      const file=spec.entry(cell);
      if (file===null) continue;
      const match=typeof file==='string' && file.match(spec.file);
      if (!match || !file.includes('-'+key.replace(':','_')+'-')) throw new Error('Invalid trail sample filename: '+file);
      const bytes=readFileSync(join(root,file));
      if (createHash('sha256').update(bytes).digest('hex').slice(0,12)!==match[1])
        throw new Error('Trail sample digest mismatch: '+file);
      assets.set('data/'+spec.name+'/'+file,bytes);
    }
  }
  return {
    name:'cima-trail-pilot-assets',
    configureServer(server) {
      const base=server.config.base.replace(/\/$/,'');
      server.middlewares.use((request,response,next)=>{
        const url=request.url?.split('?')[0]??'';
        const bytes=assets.get(url.slice(base.length+1));
        if (!url.startsWith(base+'/') || !bytes) return next();
        response.setHeader('content-type','application/json; charset=utf-8');
        response.end(bytes);
      });
    },
    generateBundle() {
      for (const [fileName,source] of assets) this.emitFile({type:'asset',fileName,source});
    },
  };
}
