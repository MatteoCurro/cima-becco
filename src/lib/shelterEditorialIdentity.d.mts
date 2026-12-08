export type ShelterIdentity={kind:'refuge'|'bivouac';atlasId:string;osm:string|null;cai:string|null};
export type ShelterSource={kind:string;osmUrl?:string;sourceIds?:Record<string,string>;slug?:string;name?:string};
export type ShelterRow={kind:'refuge'|'bivouac';atlas_id:string;slug:string;display_name:string;osm:string|null;cai:string|null};
export function shelterEditorialIdentity(place:ShelterSource):ShelterIdentity|null;
export function shelterEditorialRows(places:readonly ShelterSource[]):{rows:ShelterRow[];excluded:{slug?:string;reason:string}[]};
