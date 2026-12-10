/** Presentation-only normalization of known, DB-verified editorial templates.
 * Original source records and all attribution metadata remain immutable.
 * No global URL stripping, no deletion of technical or safety information.
 */
export function cleanEditorialCreditText(value,kind,provider=''){
 if(typeof value!=='string')return value;
 if(kind==='cai'){
  return value.replace(/^Il sito ufficiale della sezione documenta la fondazione nel (\d{4}); la fonte storica è https:\/\/[^\s]+\.$/,'La sezione è stata fondata nel $1.');
 }
 if(kind==='trail'){
  if(!value.includes('Itinerario della memoria documentato da MEMO, il portale dell’ANPI.'))return value;
  return value.replace('Itinerario della memoria documentato da MEMO, il portale dell’ANPI.','Itinerario della memoria.').replace('Indicazioni della fonte:','Indicazioni sul percorso:');
 }
 if(kind==='trekking'&&typeof provider==='string'&&provider.trim()){
  const source=provider.trim();
  if(!value.includes(' e segue la successione riportata da '+source+'.')&&!value.includes('I luoghi citati qui sono gli estremi pubblicati da '+source+';'))return value;
  return value.replace(' e segue la successione riportata da '+source+'.','.')
   .replace('La fonte colloca questa tappa nella regione ','La tappa è indicata nella regione ')
   .replace('I metadati disponibili indicano distanza dichiarata dalla fonte:','Dati indicativi del percorso: distanza')
   .replace('I luoghi citati qui sono gli estremi pubblicati da '+source+';','I luoghi indicati sono gli estremi della tappa;')
   .replace('La geometria della tappa non è ancora stata acquisita o validata: il collegamento esterno rimanda alla documentazione della fonte, senza sostituirla con una traccia ipotetica.','La geometria della tappa non è ancora stata acquisita o validata: non viene mostrata una traccia ipotetica.');
 }
 return value;
}
export const CREDIT_GROUPS=Object.freeze({
 routes:{label:'Sentieri ed escursioni',kinds:['route','trail']},
 ferrate:{label:'Ferrate',kinds:['ferrata']},
 trekking:{label:'Trekking e Alte Vie',kinds:['trekking']},
 peaks:{label:'Cime',kinds:['summit','peak']},
 passi:{label:'Passi',kinds:['natural_pass','pass']},
 laghi:{label:'Laghi',kinds:['natural_lake','natural_lake_g1','lake']},
 rifugi:{label:'Rifugi',kinds:['rifugio','refuge']},
 bivacchi:{label:'Bivacchi',kinds:['bivacco','bivouac']},
 paesi:{label:'Paesi e comuni',kinds:['borgo','settlement','municipality','paese']},
 falesie:{label:'Falesie e arrampicata',kinds:['climbing_topo','climbing_crag','climbing_sector','climbing_route']},
 palestre:{label:'Palestre',kinds:['gym','palestra']},
 'sezioni-cai':{label:'Sezioni CAI',kinds:['cai','cai_organization']},
 persone:{label:'Persone',kinds:['person','first_ascent']},
});
export function sourceCreditsHref(category,base='/'){
 const prefix=base.endsWith('/')?base:base+'/';
 return prefix+'fonti-e-crediti/'+(Object.hasOwn(CREDIT_GROUPS,category)?'?tipo='+encodeURIComponent(category):'');
}
