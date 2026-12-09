import {useEffect,useState} from 'react';
import {AtlasV2MapPreview} from './AtlasV2MapPreview';
import {AtlasV2SourceMedia} from './AtlasV2SourceMedia';
import {readAtlasV2Summary,type Candidate,type CandidateSummary} from '../lib/atlasV2Cms';
const number=new Intl.NumberFormat('it-IT');
function Data({value}:{value:unknown}){return <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(value,null,2)??'Non disponibile'}</pre>}
export function AtlasV2SourcePanels({candidate,mode}:{candidate:Candidate;mode:'data'|'media'|'map'|'relations'}){
  const p=candidate.payload;
  return <section><p>Fonte candidata, sola lettura. Non sostituisce la versione pubblicata.</p>
    {mode==='data'&&<><h3>{candidate.display_name}</h3>{candidate.sections.map((s,i)=><section key={s.key+':'+i}><h4>{s.label}</h4>{typeof s.value==='string'?<p style={{whiteSpace:'pre-wrap'}}>{s.value}</p>:<Data value={s.value}/>}</section>)}<details><summary>Metadati e provenienza</summary><Data value={p}/><Data value={candidate.source}/></details></>}
    {mode==='media'&&<AtlasV2SourceMedia payload={p}/>}
    {mode==='map'&&<><AtlasV2MapPreview candidate={candidate}/><details><summary>Dati tecnici archivio</summary><Data value={candidate.external_fields}/><Data value={candidate.assets}/></details></>}
    {mode==='relations'&&<><h3>{number.format(candidate.relation_count)} relazioni normalizzate</h3><ul>{candidate.relations.map((r,i)=><li key={r.entity_id+':'+i}>{r.display_name} — {r.relation_type} ({r.direction})</li>)}</ul>{candidate.relation_count>candidate.relations.length&&<p>Prime {candidate.relations.length} relazioni.</p>}<details><summary>Relazioni nella fonte</summary><Data value={p.relations??p.parentId}/></details></>}
  </section>;
}
export function AtlasV2SummaryPanel(){
  const [summary,setSummary]=useState<CandidateSummary|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{let active=true;void readAtlasV2Summary().then(s=>{if(active)setSummary(s)}).catch(()=>{if(active)setError(true)});return()=>{active=false}},[]);
  return <section className="cb-admin-dashboard__coverage"><h2>Atlante — database candidato</h2>
    {error?<p role="alert">Database candidato non disponibile.</p>:!summary?<p role="status">Caricamento…</p>:<>
      <p>{number.format(summary.categories.reduce((n,c)=>n+c.seeded,0))} schede riconciliate · {number.format(summary.relations)} relazioni · {number.format(summary.assets)} file archiviati</p>
      <p>Database: {(summary.database_bytes/1048576).toFixed(1)} MiB · Storage: {(summary.archive_bytes/1048576).toFixed(1)} MiB</p>
      <table><thead><tr><th>Tipo</th><th>Importate / registro</th><th>Con descrizione</th><th>Con asset</th></tr></thead><tbody>{summary.categories.map(c=><tr key={c.kind}><th scope="row">{c.kind}</th><td>{number.format(c.seeded)} / {number.format(c.registered)}</td><td>{number.format(c.with_description)}</td><td>{number.format(c.with_assets)}</td></tr>)}</tbody></table>
    </>}
  </section>;
}
