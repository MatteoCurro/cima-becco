/**
 * V1 storage envelope for new rich content. No dependency on an editor or on the DOM.
 * Put this parser (or a contract-equivalent validator) on the trusted write path before accepting rich content.
 */
export type EditorContentV1 = {version: 1; body: {type: 'doc'; content: EditorContentBlock[]}};
export type EditorContentMark = {type: 'bold' | 'italic'} | {type: 'link'; attrs: {href: string}};
export type EditorContentText = {type:'text'; text: string; marks?: EditorContentMark[]};
export type EditorContentParagraph = {type:'paragraph'; content?: EditorContentText[]};
type Heading = {type:'heading'; attrs: {level: 2 | 3}; content: EditorContentText[]};
type List = {type:'bulletList' | 'orderedList'; content: {type:'listItem'; content: EditorContentParagraph[]}[]};
type Media = {type:'mediaRef'; attrs: {mediaId: string}};
export type EditorContentBlock = EditorContentParagraph | Heading | List | Media;

const KEYS = {
  sourceLink: ['href','target','rel','class','title'],
  sourceOrder: ['start','type'],
} as const;
const MEDIA_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const MAX_TEXT = 20_000;
const MAX_NODES = 800;

function invalid(path: string): never { throw new Error('Contenuto editoriale non valido: ' + path); }
function obj(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return invalid(path);
  return value as Record<string, unknown>;
}
function only(value: Record<string, unknown>, keys: readonly string[], path: string): void {
  if (Object.keys(value).some(key => !keys.includes(key))) invalid(path);
}

export function isEditorContentLink(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1024 || /[\s\u0000-\u0020\u007f\\]/u.test(value)) return false;
  try {
    if (value.startsWith('/')) {
      const path = value.split(/[?#]/, 1)[0];
      // Root-relative only, no protocol-relative URL, encoded separators or ambiguous path traversal.
      if (path.startsWith('//') || /%(?:2f|5c|25|0[0-9a-f]|1[0-9a-f]|7f)/i.test(path)) return false;
      const decoded = decodeURIComponent(path);
      return !decoded.split('/').some(segment => segment === '..' || segment === '.') &&
        new URL(value, 'https://editor.invalid').origin === 'https://editor.invalid';
    }
    if (!/^https:\/\/[^/]/i.test(value)) return false;
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

function readBody(value: unknown, fromTiptap: boolean): EditorContentV1['body'] {
  let total = 0, characters = 0;
  function array(raw: unknown, path: string, maximum: number, allowEmpty = true): unknown[] {
    if (!Array.isArray(raw) || raw.length > maximum || (!allowEmpty && !raw.length)) return invalid(path);
    total += raw.length;
    return total > MAX_NODES ? invalid(path) : raw;
  }
  function text(raw: unknown): EditorContentText {
    const n = obj(raw, 'text'); only(n, ['type','text','marks'], 'text');
    if (n.type !== 'text' || typeof n.text !== 'string' || !n.text || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(n.text)) return invalid('text');
    characters += n.text.length;
    if (characters > MAX_TEXT) return invalid('limite testo');
    if (n.marks === undefined) return {type:'text', text:n.text};
    const known = new Set<string>();
    const marks = array(n.marks, 'marks', 3).map((mark): EditorContentMark => {
      const m = obj(mark, 'mark');
      if (typeof m.type !== 'string' || known.has(m.type)) return invalid('mark duplicato');
      known.add(m.type);
      if (m.type === 'bold' || m.type === 'italic') {only(m, ['type'], 'mark'); return {type:m.type};}
      if (m.type !== 'link') return invalid('mark non ammesso');
      only(m, ['type','attrs'], 'link');
      const attrs = obj(m.attrs, 'link attrs');
      only(attrs, fromTiptap ? KEYS.sourceLink : ['href'], 'link attrs');
      if (fromTiptap && ((attrs.target != null && attrs.target !== '_blank') ||
          (attrs.rel != null && attrs.rel !== 'noopener noreferrer nofollow') || attrs.class != null || attrs.title != null)) return invalid('link attrs editor');
      if (!isEditorContentLink(attrs.href)) return invalid('indirizzo del link');
      return {type:'link', attrs:{href:attrs.href}};
    });
    return {type:'text', text:n.text, ...(marks.length ? {marks} : {})};
  }
  function para(raw: unknown): EditorContentParagraph {
    const n = obj(raw, 'paragraph'); only(n, ['type','content'], 'paragraph');
    if (n.type !== 'paragraph') return invalid('paragraph');
    const content = n.content === undefined ? [] : array(n.content, 'paragraph content', 200).map(text);
    return {type:'paragraph', ...(content.length ? {content} : {})};
  }
  const doc = obj(value, 'doc'); only(doc, ['type','content'], 'doc');
  if (doc.type !== 'doc') return invalid('doc');
  const content = array(doc.content, 'doc content', 80, false).map((raw): EditorContentBlock => {
    const n = obj(raw, 'block');
    if (n.type === 'paragraph') return para(n);
    if (n.type === 'heading') {
      only(n, ['type','attrs','content'], 'heading');
      const attrs = obj(n.attrs, 'heading attrs'); only(attrs, ['level'], 'heading attrs');
      if (attrs.level !== 2 && attrs.level !== 3) return invalid('heading level');
      return {type:'heading',attrs:{level:attrs.level},content:array(n.content,'heading content',30,false).map(text)};
    }
    if (n.type === 'orderedList' || n.type === 'bulletList') {
      only(n, fromTiptap && n.type === 'orderedList' ? ['type','attrs','content'] : ['type','content'],'list');
      if (n.attrs !== undefined) {
        const attrs = obj(n.attrs,'list attrs'); only(attrs,KEYS.sourceOrder,'list attrs');
        if ((attrs.start !== undefined && attrs.start !== 1) || attrs.type != null) return invalid('list attrs editor');
      }
      const items = array(n.content,'list items',40,false).map(item => {
        const i = obj(item,'listItem'); only(i,['type','content'],'listItem');
        if (i.type !== 'listItem') return invalid('listItem');
        return {type:'listItem' as const,content:array(i.content,'listItem content',4,false).map(para)};
      });
      return {type:n.type,content:items};
    }
    if (n.type === 'mediaRef') {
      only(n,['type','attrs'],'mediaRef');
      const attrs = obj(n.attrs,'mediaRef attrs'); only(attrs,['mediaId'],'mediaRef attrs');
      if (typeof attrs.mediaId !== 'string' || !MEDIA_ID.test(attrs.mediaId)) return invalid('mediaId');
      return {type:'mediaRef',attrs:{mediaId:attrs.mediaId}};
    }
    return invalid('blocco non ammesso');
  });
  return {type:'doc',content};
}

export function parseEditorContent(value: unknown): EditorContentV1 {
  const box = obj(value, 'envelope'); only(box, ['version','body'], 'envelope');
  if (box.version !== 1) return invalid('versione');
  return {version:1,body:readBody(box.body,false)};
}

// Explicit bridge: remove *only* recognized UI defaults before serializing V1. Never use as authorization.
export function fromTiptapEditorContent(value: unknown): EditorContentV1 {
  return {version:1,body:readBody(value,true)};
}
