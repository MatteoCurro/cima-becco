import {fromTiptapEditorContent,parseEditorContent,type EditorContentV1} from '../../src/lib/editorContent';

export type NewsBody={format:'legacy-text';text:string}|{format:'rich-v1';content:EditorContentV1};
export type NewsSnapshot={kind:'news';title:string;revision:number;body:NewsBody};

export function readNewsSnapshot(snapshot:NewsSnapshot):NewsSnapshot {
 if(snapshot.kind!=='news'||typeof snapshot.title!=='string'||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<1)
   throw Error('Bozza non riconosciuta.');
 if(snapshot.body.format==='legacy-text'&&typeof snapshot.body.text==='string')
   return {...snapshot,body:{format:'legacy-text',text:snapshot.body.text}};
 if(snapshot.body.format==='rich-v1')
   return {...snapshot,body:{format:'rich-v1',content:parseEditorContent(snapshot.body.content)}};
 throw Error('Formato della bozza non riconosciuto.');
}

/** Private in-memory fixture, with no RPC, localStorage or migration. */
export function saveFixtureNewsBody(snapshot:NewsSnapshot,body:unknown,expectedRevision:number):NewsSnapshot {
 const verified=readNewsSnapshot(snapshot);
 if(verified.revision!==expectedRevision)throw Error('Versione cambiata. Riapri la bozza.');
 if(verified.body.format!=='rich-v1')throw Error('Il testo storico resta nel formato originale.');
 return {...verified,revision:verified.revision+1,body:{format:'rich-v1',content:fromTiptapEditorContent(body)}};
}

export const NEWS:NewsSnapshot={kind:'news',title:'Apertura serale (esempio)',revision:1,body:{format:'rich-v1',
 content:parseEditorContent({version:1,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Mercoledì la palestra apre fino alle 22.'}]}]}})}};
export const LEGACY:NewsSnapshot={kind:'news',title:'Orari storici (esempio)',revision:3,
 body:{format:'legacy-text',text:'Apertura 18:00–22:00.\r\n\r\n *Testo già salvato*, <non un tag>.\r\n'}};
