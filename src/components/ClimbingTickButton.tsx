import {FaIcon} from './FaIcon';
import './climbingCuratedDossier.css';

/** One clear, accessible tick control on route details and listing rows. */
export function ClimbingTickButton({routeName,done,busy,signedIn,onToggle,onSignIn}:{
  routeName:string;done:boolean;busy:boolean;signedIn:boolean;
  onToggle:()=>void;onSignIn:()=>void;
}){
  return <button type="button" className={'cb-climb-tick'+(done?' is-done':'')}
    title={!signedIn?'Accedi per registrare questa via':done?'Segna via come non completata':'Ho salito questa via'}
    aria-label={!signedIn?'Accedi per registrare '+routeName:
      done?'Rimuovi salita di '+routeName:'Segna '+routeName+' come completata'}
    aria-pressed={signedIn?done:false} aria-busy={busy}
    disabled={busy} onClick={signedIn?onToggle:onSignIn}>
    <FaIcon name="circle-check" size={17}/>
    <span>{busy?'Salvataggio…':!signedIn?'Spunta':done?'Fatta':'Fatta?'}</span>
  </button>;
}
