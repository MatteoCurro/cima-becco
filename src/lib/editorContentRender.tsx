import type {ReactNode} from 'react';
import {isEditorContentLink,parseEditorContent,type EditorContentText,type EditorContentBlock} from './editorContent';

export type ApprovedEditorMedia = {src: string; alt: string; credit?: string};
export type EditorMediaResolver = (mediaId: string) => ApprovedEditorMedia | undefined;

function inline(nodes: EditorContentText[] = []) {
  return nodes.map((node,index) => {
    let child: ReactNode = node.text;
    for (const mark of node.marks ?? []) {
      if (mark.type === 'link') child = <a href={mark.attrs.href}>{child}</a>;
      else if (mark.type === 'bold') child = <strong>{child}</strong>;
      else child = <em>{child}</em>;
    }
    return <span key={index}>{child}</span>;
  });
}

function block(node: EditorContentBlock,index: number,resolveMedia?: EditorMediaResolver) {
  switch (node.type) {
    case 'paragraph': return <p key={index}>{inline(node.content)}</p>;
    case 'heading': {
      const Tag = node.attrs.level === 2 ? 'h2' : 'h3';
      return <Tag key={index}>{inline(node.content)}</Tag>;
    }
    case 'bulletList':
    case 'orderedList': {
      const Tag = node.type === 'orderedList' ? 'ol' : 'ul';
      return <Tag key={index}>{node.content.map((item,k) =>
        <li key={k}>{item.content.map((p,j) => <p key={j}>{inline(p.content)}</p>)}</li>
      )}</Tag>;
    }
    case 'mediaRef': {
      // Only a resolver for pre-approved media of this content scope can expose a URL.
      const item = resolveMedia?.(node.attrs.mediaId);
      if (!item || !isEditorContentLink(item.src)) return null;
      return <figure key={index}><img src={item.src} alt={item.alt} loading="lazy"
        decoding="async" referrerPolicy="no-referrer" />
        {item.credit && <figcaption>{item.credit}</figcaption>}</figure>;
    }
  }
}

export function EditorContentView({value,resolveMedia}:{value: unknown; resolveMedia?: EditorMediaResolver}) {
  // Public readers fail closed on unknown versions or bad data. Never fall back to treating a string as HTML.
  try { return <>{parseEditorContent(value).body.content.map((node,index) => block(node,index,resolveMedia))}</>; }
  catch { return null; }
}
