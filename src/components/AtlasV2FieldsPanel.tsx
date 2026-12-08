import type {AtlasFieldSpec} from '../lib/atlasV2Cms';
import type {AtlasFields} from '../lib/editorialCms';
export function AtlasV2FieldsPanel({specs,fields,onChange,onSave,onDiscard,dirty,pending,richProblem,readOnly=false}:{specs:AtlasFieldSpec[];fields:AtlasFields;onChange:(key:string,value:string|number|boolean|null|undefined)=>void;onSave:()=>void;onDiscard:()=>void;dirty:boolean;pending:boolean;richProblem:string;readOnly?:boolean}){
 const sorted=[...specs].sort((a,b)=>a.position-b.position||a.label.localeCompare(b.label,'it'));
 return <section aria-label="Campi strutturati">
 <h3>Sezioni e metadati</h3><p>I valori sono precompilati dalla fonte. Le correzioni sono private e condividono la cronologia della scheda. Non modificano l'identificativo, la traccia o il sito pubblico.</p>
 {!sorted.length&&<p>Nessun campo strutturato ancora mappato per questa tipologia.</p>}
 <form className="cb-editorial-catalog__form" onSubmit={e=>{e.preventDefault();if(!readOnly&&dirty&&!pending&&!richProblem)onSave();}}>
 {sorted.map(s=>{
 const changed=Object.hasOwn(fields,s.field_key),value=changed?fields[s.field_key]:s.source_value;
 const change=(next:string|number|boolean|null)=>onChange(s.field_key,next===s.source_value?undefined:next);
 return <fieldset key={s.field_key} disabled={pending||readOnly}>
 <legend>{s.label}</legend>
 {s.value_type==='number'?<input aria-label={s.label} type="number" step={1} min={s.min_value??undefined} max={s.max_value??undefined} value={value===null?'':String(value)} onChange={e=>change(e.target.value===''?null:Number(e.target.value))}/>:
 s.value_type==='boolean'?<select aria-label={s.label} value={value===null?'':String(value)} onChange={e=>change(e.target.value===''?null:e.target.value==='true')}><option value="">Non disponibile</option><option value="true">Sì</option><option value="false">No</option></select>:
 s.field_key.startsWith('section:')?<textarea aria-label={s.label} rows={6} maxLength={s.max_length} value={value===null?'':String(value)} onChange={e=>change(e.target.value.trim()?e.target.value:null)}/>:
 <input aria-label={s.label} maxLength={s.max_length} value={value===null?'':String(value)} onChange={e=>change(e.target.value.trim()?e.target.value:null)}/>}
 <small>{changed?'Correzione editoriale':'Valore fonte'} · {s.path.join(' / ')}</small>
 {changed&&<button type="button" className="btn btn-light" onClick={()=>onChange(s.field_key,undefined)}>Ripristina valore fonte</button>}
 </fieldset>;
 })}
 <div className="cb-editorial-workspace__bar"><button className="btn btn-accent" disabled={readOnly||pending||!dirty||Boolean(richProblem)}>Salva nuova revisione</button>{dirty&&<button type="button" className="btn btn-light" disabled={pending} onClick={onDiscard}>Scarta modifiche locali</button>}</div>
 </form></section>;
}
