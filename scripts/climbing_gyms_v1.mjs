import { readFileSync } from 'node:fs';
import { selectGymMedia, validGymMedia } from '../src/lib/gymMedia.mjs';

const LABELS = { climbing: 'Arrampicata', boulder: 'Boulder', lead: 'Lead', 'top-rope': 'Top rope', speed: 'Speed' };
const DAY_LABELS = { mon:'Lunedì', tue:'Martedì', wed:'Mercoledì', thu:'Giovedì', fri:'Venerdì', sat:'Sabato', sun:'Domenica' };
const MONTH_LABELS = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const https = (value) => {
  if (typeof value !== 'string') return false;
  try { const url = new URL(value); return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password; }
  catch { return false; }
};

const ANNCSU_LICENSE = 'https://creativecommons.org/licenses/by/4.0/';
const ANNCSU_OPEN_DATA = 'https://www.anncsu.gov.it/it/consultazione-dellarchivio/open-data/';
const anncsuRelease = /^https:\/\/github\.com\/anncsu-open\/anncsu-viewer\/blob\/[a-f0-9]{40}\/data\/rilasci\/(\d{4}-\d{2}-\d{2})\/\1\.json$/;

function validPosition(p) {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng) ||
    p.lat < 35 || p.lat > 48 || p.lng < 6 || p.lng > 19) return false;
  if (p.provider === 'anncsu') {
    // Church/school/complex civic access can differ from the actual gym entrance.
    return p.precision === 'address' && p.license === 'CC BY 4.0' &&
      typeof p.release === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.release) &&
      typeof p.source === 'string' && anncsuRelease.exec(p.source)?.[1] === p.release &&
      typeof p.accessId === 'string' && /^[1-9]\d{0,14}$/.test(p.accessId) &&
      Number.isInteger(p.surveyMethod) && p.surveyMethod >= 1 && p.surveyMethod <= 5;
  }
  return (p.provider === undefined || p.provider === 'osm') && p.license === 'ODbL' &&
    /^https:\/\/www\.openstreetmap\.org\/(?:node|way|relation)\/\d+$/.test(p.source);
}

export function gymPositionCredit(p) {
  if (!p) return '';
  if (p.provider === 'anncsu') return '<p>Posizione del civico: <a href="' + ANNCSU_OPEN_DATA +
    '">ANNCSU (Agenzia delle Entrate / Istat)</a> · <a href="' + ANNCSU_LICENSE + '">CC BY 4.0</a>.</p>';
  return '<p>Posizione: © <a href="https://www.openstreetmap.org/copyright">contributori OpenStreetMap</a>.</p>';
}

const PRICE_TYPES = new Set(['single','reduced','student','child','family','multi-entry','subscription','first-visit']);
const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
function validAdmissionPrices(prices, sources) {
  if (!prices || prices.currency !== 'EUR' || !/^\d{4}-\d{2}-\d{2}$/.test(prices.checkedOn) ||
      !https(prices.source) || !sources.includes(prices.source) || !Array.isArray(prices.options) || !prices.options.length) return false;
  const checked = new Date(prices.checkedOn);
  if (!Number.isFinite(checked.valueOf()) || checked.toISOString().slice(0,10) !== prices.checkedOn) return false;
  const seen = new Set();
  return prices.options.every(option => {
    if (!option || !PRICE_TYPES.has(option.type) || !text(option.label) || option.label.length > 120 ||
        !Number.isSafeInteger(option.amountCents) || option.amountCents < 0 ||
        (option.notes !== undefined && (!text(option.notes) || option.notes.length > 400))) return false;
    const label = option.label.trim().toLocaleLowerCase('it-IT');
    if (seen.has(label)) return false;
    seen.add(label);
    return true;
  });
}
function gymMediaHtml(media, alt, label, escape) {
  if (!media) return '';
  return '<figure><img src="'+escape(media.url)+'" alt="'+escape(alt)+'" loading="lazy"><figcaption>'+
    (label ? escape(label)+' · ' : '')+
    (media.caption ? escape(media.caption)+' · ' : '')+
    '<a href="'+escape(media.source)+'">'+escape(media.author)+'</a> · <a href="'+escape(media.licenseUrl)+'">'+
    escape(media.license)+'</a>'+(media.changes ? ' · '+escape(media.changes) : '')+'</figcaption></figure>';
}

