import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { pilotCellKeys, searchTrailPilot } from './trailSearchPilot';
import { matchTrailSearchArea } from './trailAreaSearch';
const center={lng:12.986219,lat:43.316065};
const source=value=>new Response(JSON.stringify(value));
it.runIf(process.env.CB_TRAIL_PILOT_PROOF==='true')('has the same exact matches as full original geometries at six real centers', async()=>{
  const read=(path)=>JSON.parse(readFileSync(path,'utf8'));
  const manifest=read('package-index/manifest.json');
  const sourceFiles=new Map();
  const cells=new Map();
  const zones=new Map(manifest.zones.map(r=>[r.zone,r.file]));
  for(const name of manifest.zones) {
    for(const [key,value] of Object.entries(read(join('package-index',name.file))))cells.set(key,value);
  }
  expect(zones.size).toBe(57);
  const localFetcher=async (input)=>source(read(join('package-pilot',String(input).split('/').pop())));
  const centers=[
    {lng:12.1357,lat:46.5405},{lng:11.80,lat:45.87},{lng:6.969,lat:45.794},
    {lng:13.577,lat:42.853},{lng:15.005,lat:37.751},center,
  ];
  for(const point of centers){
    const matches=new Set();
    for(const key of pilotCellKeys(point)){
      for(const [id,slugs] of cells.get(key)??[]){
        if(!sourceFiles.has(id))sourceFiles.set(id,new Map(read(join('public/data',manifest.files[id])).routes.map(r=>[r.slug,r])));
        for(const slug of slugs){
          const route=sourceFiles.get(id).get(slug);
          if(['run','cycle'].includes(route.activity??''))continue;
          const original=(route.segments??[route.coordinates]);
          if(matchTrailSearchArea(point,{kind:'network',parts:original}))matches.add(id+':'+slug);
        }
      }
    }
    const result=await searchTrailPilot(point,new AbortController().signal,localFetcher);
    expect(result.results.map(r=>r.key).sort()).toEqual([...matches].sort());
  }
});
