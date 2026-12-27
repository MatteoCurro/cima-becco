import type { Key, ReactNode } from 'react';

/** Presentazione della lista, indipendente dagli adapter dati e dalla mappa. */
export type IndexTemplateProps<T> = {
  title: string;
  description?: ReactNode;
  filters?: ReactNode;
  items: readonly T[];
  getKey: (item: T, index: number) => Key;
  renderRow: (item: T, index: number) => ReactNode;
  emptyMessage?: string;
  resultLabel?: (count: number) => string;
  headingSlot?: ReactNode;
  afterFilters?: ReactNode;
};

export function IndexTemplate<T>({
  title, description, filters, items, getKey, renderRow,
  headingSlot, afterFilters, emptyMessage = 'Nessun risultato per questi filtri.',
  resultLabel = (count) => `${count.toLocaleString('it-IT')} risultati`,
}: IndexTemplateProps<T>) {
  return (
    <div className="cbv1-index">
      <header className="cbv1-index__heading">
        {headingSlot}
        <h1 className="cbv1-index__title">{title}</h1>
        {description && <div className="cbv1-index__description">{description}</div>}
      </header>
      {filters && <div className="cbv1-rail__filters">{filters}</div>}
      {afterFilters}
      <p className="cbv1-index__count" aria-live="polite">{resultLabel(items.length)}</p>
      {items.length ? (
        <ol className="cbv1-index__results">
          {items.map((item, index) => (
            <li className="cbv1-index__result" key={getKey(item, index)}>
              {renderRow(item, index)}
            </li>
          ))}
        </ol>
      ) : <p className="cbv1-index__empty">{emptyMessage}</p>}
    </div>
  );
}