function validOpeningHours(schedule, sources) {
  if (!schedule || schedule.timezone !== 'Europe/Rome' || !/^\d{4}-\d{2}-\d{2}$/.test(schedule.checkedOn) ||
    !https(schedule.source) || !sources.includes(schedule.source) || !Array.isArray(schedule.week) || !schedule.week.length)
    return false;
  const clock = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  const seen = new Set();
  for (const row of schedule.week) {
    if (!row || !Object.hasOwn(DAY_LABELS,row.day) || seen.has(row.day) || !Array.isArray(row.intervals)) return false;
    seen.add(row.day);
    if (row.season !== undefined && (!Array.isArray(row.season) || row.season.length !== 2 ||
      !row.season.every(m=>Number.isInteger(m)&&m>=1&&m<=12))) return false;
    let lastClose = '';
    for (const period of row.intervals) {
      if (!period || !clock(period.opens) || !clock(period.closes) || period.opens >= period.closes || period.opens < lastClose) return false;
      lastClose = period.closes;
    }
  }
  return true;
}

export function verifyClimbingGyms(value) {
  if (value?.coverage !== 'pilot_incomplete' || !Array.isArray(value.gyms) || value.gyms.length === 0)
    throw Error('Palestre: catalogo pilota assente o non valido');
  const ids = new Set(), slugs = new Set();
  for (const e of value.gyms) {
    const invalid = (reason) => { throw Error('Palestre ' + e?.slug + ': ' + reason); };
    if (!e || !/^it-gym-\d+$/.test(e.id) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.slug) || ids.has(e.id) || slugs.has(e.slug))
      invalid('ID/slug mancante o duplicato');
    ids.add(e.id); slugs.add(e.slug);
    if (![e.name,e.city,e.region,e.address,e.description].every(text) || !/^\d{4}-\d{2}-\d{2}$/.test(e.verifiedOn) ||
      !Array.isArray(e.sources) || !e.sources.length || !e.sources.every(https) ||
      !Array.isArray(e.disciplines) || !e.disciplines.length || !e.disciplines.every(k => Object.hasOwn(LABELS,k)))
      invalid('identità, discipline o fonti non valide');
    if (e.aliases !== undefined && (!Array.isArray(e.aliases) || !e.aliases.length || !e.aliases.every(a=>text(a)&&a.length<=160)))
      invalid('alias non valido');
    if ((e.phone !== null && !/^\+\d{7,15}$/.test(e.phone)) ||
      (e.email !== null && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(e.email)))
      invalid('recapito non valido');
    if (e.openingHours !== undefined && !validOpeningHours(e.openingHours,e.sources))
      invalid('orari pubblici non validi o senza fonte');
    if (e.admissionPrices !== undefined && !validAdmissionPrices(e.admissionPrices,e.sources))
      invalid('tariffe non valide o senza fonte ufficiale');
    const p = e.position;
    if (p !== null && !validPosition(p)) invalid('posizione senza fonte cartografica verificabile');
    const h = e.height;
    if (h !== null && (!h || !Number.isFinite(h.metres) || h.metres <= 0 ||
      !['wall','tower','boulder'].includes(h.kind) || !e.sources.includes(h.source)))
      invalid('altezza senza unità, tipo o fonte');
    if (!Array.isArray(e.media) || e.media.some(m => !validGymMedia(m, e.slug)))
      invalid('media senza prova di corrispondenza e riuso');
  }
  return value.gyms;
}

