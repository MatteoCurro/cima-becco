import { describe,expect,it } from 'vitest';
import { scopedRoutePhysicalEffort } from './routeClassification';

const m=(value:number,basis='same verified trace')=>({value,basis});
describe('scoped physical effort, not a technical grade',()=>{
  it('uses the same thresholds and explains the strongest factor',()=>{
    for(const [d,g,tag,why] of [
      [6999,399,'MERENDEROS','sotto le soglie'],
      [7000,100,'NON SPIANA','lunghezza'],
      [12000,0,'STRATTONA','lunghezza'],
      [6000,800,'STRATTONA','salita totale'],
      [2000,320,'STRATTONA','salita media'],
    ] as const){
      const x=scopedRoutePhysicalEffort({scope:'outing',distanceM:m(d),gainM:m(g)});
      expect(x.tag).toBe(tag);
      expect(x.why).toContain(why);
      expect(x.eligibleForFullEffortFilter).toBe(true);
    }
  });
  it('uses only lower bounds on incomplete evidence; never a density endorsement',()=>{
    expect(scopedRoutePhysicalEffort({scope:'outing',distanceM:m(3500)}).tag).toBeNull();
    expect(scopedRoutePhysicalEffort({scope:'outing',distanceM:m(14000)})).toMatchObject({tag:'STRATTONA',lowerBound:true,eligibleForFullEffortFilter:false});
    expect(scopedRoutePhysicalEffort({scope:'partial',distanceM:m(2000),gainM:m(320)}).tag).toBeNull();
    expect(scopedRoutePhysicalEffort({scope:'partial',distanceM:m(6000),gainM:m(870)})).toMatchObject({tag:'STRATTONA',lowerBound:true,eligibleForFullEffortFilter:false});
  });
  it('does not combine an approach with the technical section, or make the short section an easy outing',()=>{
    const x=scopedRoutePhysicalEffort({scope:'equipped-section',distanceM:m(500,'ferrata'),gainM:m(80,'giro completo')});
    expect(x).toMatchObject({tag:null,metrics:'',eligibleForFullEffortFilter:false});
    expect(x.why).toContain('tracciati diversi');
    const y=scopedRoutePhysicalEffort({scope:'equipped-section',distanceM:m(500),gainM:m(80)});
    expect(y).toMatchObject({tag:null,scopeLabel:'solo tratto attrezzato',eligibleForFullEffortFilter:false});
    expect(scopedRoutePhysicalEffort({scope:'approach',distanceM:m(4500),gainM:m(750)}))
      .toMatchObject({tag:'STRATTONA',scopeLabel:'solo avvicinamento',eligibleForFullEffortFilter:false});
  });
  it('imports P10 and P11 in the fixture only, keeping stage scope and zero invented grades',()=>{
    const rows=[{id:'P10',d:18600,g:1505,reason:'lunghezza'},{id:'P11',d:13000,g:183,reason:'lunghezza'}];
    for(const {id,d,g,reason} of rows){
      const x=scopedRoutePhysicalEffort({scope:'stage',distanceM:m(d,id),gainM:m(g,id)});
      expect(x).toMatchObject({tag:'STRATTONA',scopeLabel:'tappa completa',lowerBound:false});
      expect(x.why).toContain(reason);
      expect(x).not.toHaveProperty('technicalGrade');
    }
  });
  it('rejects invalid numbers and unsourced measurements',()=>{
    expect(scopedRoutePhysicalEffort({scope:'outing',distanceM:m(-4),gainM:m(Infinity)}).metrics).toBe('');
    expect(scopedRoutePhysicalEffort({scope:'outing',distanceM:m(13000,' '),gainM:m(0)}).tag).toBeNull();
  });
});
