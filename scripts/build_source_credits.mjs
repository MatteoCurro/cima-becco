/** Central credits manifest. Provenance remains in its originating records. */
import {selectGymMedia} from "../src/lib/gymMedia.mjs";
import {personPermalink} from "../src/lib/personPermalink.mjs";
import {selectPublicMountaineers} from "./public_activity_directory.mjs";
export const SOURCE_PROVIDERS = Object.freeze([
  {id:'camptocamp-routes',name:'Camptocamp',category:'Escursionismo, scialpinismo e alpinismo: geometrie originali convertite e dati tecnici',url:'https://www.camptocamp.org/',licence:'CC BY-SA 3.0'},
  {id:'camptocamp-summits',name:'Camptocamp',category:'Cime: denominazioni, quote e punti geografici documentati',url:'https://www.camptocamp.org/',licence:'CC BY-SA 3.0'},
  {id:'osm',name:'OpenStreetMap contributors',category:'Geografia, sentieri e punti d’interesse',
   url:'https://www.openstreetmap.org/copyright',licence:'ODbL 1.0'},
  {id:'memo-anpi',name:'MEMO – ANPI',category:'Escursioni della memoria, dati e geometrie adattati da Cima Becco',
   url:'https://memo.anpi.it/documentazione/opendata/',licence:'CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/'},
  {id:'rpe-piemonte',name:'Regione Piemonte · RPE',category:'Itinerari escursionistici, geometrie convertite da Cima Becco',
   url:'https://www.geoportale.piemonte.it/geonetwork/geonetwork/api/records/r_piemon:5202db04-0c5f-4417-b9af-de3949066860',licence:'CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/'},
  {id:'openbeta',name:'OpenBeta',category:'Aree e siti di arrampicata · dati catalogo source-only G0',
   url:'https://openbeta.io/',licence:'CC0 1.0 (dati, non fotografie)'},
  {id:'istat',name:'ISTAT',category:'Comuni, codici territoriali e statistiche amministrative',url:'https://www.istat.it/',licence:'Licenza della risorsa originale'},
  {id:'dait',name:'Ministero dell’Interno · DAIT',category:'Amministrazione comunale e titolari delle cariche',url:'https://dait.interno.gov.it/',licence:'Fonte istituzionale con data di estrazione'},
  {id:'wikipedia',name:'Wikipedia in italiano',category:'Testi territoriali e approfondimenti documentati',url:'https://it.wikipedia.org/',licence:'CC BY-SA 4.0 per gli estratti usati'},
  {id:'cai-organizations',name:'Club Alpino Italiano · Organizzazioni sezionali',
   category:'Sezioni CAI, sedi e bacheche istituzionali',
   url:'https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/',
   licence:'Riuso dei dati istituzionali documentato per fonte'},
  {id:'cai',name:'Club Alpino Italiano · Unico Rifugi',category:'Rifugi, bivacchi, capanne e punti d’appoggio',
   url:'https://rifugi.cai.it/',licence:'Riuso confermato dal titolare Cima Becco'},
  {id:'visittrentino-ferrate',name:'VisitTrentino · Garda Trentino, schede outdoor',
   category:'Ferrate: identità di tour, difficoltà tecnica originale, metriche del giro, avvicinamenti e rientri',
   url:'https://www.visittrentino.info/it/guida/tour/',
   licence:'Fatti attribuiti alla fonte, testi editoriali originali; fotografie e contenuti originali non riprodotti'},
  {id:'valgardena-outdoor',name:'Dolomites Val Gardena · schede outdoor',
   category:'Vie ferrate: identità della scheda, difficoltà originale, dati del giro e accesso/rientro documentati',
   url:'https://www.valgardena.it/it/outdoor/',
   licence:'Dati di fonte citati, testi editoriali originali; nessuna ripubblicazione di foto o descrizioni dell’ente'},
  {id:'sat',name:'Società degli Alpinisti Tridentini (SAT)',category:'Rifugi, bivacchi, sentieri e riferimenti ufficiali',
   url:'https://www.sat.tn.it/elenco-bivacchi/',licence:'Fonte istituzionale identificata'},
  {id:'commons',name:'Wikimedia Commons',category:'Immagini, panorami e fotografie',
   url:'https://commons.wikimedia.org/',licence:'Licenza originale conservata per ciascuna fotografia'},
  {id:'prov-bolzano-lakes',name:'Provincia autonoma di Bolzano · Catasto laghi',
   category:'Perimetri e misure dei corpi idrici censiti (record WFS G0, non schede G2)',
   url:'https://data.civis.bz.it/dataset/laghi',licence:'CC0 1.0'},
  {id:'arpav-water-surfaces',name:'ARPAV · Idrografia e specchi d’acqua del Veneto',
   category:'Perimetri e classi di fonte dei corpi idrici (record WFS G0)',
   url:'https://geodati.gov.it/geoportale/visualizzazione-metadati/scheda-metadati?metadataid=arpa_ve:idrografia_specchio_acqua',
   licence:'CC BY 3.0'},
  {id:'geonames',name:'GeoNames',category:'Cime, coordinate e toponimi',
   url:'https://www.geonames.org/',licence:'CC BY 4.0'},
  {id:'wikidata',name:'Wikidata / Wikipedia',category:'Toponimi e approfondimenti',
   url:'https://www.wikidata.org/',licence:'CC0 per dati Wikidata; verificare singole pagine Wikipedia'},
  {id:'meteo',name:'Open-Meteo',category:'Meteo attuale, previsioni e serie storiche',
   url:'https://open-meteo.com/',licence:'Attribuzione e condizioni del servizio'},
  {id:'dem',name:'AWS Terrain Tiles / modelli altimetrici',category:'Stime di quota e dislivello',
   url:'https://registry.opendata.aws/terrain-tiles/',licence:'Provenienza tecnica per dataset'},
  {id:'map',name:'OpenTopoMap-R / OpenFreeMap / Esri',category:'Cartografia di base e vista satellitare',
   url:'https://openmaps.fr/tile-usage-policy.html',licence:'Condizioni dei rispettivi fornitori'},
  {id:'code',name:'HillGPX e componenti open-source',category:'Codice e componenti del progetto',
   url:'https://github.com/StarlightsJourney/HillGPX',licence:'MIT e altre licenze nelle dipendenze'},
]);

