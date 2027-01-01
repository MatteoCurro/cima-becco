import { supabase } from './api';
import type {EditorContentV1} from './editorContent';
import {normalizeDescriptionDocument} from './cmsRichDescription';
import {isShelterEditorialKind,listShelterEditorialTargets,safeShelterWebsite,type ShelterEditorialKind} from './shelterEditorial';
export type OrganizationKind = 'gym' | 'cai';
export type EditorialKind=OrganizationKind|ShelterEditorialKind;
export interface Target { kind: EditorialKind; atlas_id: string; display_name: string; slug: string; active: boolean }
export type GenericEditorialKind='trail'|'summit'|'ferrata'|'settlement'|'municipality'|'climbing_crag'|'climbing_sector'|'climbing_route'|'lake'|'pass'|'trekking'|'ski_tour'|'alpine_route'|'person';
export type RevisionKind=EditorialKind|GenericEditorialKind|'person'|'first_ascent'|'itinerary';
export type RevisionTarget=Omit<Target,'kind'>&{kind:RevisionKind;path?:string;publication_state?:'draft'|'published'};
export const targetKey = (kind: EditorialKind, id: string) => kind + ':' + id;

export type FieldKey = 'description' | 'website_url' | 'contact_email' | 'contact_phone' | 'opening_hours_note';
export type AtlasFields=Record<string,string|number|boolean|null>;
export type EditorialContent = Partial<Record<FieldKey, string | null>> & {description_v1?:EditorContentV1;atlas_fields?:AtlasFields};
export type Field = { key: FieldKey; label: string; control: 'textarea'|'url'|'email'|'tel'; max: number };
export type Entry = {kind: RevisionKind; atlas_id: string; revision_id: string; revision_no: number; content: EditorialContent; updated_at: string };
export type Revision = {id:string; revision_no:number; parent_revision_id:string|null; restored_from_id:string|null; content:EditorialContent; created_at:string };
export const fieldDefinitions: Record<FieldKey, Field> = {
  description:{key:'description',label:'Descrizione',control:'textarea',max:2000},
  website_url:{key:'website_url',label:'Sito ufficiale',control:'url',max:1000},
  contact_email:{key:'contact_email',label:'Email pubblica',control:'email',max:254},
  contact_phone:{key:'contact_phone',label:'Telefono pubblico',control:'tel',max:40},
  opening_hours_note:{key:'opening_hours_note',label:'Nota sugli orari',control:'textarea',max:1500},
};
const common: FieldKey[] = ['description'];
const revisionFields: FieldKey[] = ['description','website_url','contact_email','contact_phone'];
export type EditorialPanelId = 'scheda' | 'cronologia' | 'proposte' | 'foto' | 'incarichi';
export type EditorialPanel = { id: EditorialPanelId; label: string };
type EditorialAdapter = { label: string; fields: FieldKey[]; panels: readonly EditorialPanel[] };
const descriptionPanel: EditorialPanel = { id: 'scheda', label: 'Descrizione' };
const contentPanel: EditorialPanel = { id: 'scheda', label: 'Contenuto' };
const historyPanel: EditorialPanel = { id: 'cronologia', label: 'Cronologia' };
const proposalPanel: EditorialPanel = { id: 'proposte', label: 'Proposte' };
const photoPanel: EditorialPanel = { id: 'foto', label: 'Foto' };
const claimPanel: EditorialPanel = { id: 'incarichi', label: 'Riscatti e incarichi' };
const shelterPanels = [contentPanel, historyPanel] as const;

/** This registry describes supported editor presentation, not server permissions.
 * A new entity kind must first have an authorized and tested persistence adapter. */
