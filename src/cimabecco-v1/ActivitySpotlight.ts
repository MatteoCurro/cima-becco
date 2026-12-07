import { useCallback, useMemo, useState } from 'react';
import type { FocusEvent, PointerEvent } from 'react';

/**
 * Interazione di sola presentazione per profili e diari.
 * Inizialmente mostra cover; mouse/focus su un'attività mostra l'elemento
 * associato nello stage; mouseleave torna alla cover. Tap/click seleziona
 * l'attività senza bisogno di emulare hover su touch.
 *
 * Non legge né pubblica GPX: il controller decide se una geometria privata
 * possa essere mostrata nello stage.
 */
export function useActivitySpotlight<T>(
  items: readonly T[],
  getId: (item: T) => string,
) {
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const activeId = previewId ?? pinnedId;
  const activeItem = useMemo(
    () => items.find((item) => getId(item) === activeId) ?? null,
    [activeId, getId, items],
  );
  const showCover = useCallback(() => { setPinnedId(null); setPreviewId(null); }, []);
  const select = useCallback((id: string) => { setPinnedId(id); setPreviewId(null); }, []);
  const preview = useCallback((id: string) => setPreviewId(id), []);

  const onRowPointerEnter = useCallback(
    (event: PointerEvent<HTMLElement>, id: string) => {
      if (event.pointerType === 'mouse') setPreviewId(id);
    }, [],
  );
  const onListPointerLeave = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse') setPreviewId(null);
  }, []);
  const onListBlur = useCallback((event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (!next || !event.currentTarget.contains(next as Node)) setPreviewId(null);
  }, []);

  return {
    activeId,
    activeItem,
    showingCover: activeItem === null,
    select,
    preview,
    pinnedId,
    showCover,
    onRowPointerEnter,
    onListPointerLeave,
    onListBlur,
  };
}
