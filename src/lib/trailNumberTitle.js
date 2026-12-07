/** A mapped neighbour is a context label, never a route endpoint or access. */
const refPattern = '[A-Z]{0,2}\\d{1,5}[A-Z]{0,2}(?:[-/.][A-Z]{0,2}\\d{1,5}[A-Z]{0,2})?';
const numberedName = new RegExp('^(?:(?:sentiero|percorso|route)\\s+(?:(?:CAI|SAT)\\s+)?(?:n[.°]\\s*)?)?(' + refPattern + ')$', 'i');
const maxDistance = { rifugio:150, bivacco:150, borgo:250, summit:150 };
const cell = .025;
const pad = .004; // >250 m in either axis at Italian latitudes.

export function numberedTrailRef(route) {
  if (route.source !== 'curated' || route.activity !== 'hike' || route.viaFerrataScale
      || route.caiDifficulty === 'EEA' || !/^osm-hiking-[1-9]\d*$/.test(route.slug)) return null;
  return numberedName.exec((route.name || '').trim().replace(/\s+/g,' '))?.[1] ?? null;
}

function label(value) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g,' ') : '';
  return name.length >= 3 && name.length <= 74 && /\p{L}/u.test(name)
    && !/[<>]/.test(name) && !/^(?:cima|monte|rifugio|bivacco|borgo|località|senza nome|non denominato)$/i.test(name)
    ? name : '';
}

export function trailGeographicalArea(route) {
  const pts = route.coordinates ?? [];
  const p = pts[Math.floor(pts.length / 2)] ?? [0, 0, 0];
  const [lng, lat] = p;
  if (lat > 46.1 && lat < 47.2 && lng >= 10.8 && lng < 12) return 'Dolomiti occidentali';
  if (lat > 46.1 && lat < 47.2 && lng >= 12 && lng < 13.5) return 'Dolomiti orientali';
  if (lat > 45 && lat < 47.8 && lng >= 6 && lng < 11) return 'Alpi occidentali e centrali';
  if (lat > 45 && lat < 47.8 && lng >= 11 && lng < 17) return 'Alpi orientali';
  if (lat > 43.3 && lat <= 45.5 && lng >= 8 && lng <= 15) return 'Appennino settentrionale';
  if (lat > 40.5 && lat <= 43.5 && lng >= 10 && lng <= 17) return 'Appennino centrale';
  if (lat > 37 && lat <= 41 && lng >= 13 && lng <= 19) return 'Appennino meridionale';
  if (lat > 36 && lat <= 39 && lng >= 12 && lng <= 16) return 'Sicilia';
  if (lat > 38 && lat <= 42 && lng >= 8 && lng <= 10) return 'Sardegna';
  return route.country === 'Italy' ? 'Italia' : (route.country || 'Area alpina');
}

export function numberedTrailTitle(route) {
  const ref = numberedTrailRef(route);
  if (!ref) return null;
  const place = route.titleLandmark;
  const nearby = place && Object.hasOwn(maxDistance,place.kind) && Number.isFinite(place.distanceM)
    && place.distanceM >= 0 && place.distanceM <= maxDistance[place.kind] ? label(place.name) : '';
  const stop = (route.stops ?? []).filter(p=>Object.hasOwn(maxDistance,p.kind) && Number.isFinite(p.distanceM) &&
    p.distanceM >= 0 && p.distanceM <= maxDistance[p.kind] && label(p.name))
    .sort((a,b)=>a.distanceM-b.distanceM||a.slug.localeCompare(b.slug))[0];
  return 'Sentiero ' + ref + ' · ' + (nearby || stop?.name || trailGeographicalArea(route));
}

export function indexTrailLandmarks(points) {
  const byCell = new Map();
  for (const point of points) {
    const {lat,lng,kind,id} = point, name = label(point.name);
    if (!name || !id || !Object.hasOwn(maxDistance,kind) || !Number.isFinite(lat) || !Number.isFinite(lng) ||
        lat < 35 || lat > 48 || lng < 5 || lng > 19) continue;
    const key = Math.floor(lat / cell) + ':' + Math.floor(lng / cell);
    if (!byCell.has(key)) byCell.set(key,[]);
    const display = /^(rifugio|bivacco)$/i.test(kind) &&
      !/^(?:rif\.?\s|rifugio\b|bivacco\b|biv\.?\s|capanna\b|hütte\b)/i.test(name)
      ? kind[0].toUpperCase()+kind.slice(1)+' '+name : name;
    byCell.get(key).push({lat,lng,kind,id,name:display});
  }
  return byCell;
}

// Do not associate points to long, possibly missing links in simplified legacy geometry.
function segmentDistance([ax,ay], [bx,by], lng, lat, sx) {
  const x = (ax-lng)*sx, y=(ay-lat)*111320;
  const dx=(bx-ax)*sx, dy=(by-ay)*111320;
  const len2=dx*dx+dy*dy;
  if (len2>500*500) return Math.min(Math.hypot(x,y),Math.hypot(x+dx,y+dy));
  const t=len2 ? Math.min(1,Math.max(0,-(x*dx+y*dy)/len2)) : 0;
  return Math.hypot(x+t*dx,y+t*dy);
}

export function findTrailLandmark(route, indexed) {
  if (!numberedTrailRef(route) || !Array.isArray(route.coordinates) || route.coordinates.length < 2) return null;
  const coords=route.coordinates;
  if (!coords.every(p=>Number.isFinite(p?.[0])&&Number.isFinite(p?.[1])&&p[0]>=5&&p[0]<=19&&p[1]>=35&&p[1]<=48))
    return null;
  let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
  for(const [lng,lat] of coords){west=Math.min(west,lng);east=Math.max(east,lng);south=Math.min(south,lat);north=Math.max(north,lat);}
  if (east-west > 1 || north-south > 1) return null;
  let best=null, nearest=Infinity;
  for(let y=Math.floor((south-pad)/cell); y<=Math.floor((north+pad)/cell); y++) {
    for(let x=Math.floor((west-pad)/cell); x<=Math.floor((east+pad)/cell); x++) {
      for(const point of indexed.get(y+':'+x)??[]){
        const {lat,lng}=point;
        if(lng<west-pad||lng>east+pad||lat<south-pad||lat>north+pad) continue;
        const sx=111320*Math.cos(lat*Math.PI/180);
        let distance=Infinity;
        for(let i=1;i<coords.length;i++) distance=Math.min(distance,segmentDistance(coords[i-1],coords[i],lng,lat,sx));
        if(distance <= maxDistance[point.kind] &&
          (distance < nearest || (distance === nearest && point.id.localeCompare(best?.sourceId??'')<0))) {
          nearest=distance;
          best={name:point.name,kind:point.kind,distanceM:Math.floor(distance),sourceId:point.id};
        }
      }
    }
  }
  return best;
}
