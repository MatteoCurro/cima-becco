/** SSR-static G2 ferrata dossiers; the React page hydrates through the SAME SPA shell. */
export function renderFerrataSeo({release,page,escape,crumbs,breadcrumbLd,site,editorialDescription=()=>null}) {
  const list=release?.entities;
  if(!release || release.schemaVersion!=='1.0' ||
      release.releaseChannel!=='FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1' ||
      release.isPublished!==true || !Array.isArray(list)){
    throw new Error('Ferrata SEO gate: no verified G2 release');
  }
  const safeStr=(v)=>typeof v==='string'?v:'';
  const sourceUrl=(entry)=>safeStr(entry.sources?.[0]?.url);
  const providerSource=(url)=> {
    const vg=/^https:\/\/www\.valgardena\.it\/it\/outdoor\/base\/outdoor\/[a-z0-9-]+\/([1-9][0-9]*)\/$/.exec(url);
    if(vg)return {id:vg[1],key:'valGardenaOutdoor',sourceKey:'valgardena:outdoor:'+vg[1]};
    const tr=/^https:\/\/www\.visittrentino\.info\/it\/guida\/tour\/[a-z0-9-]+_tour_([1-9][0-9]*)$/.exec(url);
    if(tr)return {id:tr[1],key:'visitTrentinoTour',sourceKey:'visittrentino:tour:'+tr[1]};
    return null;
  };
  const grade=(entry)=>entry.technicalDifficulty?.originalValue;
  const numeric=(entry,key)=>Number(entry.reportedWholeTour?.[key]?.value);
  const units=(entry,key)=>safeStr(entry.reportedWholeTour?.[key]?.unit);
  const fmt=(v,decimals=0)=>Number(v).toLocaleString('it-IT',{maximumFractionDigits:decimals});
  const minuteText=(total)=>Math.floor(total/60)+' h '+String(total%60).padStart(2,'0')+' min';
  const allSlugs=new Set(), allSourceIds=new Set();
  const valid=[];
  for(const entry of list){
    if(entry?.quality?.gate!=='G2'||entry.quality.seoIndexable!==true ||
      entry.quality.reviewRequired!==false ||
      entry.quality.identityGatePassed!=='G1' ||
      entry.quality.officialDocumentIdentityVerified!==true ||
      entry.quality.technicalGradeSourceVerified!==true ||
      entry.quality.technicalRouteGeometryVerified!==false||
      entry.quality.osmCrosswalkVerified!==false||
      entry.quality.operationalStatusVerified!==false||
      entry.quality.safetyVerified!==false||
      entry.quality.routingAllowed!==false)continue;
    const url=sourceUrl(entry);
    const provider=providerSource(url);
    const id=provider?.id||'';
    if(!provider||!/^[1-9][0-9]*$/.test(id)||
      entry.sourceIds?.[provider.key]!==id||
      (provider.key==='visitTrentinoTour' && entry.sourceIds?.valGardenaOutdoor!==undefined)||
      (provider.key==='valGardenaOutdoor' && entry.sourceIds?.visitTrentinoTour!==undefined)||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug||'')||
      !entry.id?.startsWith('cb-ferrata-')||!entry.name||!entry.description||
      !entry.approachDescription||!entry.returnDescription||
      !entry.planning||!entry.shortSummary||
      !/^[A-F](?:\/[A-F])?$/.test(grade(entry)||'') ||
      (grade(entry)?.includes('/') &&
       grade(entry).charCodeAt(2)!==grade(entry).charCodeAt(0)+1) ||
      !((entry.technicalDifficulty?.sourceGradeVerbatim||'')===grade(entry) ||
        (entry.technicalDifficulty?.sourceGradeVerbatim?.startsWith(grade(entry)+' ') &&
        /^[A-F](?:\/[A-F])? T[1-6]$/.test(entry.technicalDifficulty.sourceGradeVerbatim)))||
      entry.geo?.point?.role!=='official_route_reference_not_ferrata_entry'||
      entry.geo?.ferrataGeometry!==null||
      !entry.textSources?.some(s=>s.sourceUrl===url)||
      !entry.sources?.some(s=>s.id===provider?.sourceKey)||
      !Number.isFinite(entry.geo?.point?.lat)||!Number.isFinite(entry.geo?.point?.lng)||
      ["distanceKm","durationMin","gainM","lossM","highestM","lowestM"].some(key=>
        !Number.isFinite(numeric(entry,key))||numeric(entry,key)<=0 ||
        !units(entry,key) || entry.reportedWholeTour?.[key]?.sourceUrl!==url)){
      throw new Error('Ferrata SEO has invalid G2 dossier '+String(entry?.slug));
    }
    if(allSlugs.has(entry.slug)||allSourceIds.has(provider.sourceKey))
      throw new Error('Ferrata SEO collision, slug or source id: '+entry.slug);
    allSlugs.add(entry.slug);allSourceIds.add(provider.sourceKey);
    valid.push(entry);
  }
  if(valid.length !== list.length || !valid.length)
    throw new Error('Ferrata SEO refuses mixed G0/G1 or empty G2 release');
  if(release.counts?.informativeG2Published!==valid.length)
    throw new Error('Ferrata SEO release counts inconsistent');
  valid.sort((a,b)=>a.name.localeCompare(b.name,'it'));
  const listUrl=site+'/ferrate/';
  page({
    path:'ferrate/',
    title:'Vie ferrate documentate: difficoltà, accessi e percorsi | Cima Becco',
    description:'Vie ferrate nelle Dolomiti e nel Trentino con schede documentate, grado originale, avvicinamento e rientro da fonti locali.',
    jsonLd:{'@context':'https://schema.org','@graph':[
      {'@type':'CollectionPage',name:'Vie ferrate documentate · Cima Becco',url:listUrl},
      breadcrumbLd([['Ferrate',listUrl]]),
    ]},
    body:crumbs([['Ferrate']])+
      '<h1>Vie ferrate documentate</h1>'+
      '<p class="cima-seo-lead">Dossier informativi fondati su schede ufficiali identificabili, con difficoltà tecnica nella scala della fonte e metriche riferite al giro completo, mai al solo cavo.</p>'+
      '<ul class="list">'+valid.map(e=>
        '<li><a href="'+site+'/ferrate/'+e.slug+'/">'+escape(e.name)+'</a> · grado '+escape(grade(e))+
        ' · giro completo '+escape(fmt(numeric(e,'distanceKm'),1))+' km, +'+escape(fmt(numeric(e,'gainM')))+' m</li>'
      ).join('')+'</ul>',
  });
  for(const e of valid){
    const url=site+'/ferrate/'+e.slug+'/';
    const official=sourceUrl(e);
    const approvedDescription=editorialDescription(e.id)?.trim()||null;
    const paragraphs=approvedDescription?.split(/\r?\n\s*\r?\n/).map(x=>x.trim()).filter(Boolean)??[];
    page({
      atlas:{kind:'ferrata',id:e.id,name:e.name,territory:e.locationLabel},
      path:'ferrate/'+e.slug+'/',
      title:e.name+' · Grado, accesso e rientro | Cima Becco',
      description:approvedDescription||safeStr(e.shortSummary).slice(0,230),
      seo:{kind:'ferrata',name:e.name,approvedDescription,grade:grade(e),distance:numeric(e,'distanceKm')*1000,gain:numeric(e,'gainM'),point:{lat:e.geo.point.lat,lng:e.geo.point.lng},pointRole:'riferimento del giro completo, non attacco della ferrata'},
      noindex:false,
      jsonLd:{'@context':'https://schema.org','@graph':[
        {'@type':'WebPage',name:e.name,url,description:approvedDescription||e.shortSummary,inLanguage:'it',
          isAccessibleForFree:true,dateModified:e.checkedAt,
          citation:official},
        breadcrumbLd([['Ferrate',listUrl],[e.name,url]]),
      ]},
      body:crumbs([['Ferrate',listUrl],[e.name]])+
        '<article class="cima-seo-trail">'+
          '<div class="cima-seo-eyebrow">VIA FERRATA · DOSSIER INFORMATIVO G2 · '+escape(e.locationLabel)+'</div>'+
          '<h1>'+escape(e.name)+'</h1>'+
          '<p class="cima-seo-lead">'+escape(paragraphs[0]||e.shortSummary)+'</p>'+
          (approvedDescription?paragraphs.slice(1).map(text=>'<p>'+escape(text)+'</p>').join(''):'<p>'+escape(e.description)+'</p>')+
          '<div class="cima-seo-tags"><span>GRADO '+escape(grade(e))+'</span><span>'+escape(e.technicalDifficulty.originalScale)+'</span></div>'+
          '<dl class="cima-seo-details">'+[
            ['Difficoltà ferrata · grado originale',grade(e)+' · '+e.technicalDifficulty.sourceLabel],
            ...(e.technicalDifficulty.sourceGradeVerbatim!==grade(e)
              ?[['Altra classificazione della fonte',e.technicalDifficulty.sourceGradeVerbatim.split(' ').at(-1)+' · scala distinta']]:[]),
            ['Distanza giro',fmt(numeric(e,'distanceKm'),1)+' km'],
            ['Durata giro',minuteText(numeric(e,'durationMin'))],
            ['Salita giro',fmt(numeric(e,'gainM'))+' m'],
            ['Discesa giro',fmt(numeric(e,'lossM'))+' m'],
            ['Quota massima riportata',fmt(numeric(e,'highestM'))+' m'],
            ['Sviluppo tecnico', 'Non acquisito separatamente'],
            ['Punto geografico','Riferimento della scheda ufficiale, non attacco tecnico'],
          ].map(([label,val])=>'<div><dt>'+escape(label)+'</dt><dd>'+escape(val)+'</dd></div>').join('')+'</dl>'+
          '<section class="cima-seo-body">'+
            (approvedDescription?'':'<h2>Avvicinamento documentato</h2><p>'+escape(e.approachDescription)+'</p>'+
            '<h2>Discesa e rientro</h2><p>'+escape(e.returnDescription)+'</p>')+
            '<h2>Preparazione e condizioni</h2><p>'+escape(e.planning)+'</p>'+
            '<h2>Luoghi citati nella guida</h2><ul class="list">'+e.sourceNamedPlaces.map(p=>
              '<li>'+escape(p.name)+' · '+escape(p.role.replaceAll('_',' '))+'</li>').join('')+'</ul>'+
          '</section>'+
          ((e.documentedAlternativeTours||[]).length?
           '<section class="cima-seo-body"><h2>Altri giri ufficiali per la stessa ferrata</h2>'+
             '<ul class="list">'+e.documentedAlternativeTours.map(t=>
                '<li><a href="'+escape(t.sourceUrl)+'" target="_blank" rel="noopener noreferrer">'+
                'Fonte del giro alternativo '+escape(t.sourceTourId)+'</a></li>').join('')+'</ul>'+
            '</section>':'')+
          '<div class="cima-seo-actions"><a class="cta" href="'+site+'/fonti-e-crediti/">Fonti e crediti</a>'+
            '<a class="cima-seo-secondary" href="'+listUrl+'">Altre ferrate</a></div>'+
        '</article>',
    });
  }
  return {count:valid.length,slugs:valid.map(e=>e.slug)};
}
