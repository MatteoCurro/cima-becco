import type { ReactNode } from 'react';

/** Riga editoriale universale: falesie, sentieri, rifugi, CAI e futuri cataloghi. */
export type IndexResultRowProps = {
  href: string;
  title: string;
  eyebrow: string;
  summary?: ReactNode;
  facts?: ReactNode;
  media?: ReactNode;
  mediaCaption?: string;
  highlighted?: boolean;
  onHighlight?: (highlight: boolean) => void;
};

export function IndexResultRow({
  href, title, eyebrow, summary, facts, media, mediaCaption,
  highlighted = false, onHighlight,
}: IndexResultRowProps) {
  return (
    <a className={'cbv1-row' + (highlighted ? ' is-highlighted' : '')}
      href={href}
      onMouseEnter={() => onHighlight?.(true)}
      onMouseLeave={() => onHighlight?.(false)}
      onFocus={() => onHighlight?.(true)}
      onBlur={() => onHighlight?.(false)}>
      <div className="cbv1-row__copy">
        <small className="cbv1-row__eyebrow">{eyebrow}</small>
        <h2 className="cbv1-row__title">{title}</h2>
        {summary && <p className="cbv1-row__summary">{summary}</p>}
        {facts && <div className="cbv1-row__facts">{facts}</div>}
      </div>
      <figure className="cbv1-row__media">
        {media || <div className="cbv1-row__media-placeholder" aria-label="Fotografia non disponibile">
          <span aria-hidden="true">△</span><small>FOTO NON DISPONIBILE</small>
        </div>}
        {media && mediaCaption && <figcaption>{mediaCaption}</figcaption>}
      </figure>
      <span className="cbv1-row__arrow" aria-hidden="true">↗</span>
    </a>
  );
}