export function makeCentralCredits(places=[],routes=[],peakPhotos={}, generatedAt='',municipalities=[],people=[],summits=[],naturalPasses=[],naturalLakes=[],lakePointsG1=[],caiOrganizations=[],climbingTopos=null,c2cRoutes=[],gyms=[]) {
  const records=[];
  const dedup=new Set();
  const add=(kind,slug,name,src,author,licence,mediaUrl,details={})=>{
    if (typeof src!=='string'||!src.startsWith('https://') ||
        typeof licence!=='string'||!licence ||
        typeof author!=='string'||!author.trim()) return;
    // A CAI shelter may have multiple distinct photos all credited to the
    // SAME detail page: uniqueness must include each individual media URL.
    const key=[kind,slug,src,mediaUrl||''].join('\x1f');
    if(dedup.has(key))return; dedup.add(key);
    const path=kind==='person'?'fonti-e-crediti':kind==='route'?'route':kind==='peak'?'place':kind==='summit'?'cime':kind==='natural_pass'?'passi':kind==='natural_lake'?'laghi':kind==='natural_lake_g1'?'laghi/identificati':kind==='municipality'?'comuni':kind==='cai_organization'?'sezioni-cai':kind==='climbing_topo'?'falesie':kind==='gym'?'palestre':
      kind==='rifugio'?'rifugi':kind==='bivacco'?'bivacchi':'borghi';
    records.push({
      kind,slug,name:String(name||slug).slice(0,180),
      entityUrl:kind==='person'?'/fonti-e-crediti/':kind==='climbing_topo'?'/falesie/?record='+encodeURIComponent(slug):'/'+path+'/'+encodeURIComponent(slug)+'/',
      sourceUrl:src,author:author.trim().slice(0,240),
      licence:licence.slice(0,150),mediaUrl:mediaUrl||null,...details,
    });
  };
  const textCredits=[];
  for(const r of c2cRoutes){
    const id=/^c2c:route:([1-9]\d*)$/.exec(r.id)?.[1],prefix=r.kind==='ski_tour'?'sci-alpinismo':r.kind==='alpine_route'?'vie-alpinistiche':r.kind==='itinerary'?'itinerari':null;
    if(!id||!prefix||r.source?.historyUrl!=='https://www.camptocamp.org/routes/history/'+id+'/it'||r.source?.license!=='CC-BY-SA-3.0')throw Error('Invalid C2C route attribution');
    textCredits.push({kind:r.kind,slug:r.slug,name:r.name,entityUrl:'/'+prefix+'/'+r.slug+'/',sourceId:r.id,sourceUrl:r.source.historyUrl,author:'Contributori di Camptocamp',licence:'CC BY-SA 3.0',sourceUpdatedAt:null,originalUrl:r.source.url,licenceUrl:r.source.licenseUrl,adaptation:'Conversione della geometria originale EPSG:3857 in WGS84 e GPX; dati tecnici riportati dalla fonte'});
  }
  for(const p of places) {
    if(!p?.slug || !p.kind)continue;
    if(p.photo?.url)add(p.kind,p.slug,p.name,p.photo.sourceUrl,p.photo.author,p.photo.license,p.photo.url);
    for(const m of p.media||[])
      if((m.kind==='photo'||m.kind==='historical_photo'||m.kind==='logo') &&
         m.reuseAllowed && m.subjectVerified)
        add(p.kind,p.slug,p.name,m.sourceUrl,m.author||'Archivio della fonte',m.licence,m.url);
    // G2 insediamenti: estratti documentati legati alla stessa scheda e QID.
    // Le fonti mantengono la licenza originale (es. CC BY-SA 4.0).
    if(p.kind==='borgo' && p.sourceIds?.wikidata && p.subtype!=='italian_municipality') {
      for(const source of p.textSources||[]){
        if(source.text && source.sourceId && source.sourceUrl?.startsWith('https://') && source.licence)
          textCredits.push({kind:'borgo',slug:p.slug,name:p.name,
            entityUrl:'/borghi/'+encodeURIComponent(p.slug)+'/',
            sourceUrl:source.sourceUrl,author:'Contributori di Wikipedia',
            licence:source.licence,sourceId:source.sourceId,
            sourceUpdatedAt:source.sourceUpdatedAt||null});
      }
    }
  }
  for(const municipality of municipalities) {
    if(!municipality?.slug || municipality.kind!=='municipality')continue;
    const name=municipality.name;
    for(const m of municipality.media||[]) {
      if((m.kind==='photo'||m.kind==='historical_photo'||m.kind==='logo') &&
         m.reuseAllowed && m.subjectVerified && m.author && m.licence && m.sourceUrl)
        add('municipality',municipality.slug,name,m.sourceUrl,m.author,m.licence,m.url);
    }
    for(const source of municipality.textSources||[]) {
      if(source.text && source.sourceUrl?.startsWith('https://') && source.licence) {
        textCredits.push({kind:'municipality',slug:municipality.slug,name,
          entityUrl:'/comuni/'+encodeURIComponent(municipality.slug)+'/',
          sourceUrl:source.sourceUrl,author:'Contributori di Wikipedia',licence:source.licence,
          sourceId:source.sourceId,sourceUpdatedAt:source.sourceUpdatedAt||null});
      }
    }
  }
  // CAI section dossier images and emblems are credited centrally, not in
  // the public biography. A verified source/site link is stored on each entity.
  for(const e of caiOrganizations){
    if(e?.kind!=='organization'||!['cai_section','cai_subsection'].includes(e.subtype)||
       !['G1','G2'].includes(e.quality?.gate)||!e.quality?.publishable||!e.slug)continue;
    for(const m of e.media||[]){
      if(['photo','institutional_logo','coat_of_arms'].includes(m.kind)&&
         m.subjectVerified&&m.reuseAllowed&&m.author&&m.licence&&m.sourceUrl&&m.url)
        add('cai_organization',e.slug,e.displayName||e.name,m.sourceUrl,m.author,m.licence,m.url);
    }
    for(const source of e.textSources||[]){
      if(source.sourceUrl?.startsWith('https://')&&source.licence&&source.textReuse==='original_editorial_synthesis')
        textCredits.push({kind:'cai_organization',slug:e.slug,name:e.displayName||e.name,
          entityUrl:'/sezioni-cai/'+encodeURIComponent(e.slug)+'/',
          sourceUrl:source.sourceUrl,author:source.author||'Redazione Cima Becco',
          licence:source.licence,sourceId:e.organizationId,sourceUpdatedAt:null});
    }
  }
  // People are G1 linked entities, not yet indexable Person dossier pages.
  // Central credits link back to the credits register until a verified public
  // /persone/<slug>/ page is actually implemented.
  const mountaineerIds=new Set(selectPublicMountaineers(people).map(p=>p.qid));
  for(const person of people){
    if(!/^Q[1-9][0-9]*$/.test(String(person?.qid||'')))continue;
    for(const m of person.media||[]){
      if(m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&m.author&&m.licence&&m.sourceUrl)
        add('person',person.qid,person.name,m.sourceUrl,m.author,m.licence,m.url);
    }
    for(const source of person.textSources||[]){
      if(source.text&&source.sourceId&&source.sourceUrl?.startsWith('https://')&&source.licence){
        textCredits.push({kind:'person',slug:person.qid,name:person.name,
          entityUrl:mountaineerIds.has(person.qid)?personPermalink(person.name,person.qid)||'/fonti-e-crediti/':'/fonti-e-crediti/',
          sourceUrl:source.sourceUrl,author:source.author||'Contributori di Wikipedia',
          licence:source.licence,sourceId:source.sourceId,
          sourceUpdatedAt:source.sourceUpdatedAt||null});
      }
    }
  }
  // Published G2 summit dossiers: photos and CC BY-SA excerpts are credited
  // in the central register, never repeated as text overlays on each SEO page.
  for(const e of summits) {
    if(e?.kind==='summit'&&e.quality?.gate==='G1'&&e.sourceIds?.camptocamp&&e.id==='c2c:waypoint:'+e.sourceIds.camptocamp){
      const id=e.sourceIds.camptocamp;
      if(!/^[1-9]\d*$/.test(id)||!e.slugAliases?.includes('c2c-'+id))throw Error('Invalid C2C summit attribution');
      textCredits.push({kind:'summit',slug:e.slug,name:e.name,entityUrl:'/cime/'+e.slug+'/',sourceId:e.id,sourceUrl:'https://www.camptocamp.org/waypoints/history/'+id+'/it',author:'Contributori di Camptocamp',licence:'CC BY-SA 3.0',sourceUpdatedAt:null,originalUrl:'https://www.camptocamp.org/waypoints/'+id,licenceUrl:'https://creativecommons.org/licenses/by-sa/3.0/',adaptation:'Dati geografici rielaborati in italiano'});
      continue;
    }
    if(e?.kind!=='summit'||e?.quality?.gate!=='G2'||!e.quality.seoIndexable||!e.slug)continue;
    for(const m of e.media||[]) {
      if(m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&m.author&&m.licence&&m.sourceUrl)
        add('summit',e.slug,e.name,m.sourceUrl,m.author,m.licence,m.url);
    }
    for(const source of e.textSources||[]) {
      if(source.text&&source.sourceId&&source.sourceUrl?.startsWith('https://')&&source.licence)
        textCredits.push({kind:'summit',slug:e.slug,name:e.name,
          entityUrl:'/cime/'+encodeURIComponent(e.slug)+'/',
          sourceUrl:source.sourceUrl,author:'Contributori di Wikipedia',
          licence:source.licence,sourceId:source.sourceId,
          sourceUpdatedAt:source.sourceUpdatedAt||null});
    }
  }
  // Nature passes use the same media/text provenance register as the other
  // atlas entities. No repeated author/license overlay on each pass dossier.
  for(const e of naturalPasses) {
    if(e?.kind!=='natural_feature' ||
       !['mountain_pass','saddle'].includes(e.subtype) ||
       e?.quality?.gate!=='G2' || e.quality.seoIndexable!==true || !e.slug)continue;
    for(const m of e.media||[]){
      if(m.kind==='photo' && m.subjectVerified && m.reuseAllowed &&
         m.author && m.licence && m.sourceUrl && m.url)
        add('natural_pass',e.slug,e.name,m.sourceUrl,m.author,m.licence,m.url);
    }
    for(const textSource of e.textSources||[]){
      if(textSource.text && textSource.sourceId &&
         textSource.sourceUrl?.startsWith('https://') && textSource.licence)
        textCredits.push({kind:'natural_pass',slug:e.slug,name:e.name,
          entityUrl:'/passi/'+encodeURIComponent(e.slug)+'/',
          sourceUrl:textSource.sourceUrl,author:'Contributori di Wikipedia',
          licence:textSource.licence,sourceId:textSource.sourceId,
          sourceUpdatedAt:textSource.sourceUpdatedAt||null});
    }
  }
  // Lakes G2 retain each image and encyclopedia source on the canonical
  // entity; only this derived central register renders author and licence.
  for(const e of naturalLakes){
    if(e?.kind!=='natural_feature' ||
       !['lake','reservoir'].includes(e.subtype) ||
       e?.quality?.gate!=='G2' || e.quality.seoIndexable!==true || !e.slug)continue;
    for(const m of e.media||[]){
      if(m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&
         m.author&&m.licence&&m.sourceUrl&&m.url)
        add('natural_lake',e.slug,e.name,m.sourceUrl,m.author,m.licence,m.url);
    }
    for(const t of e.textSources||[]){
      if(t.text&&t.sourceId&&t.licence&&t.sourceUrl?.startsWith('https://'))
        textCredits.push({kind:'natural_lake',slug:e.slug,name:e.name,
          entityUrl:'/laghi/'+encodeURIComponent(e.slug)+'/',
          sourceUrl:t.sourceUrl,author:'Contributori di Wikipedia',licence:t.licence,
          sourceId:t.sourceId,sourceUpdatedAt:t.sourceUpdatedAt||null});
    }
  }
  // G1 lake pages have no new accordion. The existing central register
  // derives attribution from verified P18 photo / itwiki QID fields.
  for(const e of lakePointsG1){
    if(e?.quality?.gate!=='G1'||e.quality.seoIndexable!==false||
       e.sourceIds?.wikidataVerifiedBy!=='P1566+P625'||!e.slug)continue;
    for(const m of e.media||[]){
      if(m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&
         m.author&&m.licence&&m.sourceUrl&&m.url&&
         m.sourceId==='wikidata:'+e.sourceIds.wikidata+':P18')
        add('natural_lake_g1',e.slug,e.name,m.sourceUrl,m.author,m.licence,m.url);
    }
    for(const t of e.textSources||[]){
      if(t.text&&t.sourceId?.startsWith('wikipedia:it:')&&t.licence&&
         t.sourceUrl?.startsWith('https://it.wikipedia.org/'))
        textCredits.push({kind:'natural_lake_g1',slug:e.slug,name:e.name,
          entityUrl:'/laghi/identificati/'+encodeURIComponent(e.slug)+'/',
          sourceUrl:t.sourceUrl,author:'Contributori di Wikipedia',
          licence:t.licence,sourceId:t.sourceId,
          sourceUpdatedAt:t.sourceUpdatedAt||null});
    }
  }
  for(const gym of gyms) {
    for(const kind of ['photo','logo'])
      for(const m of selectGymMedia(gym.media,gym.slug,kind))
        add('gym',gym.slug,gym.name,m.source,m.author,m.license,m.url,
          {licenceUrl:m.licenseUrl,changes:m.changes,caption:m.caption});
  }
  for(const r of routes) {
    if(!r?.slug)continue;
    for(const photo of r.photos||[])
      add('route',r.slug,r.name,photo.sourceUrl,photo.author||'Archivio della fonte',
          photo.license,photo.url);
  }
  // Every displayed climbing topo file is credited against its verified G1 route.
  // The exact Commons file license/author is stored in the approval manifest.
  for(const photo of climbingTopos?.photos||[]){
    const media=photo.media;
    if(!media||!photo.commonsFile)continue;
    for(const route of photo.routes||[])
      add('climbing_topo',route.curatedRouteId,route.name||route.curatedRouteId,
        media.sourcePageUrl,media.author,media.license,
        'https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(photo.commonsFile.replace(/ /g,'_'))+'?width=1440');
  }
  for(const [slug,photo] of Object.entries(peakPhotos||{})) {
    if(Array.isArray(photo) && photo.length>=4)
      add('peak',slug,slug,photo[1],photo[2],photo[3],photo[0]);
  }
  records.sort((a,b)=>a.kind.localeCompare(b.kind)||
    a.name.localeCompare(b.name,'it')||a.sourceUrl.localeCompare(b.sourceUrl));
  return {
    schemaVersion:'1.0',generatedAt,
    centralPage:'/fonti-e-crediti/',
    provenancePolicy:'Source IDs, URLs, licences and authors remain within facts and media objects',
    providers:SOURCE_PROVIDERS,
    photoCredits:records,
    textCredits,
    counts:{
      total:records.length,
      textTotal:textCredits.length,
      byType:Object.fromEntries([...new Set(records.map(x=>x.kind))].sort().map(k=>
        [k,records.filter(x=>x.kind===k).length])),
    },
  };
}
