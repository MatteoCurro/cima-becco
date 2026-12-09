import {describe,expect,it} from 'vitest';
import {CMS_CATEGORY_KINDS,candidatePoint,candidateSourceImages,parseArchiveCoordinates,jsonPointer} from './atlasV2Workspace';
describe('database workspace projections',()=>{
 it('starts climbing navigation at root sites only',()=>expect(CMS_CATEGORY_KINDS.climbing).toEqual(['climbing_crag']));
 it('reads source coordinates from both archive encodings without rounding or changing the points',()=>{
 const points=[[11.123456789,46.123456789,1234.125],[11.123456788,46.123456788,1234.126]];
 expect(parseArchiveCoordinates({routes:[{coordinates:points}]},'/routes/0/coordinates')).toEqual(points);
 expect(parseArchiveCoordinates([{coordinates:points}],'/0/coordinates')).toEqual(points);
 expect(()=>parseArchiveCoordinates({routes:[{coordinates:[[11,100,2],[11,46,3]]}]},'/routes/0/coordinates')).toThrow();
 expect(jsonPointer({'a/b':{'~':4}},'/a~1b/~0')).toBe(4);
 });
 it('supports actual nested coordinates and distinguishes missing points',()=>{
 expect(candidatePoint({geo:{point:{lat:46,lng:11}}})).toEqual({lat:46,lng:11});
 expect(candidatePoint({point:{lat:46,lon:11}})).toEqual({lat:46,lng:11});
 expect(candidatePoint({})).toBeNull();
 });
 it('renders only permitted licensed references and deduplicates them',()=>{
 const photo={url:'/media/gyms/example.webp',kind:'photo',license:'CC-BY-4.0',reuseAllowed:true,subjectVerified:true};
 expect(candidateSourceImages({media:[photo,photo,{...photo,url:'/media/other.webp',reuseAllowed:false},{...photo,url:'javascript:alert(1)'},{...photo,url:'/media/unverified.webp',subjectVerified:false}]}).map(x=>x.url)).toEqual([photo.url]);
 });
});
