import {diffClimbingProposal,diffClimbingVersions,type ClimbingDiffRow} from '../lib/climbingRevisionDiff';
import type {ClimbingPatch} from '../lib/climbingContributions';
const fieldLabels:Record<string,string>={
 name:'Nome',parentId:'Settore / padre',gradeReported:'Grado',gradeSystemReported:'Scala',
 lengthReportedM:'Lunghezza (m)',boltsCountReported:'Spit / rinvii',
 pitchesReported:'Tiri',rockTypeReported:'Roccia',boltingTypeReported:'Chiodatura',
 routeHeightM:'Altezza (m)',latitude:'Latitudine',longitude:'Longitudine',
 coordinateRole:'Tipo di posizione',orientation:'Esposizione',
 exposure:'Sole / ombra',routeType:'Tipo di via',routeDescription:'Descrizione',
 topoNotes:'Relazione topo',approachNotes:'Avvicinamento',parkingNotes:'Parcheggio',
 accessNotes:'Accesso',claimRole:'Ruolo richiesto',
};
function ChangeRows({rows}:{rows:ClimbingDiffRow[]}){
 if(!rows.length)return <p>Nessun valore differente.</p>;
 return <div className="cb-wiki-diff" role="table" aria-label="Confronto tra revisioni">
  <div className="cb-wiki-diff-header" role="row">
   <strong role="columnheader">Campo</strong><strong role="columnheader">Prima</strong>
   <strong role="columnheader">Dopo</strong>
  </div>
  {rows.map(row=><div key={row.key} className={'cb-wiki-diff-row is-'+row.change} role="row">
   <strong role="cell">{fieldLabels[row.key]??row.key}</strong>
   <del role="cell">{row.before??'—'}</del>
   <ins role="cell">{row.after??'—'}</ins>
  </div>)}
 </div>;
}
export function ClimbingProposalDiff({current,patch}:{current:Record<string,unknown>;patch:ClimbingPatch}){
 return <ChangeRows rows={diffClimbingProposal(current,patch)}/>;
}
export function ClimbingVersionDiff({before,after}:{before:Record<string,unknown>;after:Record<string,unknown>}){
 return <ChangeRows rows={diffClimbingVersions(before,after)}/>;
}
