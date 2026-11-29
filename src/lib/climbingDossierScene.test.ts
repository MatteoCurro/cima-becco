import {describe,expect,it} from 'vitest';
import {buildClimbingDossierScene} from './climbingDossierScene';
import type {ClimbingOsmInventoryRecord} from './climbingRichSources';
function record(id:string,kind:ClimbingOsmInventoryRecord['sourceKind'],
  name:string|null,parent:string[]=[],latitude=46):ClimbingOsmInventoryRecord {
  return {id,sourceKind:kind,name,gradeReported:null,gradeSystemReported:null,
    lat:latitude,lng:11,sourceUrl:'https://www.openstreetmap.org/node/1',
    pointMethod:'osm_node',lengthMinReportedM:null,lengthMaxReportedM:null,routeCountReported:null,
    relationStatus:'source_only',uniqueParentSourceIds:parent,
    uniqueCragParentSourceIds:parent.filter(s=>s.includes('relation:')),
    uniqueAreaParentSourceIds:[],nestedCragSectorCandidate:false,
    sectorIdentityVerified:false,parentEvidence:[],qualityGate:'G0',
    sourceOnly:true,individualPageAllowed:false,seoIndexable:false};
}
describe('climbing dossier exact-source route map and bidirectional navigation',()=>{
  const parent=record('osm:relation:200','crag','Falesia Gialla');
  const first=record('osm:node:1','route','Alfa',[parent.id]);
  const second=record('osm:node:2','route','Beta',[parent.id]);
  const unnamed=record('osm:node:3','route',null,[parent.id]);
  const unlinked=record('osm:node:4','route','Altra');
  const records=[parent,first,second,unnamed,unlinked];
  it('maps ALL exact OSM-linked route points and parent, without truncating route siblings',()=>{
    const scene=buildClimbingDossierScene(records,parent.id);
    expect(scene.siblings.map(r=>r.id)).toEqual([unnamed.id,first.id,second.id]);
    expect(scene.mapPoints).toHaveLength(4);
    expect(scene.mapPoints.map(p=>p.slug)).toContain(unnamed.id);
    expect(scene.mapPoints.map(p=>p.slug)).not.toContain(unlinked.id);
    expect(scene.mappedRoutes).toHaveLength(3);
  });
  it('from a route links both ways and navigates to prev/next exact sister',()=>{
    const scene=buildClimbingDossierScene(records,first.id);
    expect(scene.parent?.id).toBe(parent.id);
    expect(scene.currentIndex).toBe(1);
    expect(scene.previous?.id).toBe(unnamed.id);
    expect(scene.next?.id).toBe(second.id);
    expect(scene.mapPoints.map(p=>p.slug)).toContain(parent.id);
    expect(scene.mapPoints.map(p=>p.slug)).toContain(second.id);
  });
  it('never assigns a parent to an unrelated or ambiguous route',()=>{
    const orphan=buildClimbingDossierScene(records,unlinked.id);
    expect(orphan.parent).toBeNull();
    expect(orphan.next).toBeNull();
    expect(orphan.mapPoints.map(p=>p.slug)).toEqual([unlinked.id]);
    const a=record('osm:relation:205','crag','Another');
    const bad=record('osm:node:6','route','Candidate',[a.id,parent.id]);
    const ambiguous=buildClimbingDossierScene([parent,a,bad],bad.id);
    expect(ambiguous.parent).toBeNull();
    expect(ambiguous.mapPoints.map(p=>p.slug)).toEqual([bad.id]);
  });
  it('maps real OSM route-line coordinates without drawing artificial pitch edges',()=>{
    const withLine={...first,sourceGeometryLineCoordinates:[
      [11.01,46.01],[11.02,46.02],[11.025,46.03]]};
    const scene=buildClimbingDossierScene([parent,withLine,second],parent.id);
    expect(scene.mapLines).toEqual([{
      slug:first.id,name:'Alfa',
      coordinates:[[11.01,46.01],[11.02,46.02],[11.025,46.03]],
    }]);
    const routeScene=buildClimbingDossierScene([parent,withLine,second],withLine.id);
    expect(routeScene.mapLines).toHaveLength(1);
    expect(routeScene.mapPoints).toHaveLength(3);
    const invalid={...second,sourceGeometryLineCoordinates:[[11,46],[111,46]]};
    expect(buildClimbingDossierScene([parent,invalid],parent.id).mapLines).toEqual([]);
    expect(buildClimbingDossierScene([parent,first,second],parent.id).mapLines).toEqual([]);
  });
  it('does not create a pitch geometry from route lengths or parent centroid',()=>{
    const off=record('osm:node:8','route','Line',[parent.id],Number.NaN);
    const scene=buildClimbingDossierScene([parent,off],parent.id);
    expect(scene.mappedRoutes).toHaveLength(0);
    expect(scene.mapPoints.map(p=>p.slug)).toEqual([parent.id]);
  });
});