export const adapters: Record<EditorialKind, EditorialAdapter> = {
  cai:{label:'Sezioni e sottosezioni CAI',fields:common,panels:[descriptionPanel,historyPanel,proposalPanel,claimPanel]},
  gym:{label:'Palestre',fields:common,panels:[descriptionPanel,historyPanel,proposalPanel,photoPanel,claimPanel]},
  refuge:{label:'Rifugi',fields:['description','website_url'],panels:shelterPanels},
  bivouac:{label:'Bivacchi',fields:['description','website_url'],panels:shelterPanels},
};
export function differences(kind:RevisionKind, current:EditorialContent, past:EditorialContent) {
  const textDiff = (kind === 'gym' ? [...revisionFields, 'opening_hours_note' as const] : revisionFields).flatMap(key=>{
    const before=current[key]??'', after=past[key]??'';
    return before===after ? [] : [{key,label:fieldDefinitions[key].label,before,after}];
  });
  const before=JSON.stringify(current.description_v1??null),after=JSON.stringify(past.description_v1??null);
  const structured=Array.from(new Set([...Object.keys(current.atlas_fields??{}),...Object.keys(past.atlas_fields??{})])).sort().flatMap(key=>{
    const a=JSON.stringify(current.atlas_fields?.[key])??'Fonte originale',b=JSON.stringify(past.atlas_fields?.[key])??'Fonte originale';
    return a===b?[]:[{key:'atlas:'+key,label:'Campo atlante · '+key.replace(/^(section|fact):/,''),before:a,after:b}];
  });
  return [...textDiff,...(before===after?[]:[{key:'description_v1' as const,label:'Formattazione',before,after}]),...structured];
}
export function normalizeContent(kind:RevisionKind, draft:EditorialContent):EditorialContent {
  const description = (draft.description ?? '').trim();
  if (description.length > fieldDefinitions.description.max) throw new Error('Descrizione: supera la lunghezza massima.');
  const rich=draft.description_v1===undefined?undefined:normalizeDescriptionDocument(draft.description_v1);
  if(rich&&rich.description!==description)throw Error('Descrizione e formattazione non coincidono.');
  const document=rich?.document?{description_v1:rich.document}:{};
  const plain={...draft};delete plain.description_v1;delete plain.atlas_fields;
  if(isShelterEditorialKind(kind)){
    const website=(draft.website_url??'').trim();
    const url=safeShelterWebsite(website);
    if(website&&!url)throw new Error('Sito ufficiale: inserisci un collegamento HTTPS valido.');
    return {description:description||null,website_url:url,...document};
  }
  if(kind!=='gym'&&kind!=='cai')return {description:description||null,...document};
  return { ...plain, description: description || null, ...document };
}
function take<T>(result:{data:unknown;error:{code?:string}|null}):T {
  if(result.error?.code==='PT409')throw new Error('La scheda è stata aggiornata da un’altra sessione. Riaprila prima di riprovare.');
  if(result.error)throw new Error('Operazione non disponibile. Verifica accesso e configurazione del CMS.');
  return result.data as T;
}
export async function isEditorialAdmin() {
  return take<boolean>(await supabase.rpc('cima_org_is_admin')) === true;
}
export async function pageTargets(kind:EditorialKind, term:string, page:number) {
  if(isShelterEditorialKind(kind))return (await listShelterEditorialTargets(kind)).filter(row=>row.display_name.toLocaleLowerCase('it-IT').includes(term.trim().toLocaleLowerCase('it-IT'))).slice(page*30,page*30+30);
  let query=supabase.from('cima_org_targets').select('kind,atlas_id,display_name,slug,active').eq('kind',kind).eq('active',true);
  if(term.trim())query=query.ilike('display_name','%'+term.trim().replace(/[\\%_]/g,'\\$&')+'%');
  return take<Target[]>(await query.order('display_name').order('atlas_id').range(page*30,page*30+29));
}
export async function getEditorialTarget(kind:EditorialKind,atlasId:string,signal:AbortSignal) {
  if(isShelterEditorialKind(kind)){
    const rows=await listShelterEditorialTargets(kind,[atlasId]);
    return signal.aborted?null:rows.find(row=>row.atlas_id===atlasId)??null;
  }
  const result=await supabase.from('cima_org_targets').select('kind,atlas_id,display_name,slug,active')
    .eq('kind',kind).eq('atlas_id',atlasId).eq('active',true).abortSignal(signal).maybeSingle();
  const target=take<Target|null>(result);
  return target?.active===true&&target.kind===kind&&target.atlas_id===atlasId ? target : null;
}
export async function getEntry(target:RevisionTarget) {
  return take<Entry[]>(await supabase.rpc('cima_cms_get_entry',{p_kind:target.kind,p_atlas_id:target.atlas_id}))[0]??null;
}
export async function listRevisions(target:RevisionTarget) {
  return take<Revision[]>(await supabase.rpc('cima_cms_list_revisions',{p_kind:target.kind,p_atlas_id:target.atlas_id}));
}
export async function saveRevision(target:RevisionTarget, expected:string|null, draft:EditorialContent) {
  const result=take<Entry[]>(await supabase.rpc('cima_cms_save_revision',{p_kind:target.kind,p_atlas_id:target.atlas_id,p_expected_revision_id:expected,p_content:normalizeContent(target.kind,draft)}));
  if(!result[0])throw new Error('Il server non ha confermato il salvataggio.');
  return result[0];
}
export async function restoreRevision(target:RevisionTarget, expected:string, desired:string) {
  const result=take<Entry[]>(await supabase.rpc('cima_cms_restore_revision',{p_kind:target.kind,p_atlas_id:target.atlas_id,p_expected_revision_id:expected,p_revision_id:desired}));
  if(!result[0])throw new Error('Il server non ha confermato il ripristino.');
  return result[0];
}
