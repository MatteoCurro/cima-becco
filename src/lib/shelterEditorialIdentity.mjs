import {canonicalAtlasSlug} from './placePermalinks.js';

// Prefer the pre-existing OSM identity; CAI-only structures have their own
// namespaced ID. Do not derive identity from names, coordinates or permalinks.
export function shelterEditorialIdentity(place){
  const kind=place.kind==='rifugio'?'refuge':place.kind==='bivacco'?'bivouac':null;
  if(!kind)return null;
  const direct=String(place.osmUrl??'').match(/^https:\/\/www\.openstreetmap\.org\/((?:node|way|relation)\/[1-9]\d*)$/)?.[1];
  const osm=typeof place.sourceIds?.osm==='string'&&/^(node|way|relation)\/[1-9]\d*$/.test(place.sourceIds.osm)?place.sourceIds.osm:undefined;
  if(direct&&osm&&direct!==osm)return null;
  const cai=String(place.sourceIds?.cai??'').match(/^[1-9]\d*$/)?.[0];
  const source=direct??osm;
  const atlasId=source?'osm:'+source.replace('/',':'):cai?'cai:'+cai:null;
  if(!atlasId)return null;
  return {kind,atlasId,osm:source??null,cai:cai??null};
}
export function shelterEditorialRows(places){
  const candidates=[],excluded=[];
  for(const place of places){
    if(place.kind!=='rifugio'&&place.kind!=='bivacco')continue;
    const id=shelterEditorialIdentity(place),slug=canonicalAtlasSlug(place);
    if(!id||typeof place.name!=='string'||!place.name.trim()||place.name.length>280||
        typeof slug!=='string'||slug.length>160||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)){
      excluded.push({slug:place.slug,reason:'identity'});continue;
    }
    candidates.push({kind:id.kind,atlas_id:id.atlasId,slug,display_name:place.name,osm:id.osm,cai:id.cai});
  }
  const occurrences=new Map();
  const keys=row=>[row.atlas_id,row.kind+':slug:'+row.slug,...(row.osm?['osm:'+row.osm]:[]),...(row.cai?['cai-source:'+row.cai]:[])];
  for(const row of candidates)for(const key of keys(row))occurrences.set(key,(occurrences.get(key)??0)+1);
  const rows=candidates.filter(row=>{
    if(keys(row).some(key=>occurrences.get(key)>1)){excluded.push({slug:row.slug,reason:'collision'});return false;}
    return true;
  });
  return {rows:rows.sort((a,b)=>a.kind.localeCompare(b.kind)||a.atlas_id.localeCompare(b.atlas_id)),excluded};
}
