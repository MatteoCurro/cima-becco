import {lazy,Suspense,useState,type ChangeEvent,type FormEvent} from 'react';
import {descriptionEditorBody,richDescriptionEnabled} from '../lib/cmsRichDescription';
const RichEditor=lazy(()=>import('./OrganizationNewsBodyEditor').then(module=>({default:module.RichTextEditor})));
import { fieldDefinitions, type EditorialContent, type FieldKey } from '../lib/editorialCms';

/** Render only fields explicitly supplied by a supported editorial adapter.
 * This is presentation, not an authorization or publication policy. */
export function EditorialField({ field, value, onChange, disabled = false, required = false,
  label, rows = 6 }: {
  field: FieldKey; value: string; onChange: (value: string) => void;
  disabled?: boolean; required?: boolean; label?: string; rows?: number;
}) {
  const definition = fieldDefinitions[field];
  const props = { value, maxLength: definition.max, disabled, required,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value) };
  return <label>{label ?? definition.label}
    {definition.control === 'textarea'
      ? <textarea {...props} rows={rows} />
      : <input {...props} type={definition.control} />}
  </label>;
}

function RichDescriptionField({draft,onChange,disabled,problem,onPlainChange}:{draft:EditorialContent;onChange:(body:unknown)=>void;disabled:boolean;problem:string;onPlainChange:(text:string)=>void}){
  // Remount only on explicit discard/save/restore/adoption, not on keystrokes.
  const [initial]=useState(()=>{try{return {body:descriptionEditorBody(draft.description??'',draft.description_v1),error:''}}catch(error){return {body:null,error:error instanceof Error?error.message:'Testo non valido.'}}});
  if(!initial.body)return <div className="cb-editorial-description">
    <p role="status">{initial.error} Il testo originale resta intatto.</p>
    <EditorialField field="description" value={draft.description??''} onChange={onPlainChange} disabled={disabled||Boolean(draft.description_v1)}/>
  </div>;
  return <div className="cb-editorial-description">
    <strong>Descrizione</strong>
    <Suspense fallback={<p role="status">Apertura editor…</p>}>
      <RichEditor body={initial.body} label="Descrizione" onChange={onChange} disabled={disabled}/>
    </Suspense>
    <small>{(draft.description??'').length}/2000 caratteri</small>
    {problem&&<p role="alert">{problem}</p>}
  </div>;
}

export function EditorialRevisionForm({ fields, draft, onChange, onSave, onDiscard, dirty, pending, saveLabel = 'Salva bozza', onRichChange, richProblem='', editorEpoch=0, readOnly=false }: {
  fields: readonly FieldKey[]; draft: EditorialContent;
  onChange: (field: FieldKey, value: string) => void;
  onSave: () => void; onDiscard: () => void; dirty: boolean; pending: boolean; saveLabel?: string;
  onRichChange?:(body:unknown)=>void;richProblem?:string;editorEpoch?:number;readOnly?:boolean;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!readOnly && dirty && !pending && !richProblem) onSave();
  }
  return <form className="cb-editorial-catalog__form" onSubmit={submit} aria-busy={pending}>
    {fields.map(field => field==='description'&&onRichChange&&richDescriptionEnabled()?
      <RichDescriptionField key={'rich-'+editorEpoch} draft={draft} onChange={onRichChange} disabled={pending||readOnly} problem={richProblem} onPlainChange={value=>onChange(field,value)}/>:
      <EditorialField key={field} field={field} value={draft[field] ?? ''}
      onChange={value => onChange(field, value)} disabled={readOnly||pending||(field==='description'&&Boolean(draft.description_v1))} />)}
    {draft.description_v1&&!richDescriptionEnabled()&&<p role="status">La descrizione formattata è conservata. Attendi l’abilitazione dell’editor per modificarla.</p>}
    <div className="cb-editorial-workspace__bar">
      <button className="btn btn-accent" type="submit" disabled={readOnly || pending || !dirty || Boolean(richProblem)}>{saveLabel}</button>
      {dirty && <button className="btn btn-light" type="button" disabled={pending} onClick={onDiscard}>Scarta modifiche locali</button>}
      <span>{readOnly?'Sola consultazione':pending ? 'Operazione in corso…' : dirty ? 'Modifiche non salvate' : 'Nessuna modifica locale'}</span>
    </div>
  </form>;
}
