/** Physical noindex source-document pages for 26 Cortina article records.

Unlike G1/G2 ferrata entities, these are BIBLIOGRAPHIC DOCUMENT views.
No geo, no technical entrance, no schema.org Route/TouristAttraction and
no sitemap links. Source metadata are verified against the frozen real run.
*/
export function renderCortinaSourceSeo({identities,facts,page,escape,crumbs,breadcrumbLd,site}) {
  if(identities?.schemaVersion!=='1.0'||
     identities.releaseChannel!=='FERRATA_CORTINA_OFFICIAL_ARTICLE_IDENTITY_SNAPSHOT_G0_V1'||
     identities.qualityGate!=='G0'||identities.isPublished!==false||
     identities.seoIndexable!==false||identities.sourceArticleCount!==26||
     identities.sourceNamedFerrataCount!==22||
     facts?.releaseChannel!=='FERRATA_CORTINA_OFFICIAL_TOUR_FACTS_G0_V1'||
     facts.qualityGate!=='G0'||
     !Array.isArray(identities.sourceArticles)||identities.sourceArticles.length!==26||
     !Array.isArray(facts.facts)||facts.facts.length!==26)
    throw Error('Ferrata source SEO rejects invalid official G0 census');
  const sourceMap=new Map();
  for(const row of facts.facts){
    if(!Array.isArray(row)||row.length!==8||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(row[0])||
       sourceMap.has(row[0])||row.slice(1,5).some(v=>v!==null&&
         (!Number.isSafeInteger(v)||v<=0))||
       !Number.isSafeInteger(row[1])||!Number.isSafeInteger(row[4])||
       row.slice(5).some(v=>v!==null&&(typeof v!=='string'||!v.trim())))
      throw Error('Invalid original Cortina tour fact source row '+String(row?.[0]));
    sourceMap.set(row[0],row);
  }
  const originalGrades=new Set(['Ferrata facile','Ferrata intermedia','Ferrata per esperti','Sentiero attrezzato']);
  const kinds=new Set(['named_ferrata_tour_g0','equipped_trail_g0','composite_tour_g0']);
  const seen=new Set(),names=new Set();
  const safeMetric=(v,u)=>v===null?'Non disponibile':Number(v).toLocaleString('it-IT')+' '+u;
  const minutes=(v)=>Math.floor(v/60)+' h '+String(v%60).padStart(2,'0')+' min';
  const listUrl=site+'/ferrate/';
  let count=0,named=0,trail=0,composite=0;
  for(const entry of identities.sourceArticles){
    const slug=entry?.sourceId?.replace(/^cortina:article:/,'');
    const values=sourceMap.get(slug);
    const canonical='https://cortina.dolomiti.org/it/vie-ferrate/'+slug+'/';
    if(!values||!slug||!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(slug)||
       entry.sourceId!=='cortina:article:'+slug||entry.sourceUrl!==canonical||
       !entry.sourceName||entry.sourceName.length>180||names.has(entry.sourceName)||
       !kinds.has(entry.triage)||!originalGrades.has(entry.sourceCoarseDifficultyOriginal)||
       seen.has(slug)||entry.sameAsOsmVerified!==false||entry.routingAllowed!==false)
      throw Error('Ferrata source SEO rejects source or canonical identity '+String(entry?.sourceId));
    seen.add(slug);names.add(entry.sourceName);
    if(entry.triage==='named_ferrata_tour_g0')named++;
    if(entry.triage==='equipped_trail_g0')trail++;
    if(entry.triage==='composite_tour_g0')composite++;
    const [,duration,gain,loss,alt,start,end,support]=values;
    const pageUrl=site+'/ferrate/fonti/cortina/'+slug+'/';
    page({
      path:'ferrate/fonti/cortina/'+slug+'/',
      title:entry.sourceName+' · Documento fonte Cortina G0 | Cima Becco',
      description:'Scheda della fonte originale Cortina con categoria, dati del giro completo, partenza e arrivo dichiarati. Documento G0: non è una ferrata georeferenziata o un accesso verificato.',
      noindex:true,
      jsonLd:{'@context':'https://schema.org','@graph':[
        {'@type':'WebPage',name:entry.sourceName,url:pageUrl,inLanguage:'it',
          citation:canonical,isAccessibleForFree:true,
          description:'Documento di fonte G0, non un percorso tecnico o un punto sulla mappa'},
        breadcrumbLd([['Ferrate',listUrl],['Fonti Cortina',null],[entry.sourceName,pageUrl]]),
      ]},
      body:crumbs([['Ferrate',listUrl],['Fonti Cortina',listUrl],[entry.sourceName]])+
        '<article class="cima-seo-trail">'+
          '<div class="cima-seo-eyebrow">CENSIMENTO DI FONTE · G0 · NOINDEX</div>'+
          '<h1>'+escape(entry.sourceName)+'</h1>'+
          '<p class="cima-seo-lead">Record documentale presente nel catalogo ufficiale di Cortina Dolomiti. Non identifica una ferrata tecnica G2 né una traccia verificata.</p>'+
          '<div class="cima-seo-tags"><span>Categoria Cortina: '+escape(entry.sourceCoarseDifficultyOriginal)+'</span><span>Tour completo, non cavo</span></div>'+
          '<dl class="cima-seo-details">'+[
            ['Durata del tour',minutes(duration)],
            ['Dislivello positivo del tour',safeMetric(gain,'m')],
            ['Dislivello negativo del tour',safeMetric(loss,'m')],
            ['Quota riportata',safeMetric(alt,'m')],
            ['Partenza testuale del tour',start||'Non disponibile'],
            ['Arrivo testuale del tour',end||'Non disponibile'],
            ['Luoghi di appoggio citati',support||'Non disponibili'],
            ['Grado tecnico letterale A-F','Non verificato nella fonte Cortina'],
            ['Posizione dell’attacco','Non georeferenziata'],
          ].map(([label,value])=>'<div><dt>'+escape(label)+'</dt><dd>'+escape(value)+'</dd></div>').join('')+'</dl>'+
          '<p class="cima-seo-warning"><strong>Qualità del dato:</strong> le denominazioni di rifugi e luoghi sono citazioni della fonte, non attestazioni di vicinanza, raggiungibilità, apertura o continuità dei sentieri. Nessun GPX, longitudine o latitudine è ricavato da questi riferimenti testuali.</p>'+
          '<div class="cima-seo-actions"><a class="cta" href="'+escape(canonical)+'" target="_blank" rel="noopener noreferrer">Consulta la fonte Cortina</a>'+
          '<a class="cima-seo-secondary" href="'+listUrl+'">Tutte le ferrate</a></div>'+
          '<p class="cima-seo-warning">Prima di partire controlla le indicazioni ufficiali e le condizioni locali: questo documento non certifica sicurezza, apertura o stato degli ancoraggi.</p>'+
        '</article>',
    });
    count++;
  }
  if(sourceMap.size!==26||count!==26||named!==22||trail!==3||composite!==1)
    throw Error('Ferrata Cortina census SEO count drift; stop noindex page release');
  return {count,named,trail,composite,noindex:true};
}
