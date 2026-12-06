import {romeDay} from './homeEditorial';
import {loadRouteBySlug} from './routeTiles';
import {resolveFocusPilotAtlasScene,type FocusPilotAtlasScene} from '../map/focusPilotAtlasScene';

const DAYS=9;
function civilOrdinal(value:unknown){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const stamp=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value?stamp/86400000:null;
}
export function validFocusPilotStart(start:unknown){return civilOrdinal(start)!==null;}

/** Select one civil day in Rome. No rotation or default date. */
export function focusPilotSlot(start:unknown,now:Date):number|null{
  const begins=civilOrdinal(start);
  if(begins===null||!Number.isFinite(now.getTime()))return null;
  const index=romeDay(now).ordinal-begins;
  return index>=0&&index<DAYS?index:null;
}

export async function loadFocusPilotSlot(
  index:number|null,base:string,signal:AbortSignal,
):Promise<FocusPilotAtlasScene|null>{
  if(index===null||!Number.isInteger(index)||index<0||index>=DAYS||signal.aborted)return null;
  try{
    const response=await fetch(base+'/home-focus-pilot-v2.json',{signal});
    if(!response.ok)return null;
    const raw=await response.json();
    if(raw?.schemaVersion!=='home-focus-pilot-map-v2'||raw?.timezone!=='Europe/Rome'||
      !Array.isArray(raw?.scenes)||raw.scenes.length!==DAYS)return null;
    const result=await resolveFocusPilotAtlasScene(raw.scenes[index],loadRouteBySlug);
    return signal.aborted?null:result;
  }catch{return null;}
}

