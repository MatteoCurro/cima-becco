import type { ChangeEvent, FormEvent } from 'react';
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

export function EditorialRevisionForm({ fields, draft, onChange, onSave, onDiscard, dirty, pending, saveLabel = 'Salva bozza' }: {
  fields: readonly FieldKey[]; draft: EditorialContent;
  onChange: (field: FieldKey, value: string) => void;
  onSave: () => void; onDiscard: () => void; dirty: boolean; pending: boolean; saveLabel?: string;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    if (dirty && !pending) onSave();
  }
  return <form className="cb-editorial-catalog__form" onSubmit={submit} aria-busy={pending}>
    {fields.map(field => <EditorialField key={field} field={field} value={draft[field] ?? ''}
      onChange={value => onChange(field, value)} disabled={pending} />)}
    <div className="cb-editorial-workspace__bar">
      <button className="btn btn-accent" type="submit" disabled={pending || !dirty}>{saveLabel}</button>
      {dirty && <button className="btn btn-light" type="button" disabled={pending} onClick={onDiscard}>Scarta modifiche locali</button>}
      <span>{pending ? 'Operazione in corso…' : dirty ? 'Modifiche non salvate' : 'Nessuna modifica locale'}</span>
    </div>
  </form>;
}
