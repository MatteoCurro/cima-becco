import { AtlasIcon } from '../components/AtlasIcon';
import type { ReactNode } from 'react';
import { ChevronRightIcon, ExternalLinkIcon } from '../components/icons';

/** Riga editoriale universale: falesie, sentieri, rifugi, CAI e futuri cataloghi. */
export type IndexResultRowProps = {
  /** Existing canonical or permitted preview URL. Undefined for G0 records without a page. */
  href?: string;
  /** Select a source geometry when no individual page exists. */
  onActivate?: () => void;
  actionLabel?: string;
  /** G0 source directory entries may navigate externally, never to an invented dossier. */
  target?: '_blank' | '_self';
  title: string;
  eyebrow: string;
  summary?: ReactNode;
  facts?: ReactNode;
  metrics?: readonly {label:string;value:ReactNode}[];
  media?: ReactNode;
  mediaCaption?: string;
  missingMediaLabel?: string;
  highlighted?: boolean;
  onHighlight?: (highlight: boolean) => void;
};

export function IndexResultRow({
  href, onActivate, actionLabel, target, title, eyebrow, summary, facts, metrics, media, mediaCaption, missingMediaLabel='Foto non disponibile',
  highlighted = false, onHighlight,
}: IndexResultRowProps) {
  const body = <>
    <div className="cbv1-row__copy cb-grow">
      <small className="cbv1-row__eyebrow">{eyebrow}</small>
      <h2 className="cbv1-row__title">{title}</h2>
      {!!metrics?.length && <dl className="cbv1-row__metrics" aria-label="Dati principali">{metrics.map(({label,value})=><div key={label}>
        <dt>{label}</dt><dd>{value}</dd>
      </div>)}</dl>}
      {facts && <div className="cbv1-row__facts">{facts}</div>}
      {summary && <p className="cbv1-row__summary">{summary}</p>}
    </div>
    <figure className="cbv1-row__media">
      <div className="cbv1-row__visual">{media || <div className="cbv1-row__media-placeholder cb-column cb-align-center cb-justify-center cb-gap-1" aria-label={missingMediaLabel}>
        <AtlasIcon name="camera" size={23}/><small>{missingMediaLabel}</small>
      </div>}</div>
      {media && mediaCaption && <figcaption>{mediaCaption}</figcaption>}
    </figure>
    {(href||onActivate)&&<span className="cbv1-row__arrow" aria-hidden="true">{href ? (target==='_blank' ? <ExternalLinkIcon size={18}/> : <ChevronRightIcon size={20}/>) : onActivate ? <AtlasIcon name="target" size={18}/> : null}</span>}
  </>;
  const className='cbv1-row cb-column cb-align-start'+(highlighted?' is-highlighted':'');
  const handlers={
    onMouseEnter:()=>onHighlight?.(true),
    onMouseLeave:()=>onHighlight?.(false),
    onFocus:()=>onHighlight?.(true),
    onBlur:()=>onHighlight?.(false),
  };
  if(href)return <a className={className} href={href} target={target}
      rel={target==='_blank'?'noopener noreferrer':undefined} {...handlers}>{body}</a>;
  if(onActivate)return <div className={className+' cbv1-row--source'} {...handlers}>
    {body}
    <button className="cbv1-row--button" type="button"
      aria-label={actionLabel || ('Apri: '+title)}
      onClick={onActivate}/>
  </div>;
  return <div className={className} {...handlers}>{body}</div>;}
