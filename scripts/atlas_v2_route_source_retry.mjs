/** Bounded retry only for the existing authorized, read-only route-source fetch.
 * Do not change source authorization, request identity or any byte/projection checks.
 */
const transient=new Set([429,502,503,504,546]);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function fetchApprovedRouteSource(fetchResponse,refreshAuthorization,{sleep=pause,random=Math.random}={}){
 for(let attempt=0;attempt<5;attempt++){
  const response=await fetchResponse();
  if(response.ok)return response;
  // Preserve the existing OIDC refresh behavior, within the same five-attempt ceiling.
  if(response.status===401){refreshAuthorization();if(attempt<4)continue;}
  else if(transient.has(response.status)&&attempt<4){
   // 546 may terminate several requests in the same Edge worker at once.
   // Retry only this read-only action, with a fresh OIDC token when needed.
   // Keep the existing five-attempt ceiling and jitter; 401 triggers refresh.
   // 2, 4, 8, 8 seconds, plus bounded jitter to avoid synchronized retries.
   await sleep(Math.min(8000,2000*2**attempt)+Math.floor(random()*500));
   continue;
  }
  throw Error('Approved route source unavailable: '+response.status);
 }
 throw Error('Approved route source unavailable');
}
