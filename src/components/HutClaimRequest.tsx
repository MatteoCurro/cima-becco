import {useState} from 'react';
import {useAuthUser} from '../lib/auth';
import {COMMUNITY_ACCOUNTS_READY} from '../lib/communityAccess';
import {shelterEditorialIdentity} from '../lib/shelterEditorialIdentity.mjs';
import type {AlpinePlace} from '../lib/alpinePlaces';
import {AuthModal} from './AuthModal';
import {ClaimForAccount} from './OrganizationClaimRequest';

/** A verified account may request a scoped assignment; approval remains manual. */
export function HutClaimRequest({place}:{place:AlpinePlace}) {
 const user=useAuthUser();
 const [authOpen,setAuthOpen]=useState(false);
 const identity=shelterEditorialIdentity(place);
 if(place.kind!=='rifugio'||!identity||identity.kind!=='refuge'||!COMMUNITY_ACCOUNTS_READY)return null;
 return <section className="cb-hut-claim">
  <div><small>RIFUGISTA?</small><h2>GESTISCI LA TUA SCHEDA.</h2>
   <p>Chiedi la gestione del rifugio: dopo la verifica potrai aggiornare i servizi dal tuo profilo.</p></div>
  {user?<ClaimForAccount kind="refuge" atlasId={identity.atlasId} accountId={user.id}/>
   :<button type="button" onClick={()=>setAuthOpen(true)}>ACCEDI PER RICHIEDERE LA GESTIONE</button>}
  {authOpen&&<AuthModal onClose={()=>setAuthOpen(false)}/>}
 </section>;
}
