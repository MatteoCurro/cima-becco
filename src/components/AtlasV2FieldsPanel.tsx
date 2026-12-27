import {useState} from 'react';
import {AtlasIcon,type AtlasIconName} from './AtlasIcon';
const groupIcons:Record<string,AtlasIconName>={'Anagrafica':'info','Geografia':'map-pin','Gestione e contatti':'target','Ricettività':'hut','Servizi e accessibilità':'info','Accesso e itinerario':'route','Dati tecnici':'ruler','Caratteristiche':'mountain','Edificio e ambiente':'shelter','Amministrazione locale':'target','Sezioni testuali':'info','Provenienza e dati legacy':'info'};
import type {AtlasFieldSpec,AtlasObservedField} from '../lib/atlasV2Cms';
import type {AtlasFields} from '../lib/editorialCms';
const groupOrder=['Anagrafica','Geografia','Gestione e contatti','Ricettività','Servizi e accessibilità','Accesso e itinerario','Dati tecnici','Caratteristiche','Edificio e ambiente','Amministrazione locale','Sezioni testuali','Provenienza e dati legacy'];
const valueAt=(o:unknown,path:string[]):unknown=>path.reduce<unknown>((x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.hasOwn(x,k)?(x as Record<string,unknown>)[k]:undefined,o);
const isPresent=(v:unknown)=>v!==null&&v!==undefined&&v!=='';
const formatValue=(v:unknown)=>typeof v==='boolean'?(v?'Sì':'No'):v===null?'Non disponibile':typeof v==='object'?Array.isArray(v)?v.length+' elementi':'Oggetto strutturato':String(v??'Non disponibile');
const normalized=(s:string)=>s.toLocaleLowerCase('it-IT').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function AtlasV2FieldsPanel({specs,inventory=[],payload={},fields,onChange,onSave,onDiscard,dirty,pending,richProblem,readOnly=false}:{specs:AtlasFieldSpec[];inventory?:AtlasObservedField[];payload?:Record<string,unknown>;fields:AtlasFields;onChange:(key:string,value:string|number|boolean|null|undefined)=>void;onSave:()=>void;onDiscard:()=>void;dirty:boolean;pending:boolean;richProblem:string;readOnly?:boolean}){
 const [search,setSearch]=useState(''),[onlyFilled,setOnlyFilled]=useState(false),[rawPage,setRawPage]=useState(0);
 const value=(s:AtlasFieldSpec)=>Object.hasOwn(fields,s.field_key)?fields[s.field_key]:s.source_value;
 const matches=(s:AtlasFieldSpec)=>normalized(s.label+' '+s.field_key+' '+(s.group??'')+' '+s.path.join(' ')).includes(normalized(search.trim()))&&(!onlyFilled||isPresent(value(s)));
 const grouped=new Map<string,AtlasFieldSpec[]>();
 for(const s of specs.filter(matches).sort((a,b)=>a.position-b.position||a.label.localeCompare(b.label,'it'))){const g=s.group??(s.field_key.startsWith('section:')?'Sezioni testuali':'Dati tecnici');grouped.set(g,[...(grouped.get(g)??[]),s]);}
 const groups=[...grouped].sort(([a],[b])=>(groupOrder.indexOf(a)<0?999:groupOrder.indexOf(a))-(groupOrder.indexOf(b)<0?999:groupOrder.indexOf(b))||a.localeCompare(b,'it'));
 const populated=specs.filter(s=>isPresent(value(s))).length;
 const knownPaths=new Set(specs.map(s=>s.path.join('.')));
 const unmapped=inventory.filter(x=>!x.mapped&&!knownPaths.has(x.path.join('.'))&&valueAt(payload,x.path)!==undefined&&normalized(x.path.join(' ')).includes(normalized(search.trim())));
 const rawPaths=[...new Map(unmapped.map(x=>[x.path.join('.'),x])).values()].sort((a,b)=>a.path.join('.').localeCompare(b.path.join('.')));
 const sourceLink=(s:AtlasFieldSpec)=>s.source_url&&/^https:\/\/[^\s]+$/.test(s.source_url)?<a href={s.source_url} target="_blank" rel="noopener noreferrer">Fonte</a>:null;
 return <section aria-label="Campi strutturati">
 <h3>Sezioni e metadati</h3>
 <div className="cb-editorial-catalog__metrics"><div><small>Campi disponibili</small><strong>{specs.length}</strong></div><div><small>Valorizzati</small><strong>{populated}</strong></div><div><small>Da completare</small><strong>{specs.length-populated}</strong></div></div>
 <p>{readOnly?'Anteprima di consultazione. ':'Le correzioni sono private e condividono la cronologia della scheda. '}Le sezioni derivano dal registro dati; puoi trovare anche campi non ancora valorizzati.</p>
 <div className="cb-editorial-catalog__filters"><label>Cerca campo<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setRawPage(0);}} placeholder="Es. gestore, quota, Wi-Fi"/></label><label><input type="checkbox" checked={onlyFilled} onChange={e=>setOnlyFilled(e.target.checked)}/> Solo valorizzati</label></div>
 {!groups.length&&<p>Nessun campo corrispondente.</p>}
 <form className="cb-editorial-catalog__form" onSubmit={e=>{e.preventDefault();if(!readOnly&&dirty&&!pending&&!richProblem)onSave();}}>
 {groups.map(([group,items],i)=><details key={group+(search?'search':'all')} open={i===0||Boolean(search.trim())||undefined}><summary><AtlasIcon name={groupIcons[group]??'info'} size={17}/> <strong>{group}</strong> · {items.filter(s=>isPresent(value(s))).length}/{items.length}</summary>
 <div className="cb-org-admin__cols">{items.map(s=>{
 const changed=Object.hasOwn(fields,s.field_key),v=value(s),label=s.label+(s.unit?' ('+s.unit+')':'');
 const change=(next:string|number|boolean|null)=>onChange(s.field_key,next===s.source_value?undefined:next);
 const long=s.field_key.startsWith('section:')||s.max_length>1000;
 return <fieldset key={s.field_key} disabled={pending||readOnly}>
 <legend>{label}</legend>
 {s.value_type==='number'?<input aria-label={label} type="number" step={s.step??1} min={s.min_value??undefined} max={s.max_value??undefined} value={v==null?'':String(v)} placeholder="Non disponibile" onChange={e=>change(e.target.value===''?null:Number(e.target.value))}/>:
 s.value_type==='boolean'?<div className="cb-service-choice"><label className="cb-service-switch"><input aria-label={label} type="checkbox" role="switch" checked={v===true} onChange={e=>change(e.target.checked)}/><span className="cb-service-switch__track" aria-hidden="true"/><span>{v==null?'Non indicato':v?'Disponibile':'Non disponibile'}</span></label>{v!=null&&<button type="button" className="btn btn-light" onClick={()=>change(null)}>Non indicato</button>}</div>:
 long?<textarea aria-label={label} rows={6} maxLength={s.max_length} value={v==null?'':String(v)} placeholder="Non disponibile" onChange={e=>change(e.target.value.trim()?e.target.value:null)}/>:
 <input aria-label={label} maxLength={s.max_length} value={v==null?'':String(v)} placeholder="Non disponibile" onChange={e=>change(e.target.value.trim()?e.target.value:null)}/>}
 <small>{changed?'Correzione editoriale':isPresent(v)?'Valore fonte':'Da completare'}{sourceLink(s)&&<> · {sourceLink(s)}</>} · <code>{s.path.join('.')}</code></small>
 {changed&&<button type="button" className="btn btn-light" onClick={()=>onChange(s.field_key,undefined)}>Ripristina valore fonte</button>}
 </fieldset>;
 })}</div></details>)}
 <div className="cb-editorial-workspace__bar"><button className="btn btn-accent" disabled={readOnly||pending||!dirty||Boolean(richProblem)}>Salva nuova revisione</button>{dirty&&<button type="button" className="btn btn-light" disabled={pending} onClick={onDiscard}>Scarta modifiche locali</button>}</div>
 </form>
 <details><summary><strong>Inventario dati sorgente</strong> · {rawPaths.length} percorsi non mappati nella scheda</summary><p>Identificativi, provenienza, strutture complesse e campi da classificare restano consultabili. Non sono resi modificabili automaticamente.</p>
 <dl>{rawPaths.slice(rawPage*25,rawPage*25+25).map(x=><div key={x.path.join('.')}><dt>{x.path.join(' / ')}</dt><dd>{formatValue(valueAt(payload,x.path))}</dd></div>)}</dl>
 {rawPaths.length>25&&<nav className="cb-editorial-workspace__bar" aria-label="Pagine inventario"><button className="btn btn-light" disabled={rawPage===0} onClick={()=>setRawPage(n=>n-1)}>Precedente</button><span>{rawPage+1}/{Math.ceil(rawPaths.length/25)}</span><button className="btn btn-light" disabled={(rawPage+1)*25>=rawPaths.length} onClick={()=>setRawPage(n=>n+1)}>Successiva</button></nav>}</details>
 </section>;
}