export function writeClimbingGymPages({file,site,page,escape,crumbs,dynamicGallery=false,editorialDescription=()=>null}) {
  const gyms = verifyClimbingGyms(JSON.parse(readFileSync(file,'utf8'))).sort((a,b) => a.name.localeCompare(b.name,'it'));
  const index = site + '/palestre/';
  page({
    path:'palestre/', title:'Palestre di arrampicata e boulder · Cima Becco',
    description:'Cerca le palestre di arrampicata indoor e boulder in Italia per città e disciplina. Le schede raccolgono indirizzi, contatti e orari quando disponibili.',
    noindex:true, jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:'Palestre di arrampicata e boulder',url:index},
    body:crumbs([['Palestre',null]]) + '<h1>Palestre di arrampicata e boulder</h1><p>Repertorio in ampliamento.</p>' +
      '<ul class="list">'+gyms.map(e=>'<li><a href="'+index+e.slug+'/">'+escape(e.name)+'</a> · '+escape(e.city)+'</li>').join('')+'</ul>',
  });
  for (const e of gyms) {
    const approvedDescription=editorialDescription(e.id);
    const description=approvedDescription||e.description;
    const [photo,...gallery] = dynamicGallery ? [] : selectGymMedia(e.media, e.slug, 'photo');
    const [logo] = selectGymMedia(e.media, e.slug, 'logo');
    const galleryHtml=gallery.length ? '<h2>Galleria fotografica</h2>' + gallery.map((item, index)=>
      gymMediaHtml(item, item.caption || ('Foto '+(index+2)+' di '+e.name), '', escape)).join('') : '';
    const hours=e.openingHours;
    const prices=e.admissionPrices;
    const priceHtml=prices ? '<h2>Ingressi e prezzi</h2><ul class="list">'+prices.options.map(option =>
      '<li>'+escape(option.label)+': '+escape(eur.format(option.amountCents/100))+(option.notes?' · '+escape(option.notes):'')+'</li>').join('')+
      '</ul><p>Verificati il <time datetime="'+escape(prices.checkedOn)+'">'+escape(prices.checkedOn.split('-').reverse().join('/'))+'</time> · <a href="'+escape(prices.source)+'">Tariffe ufficiali</a></p>' : '';
    const openingHtml=hours?'<h2>Orari di apertura</h2><ul class="list">'+hours.week.map(row=>
      '<li>'+DAY_LABELS[row.day]+(row.season?' ('+MONTH_LABELS[row.season[0]-1]+'–'+MONTH_LABELS[row.season[1]-1]+')':'')+
      ': '+(row.intervals.length?row.intervals.map(period=>period.opens+'–'+period.closes).join(' · '):'Chiuso')+'</li>').join('')+
      '</ul><p>Orario locale. Per festività, corsi e primo accesso, consulta il gestore.</p>':'';

    page({
      atlas:{kind:'gym',id:e.id,name:e.name,territory:[e.city,e.region]},
      path:'palestre/'+e.slug+'/', title:e.name+' · '+e.city+' · Cima Becco',
      description:description.slice(0,285), seo:{kind:'gym',name:e.name,city:e.city,disciplines:e.disciplines,hours,prices,email:e.email,approvedDescription,specificDescription:description}, noindex:true, image:photo ? new URL(photo.url,site).href : null, // On promotion only, OG is neutral and gallery is runtime-controlled.
      jsonLd:{'@context':'https://schema.org','@type':'SportsActivityLocation',name:e.name,description,
        url:index+e.slug+'/',sameAs:e.sources[0],
        address:{'@type':'PostalAddress',streetAddress:e.address,addressLocality:e.city,addressRegion:e.region,addressCountry:'IT'},
        ...(e.phone?{telephone:e.phone}:{}),
        ...(e.position && e.position.provider !== 'anncsu'?{geo:{'@type':'GeoCoordinates',latitude:e.position.lat,longitude:e.position.lng}}:{})},
      body:crumbs([['Palestre',index],[e.name,null]])+'<h1>'+escape(e.name)+'</h1>'+
        gymMediaHtml(logo,'Logo di '+e.name,'Logo',escape)+
        gymMediaHtml(photo,e.name,'',escape)+
        '<p class="cima-seo-lead">'+escape(description)+'</p><p>'+escape(e.address)+'</p><p>'+
        escape(e.disciplines.map(k => LABELS[k]).join(' · '))+'</p>'+
        '<p><a href="'+escape(e.sources[0])+'" rel="noopener noreferrer">Sito ufficiale</a></p>'+
        openingHtml+priceHtml+galleryHtml+
        gymPositionCredit(e.position),
    });
  }
}
