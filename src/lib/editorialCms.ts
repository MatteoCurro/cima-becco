import { supabase } from './api';
import type { OrganizationKind, Target } from './organizationClaims';

export type FieldKey = 'description' | 'website_url' | 'contact_email' | 'contact_phone' | 'opening_hours_note';
export type EditorialContent = Partial<Record<FieldKey, string | null>>;
export type Field = { key: FieldKey; label: string; control: 'textarea'|'url'|'email'|'tel'; max: number };
export type Entry = {kind: OrganizationKind; atlas_id: string; revision_id: string; revision_no: number; content: EditorialContent; updated_at: string };
export type Revision = {id:string; revision_no:number; parent_revision_id:string|null; restored_from_id:string|null; content:EditorialContent; created_at:string };
export const fieldDefinitions: Record<FieldKey, Field> = {
  description:{key:'description',label:'Descrizione',control:'textarea',max:2000},
  website_url:{key:'website_url',label:'Sito ufficiale',control:'url',max:1000},
  contact_email:{key:'contact_email',label:'Email pubblica',control:'email',max:254},
  contact_phone:{key:'contact_phone',label:'Telefono pubblico',control:'tel',max:40},
  opening_hours_note:{key:'opening_hours_note',label:'Nota sugli orari',control:'textarea',max:1500},
};
const common: FieldKey[] = ['description','website_url','contact_email','contact_phone'];
export const adapters: Record<OrganizationKind, { label:string; fields: FieldKey[] }> = {
  cai:{label:'Sezioni e sottosezioni CAI',fields:common},
  gym:{label:'Palestre',fields:[...common,'opening_hours_note']},
};
export function differences(kind:OrganizationKind, current:EditorialContent, past:EditorialContent) {
  return adapters[kind].fields.flatMap(key=>{
    const before=current[key]??'', after=past[key]??'';
    return before===after ? [] : [{key,label:fieldDefinitions[key].label,before,after}];
  });
}
export function normalizeContent(kind:OrganizationKind, draft:EditorialContent):EditorialContent {
  const clean:EditorialContent={};
  for (const key of adapters[kind].fields) {
    const value=(draft[key]??'').trim();
    const field=fieldDefinitions[key];
    if(value.length>field.max)throw new Error(field.label+': supera la lunghezza massima.');
    if(value&&field.control==='url') {
      let url:URL;
      try{url=new URL(value);}catch{throw new Error('Inserisci l’indirizzo HTTPS completo del sito.');}
      if(url.protocol!=='https:'||!url.hostname||url.username||url.password)throw new Error('Inserisci un indirizzo HTTPS senza credenziali.');
    }
    if(value&&field.control==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw new Error('Inserisci un indirizzo email valido.');
    clean[key]=value||null;
  }
  return clean;
}
function take<T>(result:{data:unknown;error:{code?:string}|null}):T {
  if(result.error?.code==='40001')throw new Error('La scheda è stata aggiornata da un’altra sessione. Riaprila prima di riprovare.');
  if(result.error)throw new Error('Operazione non disponibile. Verifica accesso e configurazione del CMS.');
  return result.data as T;
}
export async function pageTargets(kind:OrganizationKind, term:string, page:number) {
  let query=supabase.from('cima_org_targets').select('kind,atlas_id,display_name,slug,active').eq('kind',kind).eq('active',true);
  if(term.trim())query=query.ilike('display_name','%'+term.trim().replace(/[\\%_]/g,'\\$&')+'%');
  return take<Target[]>(await query.order('display_name').order('atlas_id').range(page*30,page*30+29));
}
export async function getEntry(target:Target) {
  return take<Entry[]>(await supabase.rpc('cima_cms_get_entry',{p_kind:target.kind,p_atlas_id:target.atlas_id}))[0]??null;
}
export async function listRevisions(target:Target) {
  return take<Revision[]>(await supabase.rpc('cima_cms_list_revisions',{p_kind:target.kind,p_atlas_id:target.atlas_id}));
}
export async function saveRevision(target:Target, expected:string|null, draft:EditorialContent) {
  const result=take<Entry[]>(await supabase.rpc('cima_cms_save_revision',{p_kind:target.kind,p_atlas_id:target.atlas_id,p_expected_revision_id:expected,p_content:normalizeContent(target.kind,draft)}));
  if(!result[0])throw new Error('Il server non ha confermato il salvataggio.');
  return result[0];
}
export async function restoreRevision(target:Target, expected:string, desired:string) {
  const result=take<Entry[]>(await supabase.rpc('cima_cms_restore_revision',{p_kind:target.kind,p_atlas_id:target.atlas_id,p_expected_revision_id:expected,p_revision_id:desired}));
  if(!result[0])throw new Error('Il server non ha confermato il ripristino.');
  return result[0];
}
