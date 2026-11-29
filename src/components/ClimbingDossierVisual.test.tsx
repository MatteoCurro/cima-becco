import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {ClimbingHero,ClimbingFacts,ClimbingRouteExplorer,ClimbingRoutePager,
  climbingSourceOverview,climbingSourceMetrics} from './ClimbingDossierVisual';
import type {ClimbingOsmInventoryRecord} from '../lib/climbingRichSources';
import {summarizeClimbingCragRoutes} from '../lib/climbingTechnicalMetadata';

function osm(id:string,kind:ClimbingOsmInventoryRecord['sourceKind'],
  name:string|null):ClimbingOsmInventoryRecord{
  return {id,sourceKind:kind,name,gradeReported:null,gradeSystemReported:null,
    lat:46,lng:11,sourceUrl:'https://www.openstreetmap.org/node/1',
    pointMethod:'osm_node',lengthMinReportedM:null,lengthMaxReportedM:null,
    routeCountReported:null,originalSourceTags:{},
    relationStatus:'source_only',uniqueParentSourceIds:[],
    uniqueCragParentSourceIds:[],uniqueAreaParentSourceIds:[],
    nestedCragSectorCandidate:false,sectorIdentityVerified:false,
    parentEvidence:[],qualityGate:'G0',sourceOnly:true,
    individualPageAllowed:false,seoIndexable:false};
}
describe('climbing details: actual reusable refuge-style editorial content',()=>{
  const crag=osm('osm:relation:20','crag','Parete Sud');
  const one={...osm('osm:node:1','route','Via del Sole'),
    gradeReported:'6b',gradeSystemReported:'french',lengthMinReportedM:24,
    lengthMaxReportedM:24,originalSourceTags:{'climbing:bolts':'9','climbing:pitches':'1'}};
  const two={...osm('osm:node:2','route','Via del Bosco'),gradeReported:'5c',
    gradeSystemReported:'french'};
  const unknown=osm('osm:node:3','route',null);
  it('describes only source-verified route facts and links the route parent',()=>{
    const text=climbingSourceOverview(one,null,crag);
    expect(text).toContain('6b');
    expect(text).toContain('24 m');
    expect(text).toContain('1 tiro dichiarato');
    expect(text).toContain('Parete Sud');
    expect(text).toContain('non un attacco verificato');
    const metrics=climbingSourceMetrics(one,null);
    expect(metrics.map(x=>x.label)).toEqual([
      'Grado originale','Lunghezza','Tiri dichiarati','Spit riportati']);
  });
  it('sums only directly attributed source routes, never total physical crag routes',()=>{
    const summary=summarizeClimbingCragRoutes([one,two,unknown]);
    const overview=climbingSourceOverview(crag,summary,null);
    expect(overview).toContain('3 vie direttamente collegate');
    expect(overview).toContain('2 delle quali con grado');
    expect(overview).toContain('non è necessariamente completo');
    const html=renderToStaticMarkup(<ClimbingHero
      kind="falesia" name="Parete Sud" overview={overview}
      metrics={climbingSourceMetrics(crag,summary)}/>);
    expect(html).toContain('cb-climb-topographic');
    expect(html).toContain('Vie collegate OSM');
    expect(html).toContain('Scheda documentale G0');
    expect(html).toContain('<svg');
  });
  it('the crag route list retains ungraded/unnamed lines and links every detail',()=>{
    const html=renderToStaticMarkup(<ClimbingRouteExplorer
      routes={[one,two,unknown]}/>);
    expect(html).toContain('Via del Sole');
    expect(html).toContain('Via del Bosco');
    expect(html).toContain('Via senza nome');
    expect(html).toContain('via=osm%3Anode%3A3');
    expect(html).toContain('via=osm%3Anode%3A2');
  });
  it('route detail links to parent AND prior/next route in exact source group',()=>{
    const html=renderToStaticMarkup(<ClimbingRoutePager
      routes={[one,two,unknown]} index={1} parent={crag}
      href={r=>'/falesie/?via='+encodeURIComponent(r.id)}/>);
    expect(html).toContain('Via precedente');
    expect(html).toContain('Via successiva');
    expect(html).toContain('Via del Sole');
    expect(html).toContain('Via senza nome');
    expect(html).toContain('luogo=osm%3Arelation%3A20');
  });
  it('uses real SVG pictograms and collapses unknown technical fields',()=>{
    const html=renderToStaticMarkup(<ClimbingFacts items={[
      {label:'Lunghezza della via',value:'24 m'},
      {label:'Rinvii consigliati',value:'Non censito'},
    ]}/>);
    expect(html).toContain('<svg');
    expect(html).toContain('cb-climb-fact-icon');
    expect(html).toContain('Altri campi non censiti (1)');
    expect(html).toContain('24 m');
  });
});
