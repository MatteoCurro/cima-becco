import { useEffect, useState } from 'react';
import { SUPABASE_CONFIGURED, supabase } from './api';
import type { EditorialContent, OrganizationKind, Target } from './editorialCms';
import type { PublicationAction } from './descriptionPublication';

export const ORG_CONTACTS_ENABLED = import.meta.env.VITE_EDITORIAL_ORG_CONTACTS_ENABLED === 'true' &&
  import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED === 'true';
export type Contacts = {website_url: string | null; contact_phone: string | null};
export type ContactsPublication = Contacts & {publication_version: number; published_revision_id: string | null};
const argsFor = (target: Pick<Target, 'kind' | 'atlas_id'>) => ({p_kind: target.kind, p_atlas_id: target.atlas_id});

export function readContacts(value: unknown): Contacts | null {
  if (!value || typeof value !== 'object') return null;
  const {website_url, contact_phone} = value as Partial<Contacts>;
  if (website_url !== null && (typeof website_url !== 'string' || website_url.length > 1000 ||
      !/^https:\/\/[a-z\d-]+(?:\.[a-z\d-]+)+(?:[/?#]|$)/i.test(website_url) || /[\s\\@]/.test(website_url))) return null;
  if (contact_phone !== null && (typeof contact_phone !== 'string' || contact_phone.length > 40 ||
      !/^\+?[\d ().-]+$/.test(contact_phone) || !/^\d{5,20}$/.test(contact_phone.replace(/\D/g, '')))) return null;
  return {website_url, contact_phone};
}
export function prepareOrgContactDraft(draft: EditorialContent, saved: EditorialContent): EditorialContent {
  if (!(['website_url', 'contact_phone'] as const).some(key => (draft[key] ?? '') !== (saved[key] ?? ''))) return draft;
  const valid = readContacts({website_url: draft.website_url?.trim() || null, contact_phone: draft.contact_phone?.trim() || null});
  if (!valid) throw new Error('Usa un indirizzo HTTPS valido e un telefono istituzionale con almeno 5 cifre.');
  return {...draft, ...valid};
}
function readState(result: {data: unknown; error: {code?: string} | null}): ContactsPublication {
  if (result.error?.code === 'PT409') throw new Error('La pubblicazione o la revisione è cambiata. Riapri la scheda prima di riprovare.');
  if (result.error || !Array.isArray(result.data) || result.data.length !== 1) throw new Error('Gestione dei recapiti non disponibile.');
  const row = result.data[0] as Partial<ContactsPublication> | null;
  const contacts = readContacts(row);
  if (!row || !contacts || typeof row.publication_version !== 'number' || !Number.isInteger(row.publication_version) ||
      !(row.published_revision_id === null || typeof row.published_revision_id === 'string')) throw new Error('Stato dei recapiti non confermato.');
  return {...contacts, publication_version: row.publication_version, published_revision_id: row.published_revision_id};
}
export async function getContactsPublication(target: Target, signal: AbortSignal) {
  return readState(await supabase.rpc('cima_cms_org_contacts_publication_get', argsFor(target)).abortSignal(signal));
}
export async function changeContactsPublication(target: Target, action: PublicationAction, expectedDraft: string, expectedPublication: number) {
  return readState(await supabase.rpc('cima_cms_org_contacts_publication_set', {
    ...argsFor(target), p_action: action, p_expected_revision_id: expectedDraft, p_expected_publication_version: expectedPublication,
  }));
}
export function usePublishedContacts(kind: OrganizationKind, atlasId: string): Contacts | null {
  const key = kind + ':' + atlasId;
  const [snapshot, setSnapshot] = useState<{key: string; value: Contacts | null}>();
  useEffect(() => {
    if (!ORG_CONTACTS_ENABLED || !atlasId || !SUPABASE_CONFIGURED) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2800);
    async function read() {
      try {
        const {data, error} = await supabase.rpc('cima_cms_org_contacts_public', argsFor({kind, atlas_id: atlasId})).abortSignal(controller.signal);
        const value = Array.isArray(data) && data.length === 1 ? readContacts(data[0]) : null;
        if (!controller.signal.aborted) setSnapshot({key, value: error ? null : value});
      } catch {
        // The dossier continues to use the verified Atlas data.
      } finally { clearTimeout(timeout); }
    }
    void read();
    return () => {clearTimeout(timeout); controller.abort();};
  }, [kind, atlasId, key]);
  return snapshot?.key === key ? snapshot.value : null;
}
