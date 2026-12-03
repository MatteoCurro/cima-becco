import { readFileSync } from 'node:fs';

const LABELS = { climbing: 'Arrampicata', boulder: 'Boulder', lead: 'Lead', 'top-rope': 'Top rope', speed: 'Speed' };
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const https = (value) => {
  if (typeof value !== 'string') return false;
  try { const url = new URL(value); return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password; }
  catch { return false; }
};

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
    if ((e.phone !== null && !/^\+\d{7,15}$/.test(e.phone)) ||
      (e.email !== null && !/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(e.email)))
      invalid('recapito non valido');
    const p = e.position;
    if (p !== null && (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng) ||
      p.lat < 35 || p.lat > 48 || p.lng < 6 || p.lng > 19 ||
      !/^https:\/\/www\.openstreetmap\.org\/(?:node|way|relation)\/\d+$/.test(p.source) || p.license !== 'ODbL'))
      invalid('posizione senza fonte cartografica verificabile');
    const h = e.height;
    if (h !== null && (!h || !Number.isFinite(h.metres) || h.metres <= 0 ||
      !['wall','tower','boulder'].includes(h.kind) || !e.sources.includes(h.source)))
      invalid('altezza senza unità, tipo o fonte');
    if (!Array.isArray(e.media) || e.media.some(m => !m || !['photo','logo'].includes(m.kind) ||
      !m.subjectVerified || !m.reuseAllowed || !https(m.url) || !https(m.source) || !https(m.licenseUrl) || !text(m.author) || !text(m.license)))
      invalid('media senza prova di corrispondenza e riuso');
  }
  return value.gyms;
}

export function writeClimbingGymPages({file,site,page,escape,crumbs}) {
  const gyms = verifyClimbingGyms(JSON.parse(readFileSync(file,'utf8'))).sort((a,b) => a.name.localeCompare(b.name,'it'));
  const index = site + '/palestre/';
  page({
    path:'palestre/', title:'Palestre di arrampicata e boulder · Cima Becco',
    description:'Repertorio in ampliamento delle palestre italiane di arrampicata e boulder.',
    noindex:true, jsonLd:{'@context':'https://schema.org','@type':'CollectionPage',name:'Palestre di arrampicata e boulder',url:index},
    body:crumbs([['Palestre',null]]) + '<h1>Palestre di arrampicata e boulder</h1><p>Repertorio in ampliamento.</p>' +
      '<ul class="list">'+gyms.map(e=>'<li><a href="'+index+e.slug+'/">'+escape(e.name)+'</a> · '+escape(e.city)+'</li>').join('')+'</ul>',
  });
  for (const e of gyms) {
    const photo=e.media.find(m=>m.kind==='photo');
    page({
      path:'palestre/'+e.slug+'/', title:e.name+' · '+e.city+' · Cima Becco',
      description:e.description, noindex:true, image:photo?.url ?? null,
      jsonLd:{'@context':'https://schema.org','@type':'SportsActivityLocation',name:e.name,
        url:index+e.slug+'/',sameAs:e.sources[0],
        address:{'@type':'PostalAddress',streetAddress:e.address,addressLocality:e.city,addressRegion:e.region,addressCountry:'IT'},
        ...(e.phone?{telephone:e.phone}:{}),
        ...(e.position?{geo:{'@type':'GeoCoordinates',latitude:e.position.lat,longitude:e.position.lng}}:{})},
      body:crumbs([['Palestre',index],[e.name,null]])+'<h1>'+escape(e.name)+'</h1>'+
        (photo?'<figure><img src="'+escape(photo.url)+'" alt="'+escape(e.name)+'" loading="lazy"><figcaption>'+
          (photo.caption?escape(photo.caption)+' · ':'')+'<a href="'+escape(photo.source)+'">'+escape(photo.author)+
          '</a> · <a href="'+escape(photo.licenseUrl)+'">'+escape(photo.license)+'</a></figcaption></figure>':'')+
        '<p>'+escape(e.description)+'</p><p>'+escape(e.address)+'</p><p>'+
        escape(e.disciplines.map(k => LABELS[k]).join(' · '))+'</p>'+
        '<p><a href="'+escape(e.sources[0])+'" rel="noopener noreferrer">Fonte ufficiale</a></p>'+
        (e.position?'<p>Posizione: © <a href="https://www.openstreetmap.org/copyright">contributori OpenStreetMap</a>.</p>':''),
    });
  }
}
