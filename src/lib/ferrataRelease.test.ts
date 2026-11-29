import { describe,expect,it } from 'vitest';
import actual from '../../public/data/atlas/ferrata-dossiers-v1.json';
import { filteredFerrataRelease, publishableFerrata, officialFerrataSource } from './ferrataRelease';

function clone<T>(obj:T):T{return JSON.parse(JSON.stringify(obj)) as T;}
const release=clone(actual);
const first=clone(release.entities[0]);

describe('Ferrate G1→G2 official-source release',()=>{
  it('loads 17 documented official G2 identities across two providers',()=>{
    const rows=filteredFerrataRelease(release);
    expect(rows).toHaveLength(17);
    expect(new Set(rows.map(p=>p.slug)).size).toBe(17);
    expect(new Set(rows.map(p=>p.sources[0].id)).size).toBe(17);
    expect(rows.every(p=>p.quality.gate==='G2'&&p.quality.identityGatePassed==='G1')).toBe(true);
  });
  it('rejects an arbitrary source as a false G2',()=>{
    expect(publishableFerrata({...first,sources:[{...first.sources[0],
      url:'https://example.com/other'}]})).toBe(false);
    expect(publishableFerrata({...first,sourceIds:{valGardenaOutdoor:'999'}})).toBe(false);
    expect(publishableFerrata({...first,slug:'bad/slug'})).toBe(false);
  });
  it('does not confuse a source waypoint with the ferrata entrance',()=>{
    expect(first.geo.point.role).toBe('official_route_reference_not_ferrata_entry');
    expect(first.geo.ferrataGeometry).toBeNull();
    expect(publishableFerrata({...first,geo:{...first.geo,
      point:{...first.geo.point,role:'technical_ferrata_entrance'}}})).toBe(false);
    expect(publishableFerrata({...first,geo:{...first.geo,ferrataGeometry:{type:'LineString'}}})).toBe(false);
  });
  it('never publishes G1/G0 or current safety assertions via G2 loader',()=>{
    for(const quality of [
      {...first.quality,gate:'G1',seoIndexable:false},
      {...first.quality,reviewRequired:true},
      {...first.quality,operationalStatusVerified:true},
      {...first.quality,safetyVerified:true},
      {...first.quality,osmCrosswalkVerified:true},
      {...first.quality,routingAllowed:true},
      {...first.quality,technicalRouteGeometryVerified:true},
    ])expect(publishableFerrata({...first,quality})).toBe(false);
  });
  it('rejects missing original scale/source and invented metrics',()=>{
    expect(publishableFerrata({...first,technicalDifficulty:{
      ...first.technicalDifficulty,fact:{...first.technicalDifficulty.fact,
        sourceUrl:'https://example.com/unattributed'}}})).toBe(false);
    expect(publishableFerrata({...first,reportedWholeTour:{
      ...first.reportedWholeTour,distanceKm:{...first.reportedWholeTour.distanceKm,
        sourceUrl:'https://example.com/fake',value:50}}})).toBe(false);
  });
  it('accepts only full first-party Garda Trentino dossiers and preserves two grade scales',()=>{
    const entries=filteredFerrataRelease(release);
    const tr=entries.filter(e=>e.sourceIds.visitTrentinoTour);
    expect(tr).toHaveLength(8);
    expect(tr.find(e=>e.slug==='rio-sallagoni')?.technicalDifficulty.sourceGradeVerbatim).toBe('C T6');
    expect(tr.find(e=>e.slug==='colodri-colt')?.technicalDifficulty.sourceGradeVerbatim).toBe('A/B T5');
    expect(tr.find(e=>e.slug==='fausto-susatti-cima-capi')?.documentedAlternativeTours[0].sourceTourId).toBe('8270049');
    expect(officialFerrataSource('https://www.visittrentino.info/it/guida/tour/via-ferrata-rio-sallagoni_tour_10449288')?.id).toBe('10449288');
    expect(officialFerrataSource('https://evil.example/fake_tour_10449288')).toBeNull();
    expect(publishableFerrata({...tr[0],sourceIds:{visitTrentinoTour:'0000'}})).toBe(false);
  });
  it('preserves original Val Gardena slash grades and one Oskar alternative',()=>{
    const entries=filteredFerrataRelease(release);
    expect(entries.find(e=>e.slug==='oskar-schuster-sassopiatto')?.technicalDifficulty.originalValue).toBe('B/C');
    expect(entries.find(e=>e.slug==='meisules-mesules')?.technicalDifficulty.originalValue).toBe('C/D');
    const oskar=entries.find(e=>e.slug==='oskar-schuster-sassopiatto');
    expect(oskar?.documentedAlternativeTours.map(t=>t.sourceTourId)).toEqual(['810055351']);
    expect(entries.every(e=>e.sourceIds.valGardenaOutdoor!=='810055351')).toBe(true);
    expect(publishableFerrata({...first,technicalDifficulty:{
      ...first.technicalDifficulty,originalValue:'B/C'}})).toBe(true);
    expect(publishableFerrata({...first,technicalDifficulty:{
      ...first.technicalDifficulty,originalValue:'A/F'}})).toBe(false);
  });
  it('holds duplicate source IDs or slugs and inconsistent manifests',()=>{
    const other=clone(first);
    other.slug='different-ferrata';
    other.id='cb-ferrata-9999';
    const altered=clone(release);
    altered.entities=[first,other];
    altered.counts.identityG1Verified=2;
    altered.counts.informativeG2Published=2;
    expect(filteredFerrataRelease(altered)).toHaveLength(0);
    other.sourceIds.valGardenaOutdoor='98987';
    expect(filteredFerrataRelease(altered)).toHaveLength(0);
    altered.entities=[first];
    altered.counts.identityG1Verified=5;
    expect(filteredFerrataRelease(altered)).toHaveLength(0);
  });
  it('retains source-named refuges as names, not unverified internal relations',()=>{
    for(const row of filteredFerrataRelease(release)){
      expect(row.relations).toEqual([]);
      expect(row.media).toEqual([]);
      expect(row.quality.technicalRouteGeometryVerified).toBe(false);
      expect(row.technicalSection.entry).toBeNull();
      expect(row.technicalSection.exit).toBeNull();
    }
  });
});
