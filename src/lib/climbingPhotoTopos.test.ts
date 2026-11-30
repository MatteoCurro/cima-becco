import {describe,expect,it} from 'vitest';
import {approvedToposForRoutes,commonsPhotoSrc,parseApprovedTopos} from './climbingPhotoTopos';

const payload={
  schema:'cimabecco.climbing-photo-topos-approved.v1',
  qualityGate:'G1',seoIndexable:false,photoCount:1,routeLinksCount:1,
  photos:[{
    commonsFile:'Rock.jpg',
    media:{author:'Test','license':'CC-BY-SA-4.0',
      licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',
      sourcePageUrl:'https://commons.wikimedia.org/wiki/File:Rock.jpg',
      reviewedAt:'2026-11-30'},
    routes:[{curatedRouteId:'cragguide:a',osmRouteId:'osm:node:123',
      name:'Test',gradeReported:'6a',evidenceUrl:'https://www.openstreetmap.org/node/123',
      points:[{x:0.1,y:0.9,marker:null,dottedNext:false},
        {x:0.5,y:0.2,marker:'A',dottedNext:false}]}]
  }]
};
describe('approved climbing photography overlays',()=>{
  it('accepts only a verified G1 manifest and exact route identities',()=>{
    const good=parseApprovedTopos(payload);
    expect(approvedToposForRoutes(good,['cragguide:a'])).toHaveLength(1);
    expect(approvedToposForRoutes(good,['cragguide:b'])).toHaveLength(0);
  });
  it('rejects staging G0 and unlicensed media',()=>{
    expect(()=>parseApprovedTopos({...payload,qualityGate:'G0'})).toThrow();
    expect(()=>parseApprovedTopos({...payload,photos:[
      {...payload.photos[0],media:{...payload.photos[0].media,license:'Unknown'}}
    ]})).toThrow();
  });
  it('does not misinterpret photo coordinates as geographic route points',()=>{
    expect(()=>parseApprovedTopos({...payload,photos:[
      {...payload.photos[0],routes:[{...payload.photos[0].routes[0],
        points:[{x:120,y:0.9,marker:null,dottedNext:false},
          {x:0.5,y:0.2,marker:'A',dottedNext:false}]}]}
    ]})).toThrow();
    expect(commonsPhotoSrc('Rock Face.jpg')).toContain('Rock_Face.jpg');
  });
});
