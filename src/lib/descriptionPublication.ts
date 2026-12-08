import { useEffect, useState } from 'react';
import { SUPABASE_CONFIGURED, supabase } from './api';
import type { OrganizationKind, RevisionTarget } from './editorialCms';

export type PublicationAction = 'publish' | 'withdraw';
export type PublicationState = {
  publication_version: number;
  published_revision_id: string | null;
  published_revision_no: number | null;
};

const argsFor = (target: Pick<RevisionTarget, 'kind' | 'atlas_id'>) => ({
  p_kind: target.kind, p_atlas_id: target.atlas_id,
});

function readState(result: {data: unknown; error: {code?: string} | null}): PublicationState {
  if (result.error?.code === 'PT409') throw new Error('La pubblicazione o la revisione è cambiata. Riapri la scheda prima di riprovare.');
  if (result.error || !Array.isArray(result.data) || result.data.length !== 1) throw new Error('Gestione della pubblicazione non disponibile.');
  const row = result.data[0] as Partial<PublicationState> | null;
  if (!row || !Number.isInteger(row.publication_version) ||
      !(row.published_revision_id === null || typeof row.published_revision_id === 'string') ||
      !(row.published_revision_no === null || Number.isInteger(row.published_revision_no))) {
    throw new Error('Stato della pubblicazione non confermato.');
  }
  return row as PublicationState;
}

export async function getDescriptionPublication(target: RevisionTarget, signal: AbortSignal) {
  if (!SUPABASE_CONFIGURED) throw new Error('Gestione della pubblicazione non disponibile.');
  return readState(await supabase.rpc('cima_cms_description_publication_get', argsFor(target)).abortSignal(signal));
}

export async function changeDescriptionPublication(target: RevisionTarget, action: PublicationAction,
    expectedDraft: string, expectedPublication: number) {
  return readState(await supabase.rpc('cima_cms_description_publication_set', {
    ...argsFor(target), p_action: action, p_expected_revision_id: expectedDraft,
    p_expected_publication_version: expectedPublication,
  }));
}

/** One bounded read per mounted dossier; never used by an index or static generator. */
export function usePublishedDescription(kind: OrganizationKind, atlasId?: string | null): string | null {
  const key = atlasId ? kind + ':' + atlasId : '';
  const [snapshot, setSnapshot] = useState<{key: string; value: string}>();
  useEffect(() => {
    if (import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED !== 'true' || !atlasId || !SUPABASE_CONFIGURED) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2800);
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('cima_cms_description_public', {
          p_kind: kind, p_atlas_id: atlasId,
        }).abortSignal(controller.signal);
        const description = Array.isArray(data) && data.length === 1 ? data[0]?.description : null;
        if (!controller.signal.aborted && !error && typeof description === 'string' &&
            description.trim().length > 0 && description.length <= 2000) setSnapshot({key, value: description});
      } catch {
        // A missing/unavailable publication must never hide the verified description.
      } finally { clearTimeout(timeout); }
    })();
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [atlasId, kind, key]);
  return snapshot?.key === key ? snapshot.value : null;
}
