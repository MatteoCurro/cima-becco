import {it,expect} from 'vitest';
import {shelterEditorialIdentity,shelterEditorialRows} from './shelterEditorialIdentity.mjs';
it('preserves OSM identity of the pilot and supports CAI-only records',()=>{
 const place={kind:'rifugio',name:'Lagazuoi',slug:'osm-w-200336118',osmUrl:'https://www.openstreetmap.org/way/200336118',sourceIds:{cai:'123'}};
 expect(shelterEditorialIdentity(place).atlasId).toBe('osm:way:200336118');
 expect(shelterEditorialIdentity({kind:'bivacco',sourceIds:{cai:'123'}}).atlasId).toBe('cai:123');
 expect(shelterEditorialIdentity({...place,sourceIds:{osm:'way/42'}})).toBeNull();
 expect(shelterEditorialIdentity({kind:'borgo',sourceIds:{cai:'123'}})).toBeNull();
 expect(shelterEditorialRows([place,{...place,kind:'bivacco',slug:'osm-w-99',osmUrl:'https://www.openstreetmap.org/way/99'}]).rows).toEqual([]);
});
