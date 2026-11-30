import {describe,expect,it} from 'vitest';
import {TOPO_V2_SCHEMA,fromLegacyTopoPath,validatePhotoTopoV2,legacyTopoPathFromV2,
  topoSvgSegments,snapTopoPoint,photoPointInCrop,cropPointInPhoto,newTopoHistory,
  commitTopoHistory,undoTopoHistory,redoTopoHistory,editTopoPoint,insertTopoPoint,
} from './climbingTopoV2';
const legacy='0.12,0.82:|0.45,0.49B|0.72,0.12A';
const base=()=>fromLegacyTopoPath({routeId:'cragguide:via-test',
  commonsFile:'Parete_Nord.jpg',path:legacy,assetVersion:'2026-11-30'});
describe('M3 photo topo v2 — independent of G1 and GPS',()=>{
  it('roundtrips exact legacy straight-line notation with source markers and dashed spans',()=>{
    const draft=base();
    expect(draft.schema).toBe(TOPO_V2_SCHEMA);
    expect(legacyTopoPathFromV2(draft)).toBe(legacy);
    expect(draft.points).toHaveLength(3);
  });
  it('serializes richer data without losing source-compatible raw points',()=>{
    const draft=base();
    draft.points[0].curveNext=true;
    draft.points[2].anchorId='approved:via-7:belay-2';
    draft.displayOrder=2;
    expect(validatePhotoTopoV2(draft)).toEqual(draft);
    expect(legacyTopoPathFromV2(draft)).toBe(legacy);
    const s=topoSvgSegments(draft.points);
    expect(s[0].d).toContain(' C ');
    expect(s[0].dotted).toBe(true);
    expect(s[1].d).toContain(' L ');
  });
  it('keeps normalized photo coordinates aligned across crops and device sizes',()=>{
    const crop={x:.2,y:.1,width:.5,height:.6};
    const original={x:.45,y:.52};
    const view=photoPointInCrop(original,crop);
    expect(view.x).toBeCloseTo(.5);
    expect(view.y).toBeCloseTo(.7);
    expect(cropPointInPhoto(view,crop)).toEqual({x:original.x,y:original.y});
    expect(photoPointInCrop(original,{x:0,y:0,width:1,height:1})).toEqual(original);
    // Geometry is photo-based; no device pixels are persisted.
  });
  it('snap belays across routes only inside tolerance, with original anchor ID',()=>{
    const at={...base().points[2],x:.305,y:.405};
    expect(snapTopoPoint(at,[{id:'approved:via8:2',x:.3,y:.4}]))
      .toMatchObject({x:.3,y:.4,anchorId:'approved:via8:2'});
    expect(snapTopoPoint(at,[{id:'approved:via8:2',x:.4,y:.4}]).anchorId).toBeUndefined();
    expect(snapTopoPoint({...at,marker:'B'},[{id:'approved:via8:2',x:.3,y:.4}]).anchorId)
      .toBeUndefined();
  });
  it('supports independent undo redo and truncates redo on a fresh edit',()=>{
    const initial=newTopoHistory(base());
    const next=commitTopoHistory(initial,insertTopoPoint(initial.present,{
      x:.85,y:.1,marker:null,dottedNext:false,
    }));
    expect(next.present.points).toHaveLength(4);
    const undone=undoTopoHistory(next);
    expect(undone.present.points).toHaveLength(3);
    const restored=redoTopoHistory(undone);
    expect(restored.present.points).toHaveLength(4);
    const changed=commitTopoHistory(undone,editTopoPoint(undone.present,1,{marker:'A'}));
    expect(changed.future).toHaveLength(0);
    expect(redoTopoHistory(changed)).toBe(changed);
  });
  it('rejects source/GPS coordinate contamination and unverifiable photo ids',()=>{
    const draft=base();
    expect(()=>validatePhotoTopoV2({...draft,points:[{...draft.points[0],x:11.2}]})).toThrow();
    expect(()=>validatePhotoTopoV2({...draft,commonsFile:'../foo.png'})).toThrow();
    expect(()=>validatePhotoTopoV2({...draft,crop:{x:.8,y:.8,width:.6,height:.6}})).toThrow();
    expect(()=>validatePhotoTopoV2({...draft,routeId:'osm:node:123'})).toThrow();
    expect(()=>validatePhotoTopoV2({...draft,displayOrder:-1})).toThrow();
  });
  it('stores two different routes on one original photo without merging their identities',()=>{
    const first=base();
    const second=fromLegacyTopoPath({routeId:'cragguide:altra-via',
      commonsFile:first.commonsFile,path:'0.3,0.8|0.6,0.2'});
    expect(first.routeId).not.toBe(second.routeId);
    expect(first.commonsFile).toBe(second.commonsFile);
    expect(legacyTopoPathFromV2(second)).toBe('0.3,0.8|0.6,0.2');
  });
});
