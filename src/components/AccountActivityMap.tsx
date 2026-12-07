import {AlpineAtlasMap} from './AlpineAtlasMap';
import type {AlpinePlace} from '../lib/alpinePlaces';
import type {ActivityLocation} from '../lib/accountActivityLocation';
const EMPTY:AlpinePlace[]=[];
export default function AccountActivityMap({location}:{location:ActivityLocation}){
  return <AlpineAtlasMap places={EMPTY} kind="borgo" selectedPoint={{lat:location.lat,lng:location.lng,name:location.name,icon:'map-pin'}}
    caption={location.label} height="100%" presentation="detail"/>;
}
