import {expect,it} from 'vitest';
import {mergeRefugesForSeo} from '../../scripts/merge_refuges_for_seo.mjs';
import {shelterEditorialRows} from './shelterEditorialIdentity.mjs';
it('preserves the original bivouac category in the static build and marks former refuge URLs for redirects',()=>{
 const source={kind:'bivacco',slug:'osm-w-199054410',name:'Margherita Bedin',osmUrl:'https://www.openstreetmap.org/way/199054410',lat:46,lng:11};
 const enriched=mergeRefugesForSeo([source],{schemaVersion:'1.1',releaseChannel:'OSM_CAI_REFUGES',entities:[{
  kind:'refuge',id:'fixture',name:source.name,slug:'margherita-bedin',sourceIds:{osm:'way/199054410'},geo:{point:{lat:46,lng:11}}
 }]});
 expect(enriched).toHaveLength(1);
 expect(enriched[0]).toMatchObject({kind:'bivacco',seoLegacyRefugeAlias:true,slug:source.slug});
 expect(shelterEditorialRows(enriched).rows).toMatchObject([{kind:'bivouac',atlas_id:'osm:way:199054410'}]);
});
