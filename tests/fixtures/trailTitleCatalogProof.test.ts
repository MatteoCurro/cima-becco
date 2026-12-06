import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import type { TrekProject, TrekSourceStage } from '../../src/components/AlpineAtlasPage';
import { suggestTrailTitle, trailTitleShape, type TrailTitleEvidence } from '../../src/lib/trailTitleEvidence';
import { scopedRoutePhysicalEffort } from '../../src/lib/routeClassification';
import { isDocumentedTitlePilot } from '../../src/lib/trailStageTitlePilot';

const read = async <T>(path: string): Promise<T> => JSON.parse(await readFile(path, 'utf8')) as T;
const cases = [
  { code: 'P11', km:13, gain:183, tag:'STRATTONA', from: 'Rifugio Duca degli Abruzzi', to: 'Pietracamela' },
  { code: 'B04', km:17.5, gain:298, tag:'STRATTONA', from: 'Rifugio Lagazuoi', to: 'Albergo Rifugio Ospitale' },
  { code: 'C18N', km:6.4, gain:243, tag:'MERENDEROS', from: 'Rifugio Alpe di Tires', to: 'Rifugio Sasso Piatto' },
  { code: 'C19N', km:13.3, gain:634, tag:'STRATTONA', from: 'Rifugio Sasso Piatto', to: 'Selva di Val Gardena' },
] as const;
const project = async () => {
  const {projects} = await read<{projects:TrekProject[]}>('public/data/trekking-projects.json');
  const trek = projects.find(row=>row.slug==='sentiero-italia');
  if(!trek?.documentedStages?.length) throw new Error('Missing published Sentiero Italia stages');
  return trek;
};
const exactStage = (trek:TrekProject,slug:string) => {
  const stage = trek.documentedStages?.find(row=>row.slug===slug);
  if(!stage) throw new Error('Missing stage '+slug);
  return stage;
};
const fold=(v:string|undefined)=>v?.toLocaleLowerCase('it-IT').trim();
const link=(trek:string,stage:string)=>'/trekking/'+trek+'/'+stage+'/';

describe('read-only evidence on existing trekking catalog and original geometries',()=>{
  for(const entry of cases) it(entry.code+' preserves the official identity, title and canonical path',async()=>{
    const trek = await project();
    const slug = 'tappa-si-'+entry.code.toLowerCase();
    const stage = exactStage(trek,slug);
    const origin='https://sentieroitalia.cai.it/track/si-'+entry.code.toLowerCase()+'/';
    expect(stage.sourceUrl).toBe(origin);
    expect(stage.type).toBe('source_published_stage');
    expect(stage.geometryPath).toBe('/data/trekking-tracks/sentiero-italia/'+slug+'.json');
    expect(fold(stage.from)).toBe(fold(entry.from));
    expect(fold(stage.to)).toBe(fold(entry.to));
    const gpx=await read<{sourceStageId:string;sourceUrl:string;parts:[number,number][][]}>('public'+stage.geometryPath);
    expect(gpx.sourceUrl).toBe(origin);
    expect(gpx.sourceStageId).toBe(stage.sourceStageId);
    const snapshot=JSON.stringify(stage);
    expect([stage.reportedDistanceKm,stage.reportedGainM]).toEqual([entry.km,entry.gain]);
    const d={value:entry.km*1000,basis:origin},gain={value:entry.gain,basis:origin};
    expect(scopedRoutePhysicalEffort({scope:'stage',distanceM:d,gainM:gain}))
      .toMatchObject({tag:entry.tag,scopeLabel:'tappa completa',eligibleForFullEffortFilter:true});
    expect(scopedRoutePhysicalEffort({scope:'stage',distanceM:d,gainM:{...gain,basis:origin+'#other-scope'}}))
      .toMatchObject({tag:null,eligibleForFullEffortFilter:false});
    const geometry={scope:'complete' as const, parts:gpx.parts};
    const evidence:TrailTitleEvidence={audience:'atlas',geometry,ref:entry.code,
      documentedShape:{value:'line',sourceId:origin},places:[
        {role:'start',name:entry.from,sourceId:origin+'#from',publicLabel:'public-poi',witness:'reconciled'},
        {role:'end',name:entry.to,sourceId:origin+'#to',publicLabel:'general-area',witness:'reconciled'},
      ]};
    const shown=suggestTrailTitle({...evidence,original:{kind:'official',value:stage.title}});
    expect(shown).toMatchObject({kind:'preserved',title:stage.title,aliases:[entry.from,entry.to,entry.code]});
    const proposed=suggestTrailTitle(evidence);
    if(trailTitleShape(geometry)==='line')expect(proposed).toMatchObject({kind:'linear',title:'Da '+entry.from+' a '+entry.to});
    else expect(proposed).toMatchObject({kind:'neutral',title:'Sentiero '+entry.code});
    expect(isDocumentedTitlePilot(trek.slug,stage)).toBe(entry.code==='P11');
    expect(JSON.stringify(stage)).toBe(snapshot);
    expect(link(trek.slug,stage.slug)).toBe('/trekking/sentiero-italia/'+slug+'/');
    console.log(JSON.stringify({code:entry.code,parts:gpx.parts.length,points:gpx.parts.reduce((n,p)=>n+p.length,0),shape:trailTitleShape(geometry),proposal:proposed.kind}));
  });

  it('does not allow a network fragment or an undocumented record into the UI pilot',async()=>{
    const trek=await project();
    const {projects}=await read<{projects:TrekProject[]}>('public/data/trekking-projects.json');
    const unresolved=projects.find(row=>row.slug==='alta-via-dolomiti-1')!;
    const noTrack=exactStage(unresolved,'tappa-avd1-02');
    expect(noTrack.geometryPath).toBeFalsy();
    expect(isDocumentedTitlePilot(unresolved.slug,noTrack)).toBe(false);
    const network=projects.find(row=>row.slug==='alta-via-dolomiti-3')!;
    const fragment='osm-hiking-14585072';
    expect(network.routeSlugs).toContain(fragment);
    console.log(JSON.stringify({excludedNetworkRef:fragment,excludedMissingGeometry:noTrack.sourceStageId}));
    const stage=exactStage(trek,'tappa-si-p11');
    for(const input of [
      {...stage,slug:fragment},
      {...stage,geometryPath:undefined},
      {...stage,type:'documented_variant' as const},
      {...stage,sourceUrl:'https://www.openstreetmap.org/relation/7424361'},
    ] as TrekSourceStage[]) expect(isDocumentedTitlePilot(trek.slug,input)).toBe(false);
    expect(suggestTrailTitle({audience:'atlas',geometry:{scope:'partial',parts:[]}}))
      .toEqual({title:'Tratto di rete escursionistica',kind:'neutral',aliases:[]});
  });
});
