/** Render only corroborated VieFerrate G2 documents, never raw source G0. */
export function renderReviewedVieFerrateSeo({release,knownSlugs,page,escape,crumbs,breadcrumbLd,site,editorialDescription=()=>null}){
  if(!release||release.schemaVersion!=='1.0'||
    release.releaseChannel!=='FERRATA_VIEFERRATE_REVIEWED_G2_V1'||
    !Array.isArray(release.entities)||
    release.counts?.totalVieFerrateSources!==249||
    release.counts?.informativeG2Published!==release.entities.length||
    release.isPublished!==(release.entities.length>0))
    throw Error('Invalid VieFerrate G2 editorial release; SEO refused');
  const seen=new Set(), ids=new Set();
  for(const x of release.entities){
    const geo=x?.geo||{}, editorial=x?.editorial||{}, evidence=x?.identityEvidence;
    const src=x?.sourceUrl||'';
    let independent=false,urls=[];
    if(Array.isArray(evidence)){
      urls=evidence.map(z=>z?.url).filter(z=>typeof z==='string');
      independent=urls.some(z=>{try{return !['www.vieferrate.it','vieferrate.it'].includes(new URL(z).hostname)}catch{return false}});
    }
    if(x?.status!=='published'||!['ferrata','equipped_trail'].includes(x.kind)||x?.qualityGate!=='G2'||x?.seoIndexable!==true||
      x?.routingAllowed!==false||!x?.checkedAt||
      !/^vieferrate:article:[0-9a-f]{20}$/.test(x.sourceId||'')||
      !/^https:\/\/www\.vieferrate\.it\/pag-relazioni\/[a-z0-9/-]+\.html$/i.test(src)||
      !/^cb-ferrata-/.test(x.canonicalId||'')||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.slug||'')||
      !x.name||x.name.length<4||!Array.isArray(evidence)||
      new Set(urls).size<2||!independent||!urls.includes(src)||!urls.includes(geo.sourceUrl)||
      !['ferrata_reference','ferrata_entry','ferrata_exit','technical_waypoint'].includes(geo.role)||
      !['reported','crosschecked'].includes(geo.method)||
      !Number.isFinite(geo.lat)||!Number.isFinite(geo.lng)||
      geo.lat<35||geo.lat>48.5||geo.lng<6||geo.lng>20||
      !editorial.summary||editorial.summary.length<30||
      !editorial.ferrata||editorial.ferrata.length<120||
      !editorial.approach||editorial.approach.length<30||
      !editorial.return||editorial.return.length<30||
      !x.facts||x.attribution?.sourceUrl!==src||!x.attribution?.licenceNote)
      throw Error('Unverified VieFerrate editorial source; SEO refused: '+x?.sourceId);
    if(seen.has(x.slug)||knownSlugs.has(x.slug)||ids.has(x.canonicalId))
      throw Error('Duplicate G2 ferrata slug or canonical identity '+x.slug);
    seen.add(x.slug);ids.add(x.canonicalId);
    const url=site+'/ferrate/'+x.slug+'/';
    const approvedDescription=editorialDescription(x.canonicalId)?.trim()||null;
    const paragraphs=approvedDescription?.split(/\r?\n\s*\r?\n/).map(text=>text.trim()).filter(Boolean)??[];
    const graded=x.facts.originalGrade?('Grado originale '+x.facts.originalGrade+(x.facts.gradeScale?' ('+x.facts.gradeScale+')':'')):'Grado non documentato';
    const planning=x.editorial.planning?.replace('Il punto cartografico è un riferimento della via, non una traccia GPS continua.','').trim();
    const role=geo.role==='ferrata_entry'?'attacco documentato':geo.role==='ferrata_exit'?'uscita documentata':
      geo.role==='technical_waypoint'?'punto tecnico documentato':'riferimento geografico (non attacco)';
    page({
      atlas:{kind:'ferrata',id:x.canonicalId,name:x.name,aliases:[x.sourceId]},
      path:'ferrate/'+x.slug+'/',
      title:x.name+' · '+(x.kind==='equipped_trail'?'Sentiero attrezzato':'Via ferrata')+' | Cima Becco',
      description:approvedDescription||x.editorial.summary.slice(0,230),
      seo:{kind:'ferrata',name:x.name,approvedDescription,grade:x.facts.originalGrade,pointRole:role,point:{lat:geo.lat,lng:geo.lng}},
      noindex:false,
      jsonLd:{'@context':'https://schema.org','@graph':[
        {'@type':'WebPage',name:x.name,url,inLanguage:'it',
          dateModified:x.checkedAt,description:approvedDescription||x.editorial.summary,citation:src},
        breadcrumbLd([['Ferrate',site+'/ferrate/'],[x.name,url]]),
      ]},
      body:crumbs([['Ferrate',site+'/ferrate/'],[x.name]])+
        '<article class="cima-seo-trail"><div class="cima-seo-eyebrow">'+(x.kind==='equipped_trail'?'SENTIERO ATTREZZATO':'VIA FERRATA')+' · DOSSIER INFORMATIVO G2</div>'+
        '<h1>'+escape(x.name)+'</h1><p class="cima-seo-lead">'+escape(paragraphs[0]||x.editorial.summary)+'</p>'+
        '<p>'+escape(graded)+' · '+escape(role)+'</p>'+
        (approvedDescription?paragraphs.slice(1).map(text=>'<p>'+escape(text)+'</p>').join(''):
          '<h2>La ferrata</h2><p>'+escape(x.editorial.ferrata)+'</p>'+
          '<h2>Avvicinamento</h2><p>'+escape(x.editorial.approach)+'</p>'+
          '<h2>Discesa e rientro</h2><p>'+escape(x.editorial.return)+'</p>')+
        (planning?'<h2>Preparazione</h2><p>'+escape(planning)+'</p>':'')+
        '<p><a href="'+site+'/fonti-e-crediti/">Fonti e crediti</a></p></article>',
    });
  }
  return {count:seen.size};
}
