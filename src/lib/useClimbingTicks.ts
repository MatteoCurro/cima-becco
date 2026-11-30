import {useCallback,useEffect,useMemo,useState} from 'react';
import {useAuthUser} from './auth';
import {COMMUNITY_ACCOUNTS_READY} from './communityAccess';
import {loadMyClimbingTicks,writeMyClimbingTick} from './climbingUserActivity';

/** Shared private tick state for one dossier. No anonymous/local-only ticks. */
export function useClimbingTicks(routeIds:readonly string[]){
  const user=useAuthUser();
  const userId=COMMUNITY_ACCOUNTS_READY?user?.id:null;
  const allowed=useMemo(()=>new Set(routeIds),[routeIds]);
  const [completed,setCompleted]=useState<Set<string>>(new Set());
  const [busy,setBusy]=useState<Set<string>>(new Set());
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    setCompleted(new Set());
    setBusy(new Set());
    setError(null);
    if(!userId)return()=>{active=false;};
    void loadMyClimbingTicks(userId).then(rows=>{if(active)setCompleted(rows);})
      .catch(()=>{if(active)setError('Le tue vie completate non sono disponibili.');});
    return()=>{active=false;};
  },[userId]);

  const toggle=useCallback(async(routeId:string)=>{
    if(!userId||!allowed.has(routeId))return;
    if(busy.has(routeId))return;
    const done=!completed.has(routeId);
    setBusy(old=>new Set(old).add(routeId));setError(null);
    try{
      await writeMyClimbingTick(userId,routeId,done);
      setCompleted(old=>{
        const copy=new Set(old);
        if(done)copy.add(routeId);else copy.delete(routeId);
        return copy;
      });
    }catch{
      setError('La spunta non è stata salvata. Riprova.');
    }finally{
      setBusy(old=>{const copy=new Set(old);copy.delete(routeId);return copy;});
    }
  },[userId,allowed,busy,completed]);
  return {isSignedIn:Boolean(userId),userId,completed,busy,error,toggle};
}
