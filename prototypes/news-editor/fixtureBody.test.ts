
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {EditorContentView} from '../../src/lib/editorContentRender';
import {LEGACY,NEWS,readNewsSnapshot,saveFixtureNewsBody} from './fixtureBody';

const newBody={type:'doc',content:[
 {type:'heading',attrs:{level:2},content:[{type:'text',text:'Mercoledì'}]},
 {type:'paragraph',content:[{type:'text',text:'Fino alle 22',marks:[{type:'bold'}]},
   {type:'text',text:'Leggi gli orari',marks:[{type:'link',attrs:{href:'/palestre/',target:null,rel:null}}]}]},
 {type:'mediaRef',attrs:{mediaId:'media-fixture-0001'}},
]};
const saved=saveFixtureNewsBody(NEWS,newBody,1);
const reopened=readNewsSnapshot(JSON.parse(JSON.stringify(saved)));
assert.deepEqual(saved,reopened);
assert.equal(saved.revision,2);
assert.equal(NEWS.revision,1);
assert.deepEqual(readNewsSnapshot(JSON.parse(JSON.stringify(LEGACY))),LEGACY);
assert.equal(LEGACY.body.format,'legacy-text');
if(LEGACY.body.format==='legacy-text'){
 assert.equal(LEGACY.body.text,'Apertura 18:00–22:00.\r\n\r\n *Testo già salvato*, <non un tag>.\r\n');
 const safe=renderToStaticMarkup(createElement('p',null,LEGACY.body.text));
 assert.match(safe,/&lt;non un tag&gt;/);
}
assert.throws(()=>saveFixtureNewsBody(LEGACY,newBody,3),/formato originale/);
assert.throws(()=>saveFixtureNewsBody(saved,newBody,1),/Versione cambiata/);
assert.throws(()=>saveFixtureNewsBody(NEWS,{type:'doc',content:[{type:'rawHtml',html:'<b>x</b>'}]},1));
assert.throws(()=>saveFixtureNewsBody(NEWS,{type:'doc',content:[{type:'paragraph',content:[{
 type:'text',text:'link non valido',marks:[{type:'link',attrs:{href:'javascript:void(0)'}}],
}]}]},1));
assert.equal(reopened.body.format,'rich-v1');
if(reopened.body.format==='rich-v1'){
 const result=renderToStaticMarkup(createElement(EditorContentView,{value:reopened.body.content}));
 assert.match(result,/<h2>/);assert.match(result,/<strong>Fino alle 22<\/strong>/);
 assert.match(result,/href="\/palestre\/"/);assert(!result.includes('media-fixture-0001'));
}
console.log('PASS news V1 editable JSON → save → parse → render, including legacy, conflict and disallowed data');
