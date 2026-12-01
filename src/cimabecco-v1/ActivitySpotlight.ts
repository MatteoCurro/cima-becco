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
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeItem = useMemo(
    () => items.find((item) => getId(item) === activeId) ?? null,
    [activeId, getId, items],
  );
  const showCover = useCallback(() => setActiveId(null), []);
  const select = useCallback((id: string) => setActiveId(id), []);

  const onRowPointerEnter = useCallback(
    (event: PointerEvent<HTMLElement>, id: string) => {
      if (event.pointerType === 'mouse') setActiveId(id);
    }, [],
  );
  const onListPointerLeave = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse') setActiveId(null);
  }, []);
  const onListBlur = useCallback((event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (!next || !event.currentTarget.contains(next as Node)) setActiveId(null);
  }, []);

  return {
    activeId,
    activeItem,
    showingCover: activeItem === null,
    select,
    showCover,
    onRowPointerEnter,
    onListPointerLeave,
    onListBlur,
  };
}
