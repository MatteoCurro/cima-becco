import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanEditorialCreditText as clean,sourceCreditsHref} from '../src/lib/editorialCreditCleanup.mjs';
test('CAI history: only the verified generated pattern loses the URL',()=>{
 assert.equal(clean('Il sito ufficiale della sezione documenta la fondazione nel 1874; la fonte storica è https://www.caicuneo.it/chi-siamo/.','cai'),'La sezione è stata fondata nel 1874.');
 assert.equal(clean('Informazioni e contatti: https://example.org','cai'),'Informazioni e contatti: https://example.org');
});
test('MEMO: retain safety and accessibility information',()=>{
 const t='Da A a B. Itinerario della memoria documentato da MEMO, il portale dell’ANPI. Indicazioni della fonte: Non vi sono fonti con acqua potabile.';
 assert.equal(clean(t,'trail'),'Da A a B. Itinerario della memoria. Indicazioni sul percorso: Non vi sono fonti con acqua potabile.');
});
test('trekking: remove provider boilerplate without losing distances or safety',()=>{
 const t='Da A a B. Questa tappa appartiene a Sentiero Italia CAI e segue la successione riportata da Club Alpino Italiano — Sentiero Italia CAI. I metadati disponibili indicano distanza dichiarata dalla fonte: 16,4 km; salita riportata: 200 metri. I luoghi citati qui sono gli estremi pubblicati da Club Alpino Italiano — Sentiero Italia CAI; altri passaggi, accessi e punti acqua richiedono una verifica puntuale prima di partire.';
 const v=clean(t,'trekking','Club Alpino Italiano — Sentiero Italia CAI');
 assert.ok(v.includes('16,4 km')&&v.includes('200 metri')&&v.includes('punti acqua richiedono una verifica puntuale'));
 assert.ok(!v.includes('successione riportata')&&!v.includes('estremi pubblicati da'));
 assert.equal(clean(v,'trekking','Club Alpino Italiano — Sentiero Italia CAI'),v);
 assert.equal(clean(t,'trekking','other'),t);
});
test('source links stay on site',()=>{
 assert.equal(sourceCreditsHref('ferrate'),'/fonti-e-crediti/?tipo=ferrate');
 assert.equal(sourceCreditsHref('invalid'),'/fonti-e-crediti/');
});
