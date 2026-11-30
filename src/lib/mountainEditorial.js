/** Testi originali da fatti documentati. Niente random runtime, dati simulati o consigli di sicurezza. */
function hash(value) {
  let h=2166136261;
  for (const c of String(value)) { h^=c.charCodeAt(0); h=Math.imul(h,16777619); }
  return h>>>0;
}
const pick=(id,slot,options)=>options[hash(id+':'+slot)%options.length];
const naturalNumber=n=>Number(n).toLocaleString('it-IT',{maximumFractionDigits:1});
const validNumber=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const frenchGrade=(grade,scale)=>{
  if(!/^(?:french|francese|fr)$/i.test(String(scale||'')))return null;
  const m=/^([3-9])([abc])?(\+)?$/i.exec(String(grade||'').trim());
  if(!m)return null;
  const value=Number(m[1])*10+({a:0,b:3,c:6}[m[2]?.toLowerCase()]??0)+(m[3]?1:0);
  return value<60?'accessibile':value<67?'intermedio':value<73?'impegnativo':'alto';
};
const levelText={
  accessibile:['È un grado relativamente accessibile, ma l’esperienza necessaria dipende anche dalla parete e dalle protezioni.',
    'La difficoltà tecnica indicata è contenuta rispetto ai gradi più alti; non è da sola una garanzia per chi inizia.'],
  intermedio:['È una proposta per chi ha già consolidato i fondamentali e vuole progredire con gradualità.',
    'Il grado richiede una certa continuità tecnica: può interessare chi arrampica con regolarità.'],
  impegnativo:['La difficoltà dichiarata suggerisce una linea per chi cerca un progetto più esigente.',
    'È una via che può dare filo da torcere a chi sta lavorando su gradi più sostenuti.'],
  alto:['Il grado è da arrampicata avanzata e può essere un obiettivo di lungo periodo.',
    'È una linea di alta difficoltà, pensata per chi ha esperienza su gradi elevati.'],
};
export function climbingNarrative(v) {
  const name=String(v.name||'').trim();
  if(!name)return '';
  const id=v.id||name;
  const kind=v.kind||'route';
  const lines=[];
  if(kind==='route'){
    const context=v.sectorName?' nel settore '+v.sectorName:v.siteName?' presso '+v.siteName:'';
    lines.push(pick(id,'open',[
      name+' è una via di arrampicata'+context+(v.gradeReported?', di grado '+v.gradeReported:'')+'.',
      'Tra le linee'+(v.sectorName?' del settore '+v.sectorName:v.siteName?' di '+v.siteName:'')+
        ' trovi '+name+(v.gradeReported?' ('+v.gradeReported+')':'')+'.',
      'La via '+name+(context?' si trova'+context:' fa parte delle linee della zona')+
        (v.gradeReported?' e presenta il grado '+v.gradeReported:'')+'.',
    ]));
    if(validNumber(v.lengthReportedM)){
      lines.push(pick(id,'length',[
        'Si sviluppa per '+naturalNumber(v.lengthReportedM)+' metri'+
          (v.pitchesReported?' su '+naturalNumber(v.pitchesReported)+' tiri':'')+'.',
        'La lunghezza riportata è di '+naturalNumber(v.lengthReportedM)+' metri'+
          (v.pitchesReported?', distribuiti su '+naturalNumber(v.pitchesReported)+' tiri':'')+'.',
      ]));
    }else if(validNumber(v.pitchesReported)){
      lines.push('La relazione indica '+naturalNumber(v.pitchesReported)+' tiri.');
    }
    const rock=v.rockTypeReported||v.siteRock;
    if(rock)lines.push(pick(id,'rock',['Si arrampica su '+rock+'.','La roccia segnalata è '+rock+'.']));
    if(Number.isInteger(v.boltsCountReported)&&v.boltsCountReported>=0)
      lines.push('Sono indicati '+naturalNumber(v.boltsCountReported)+' spit: il numero non coincide necessariamente con i rinvii da portare.');
    if(v.boltingTypeReported)lines.push('La chiodatura viene descritta come '+v.boltingTypeReported+'.');
    const level=frenchGrade(v.gradeReported,v.gradeSystemReported);
    if(level)lines.push(pick(id,'level',levelText[level]));
    if(v.sectorName)lines.push(pick(id,'sector',[
      'Per confrontare grado e caratteristiche, consulta anche le altre vie di '+v.sectorName+'.',
      'Nello stesso settore puoi cercare linee con difficoltà e lunghezze differenti.',
    ]));
  } else {
    const isSite=kind==='site';
    lines.push(pick(id,'open',isSite?[
      name+' è una falesia di arrampicata'+(v.nearbyTown?' nei dintorni di '+v.nearbyTown:'')+'.',
      'Le pareti di '+name+(v.nearbyTown?', vicino a '+v.nearbyTown:'')+' raccolgono diversi itinerari di arrampicata.',
      'A '+name+' trovi una zona dedicata all’arrampicata su roccia'+(v.nearbyTown?', nell’area di '+v.nearbyTown:'')+'.',
    ]:[
      name+' è un settore della falesia '+(v.siteName||'di riferimento')+'.',
      'All’interno di '+(v.siteName||'questa falesia')+' si trova il settore '+name+'.',
    ]));
    if(v.routeCount>0){
      lines.push(pick(id,'routes',[
        'Le vie presenti sono '+naturalNumber(v.routeCount)+
          (isSite&&v.sectorCount>0?', distribuite in '+naturalNumber(v.sectorCount)+' settori e sottosettori':'')+'.',
        'Sono documentate '+naturalNumber(v.routeCount)+' vie'+
          (isSite&&v.sectorCount>0?' in '+naturalNumber(v.sectorCount)+' settori e sottosettori':'')+
          ', con gradi e caratteristiche consultabili nelle schede delle singole linee.',
      ]));
    }else lines.push('Le informazioni disponibili descrivono il luogo; le singole vie possono essere ancora da documentare.');
    if(v.rockTypeReported||v.siteRock)
      lines.push(pick(id,'rock',['La roccia segnalata è '+(v.rockTypeReported||v.siteRock)+'.',
        'La parete è descritta come '+(v.rockTypeReported||v.siteRock)+'.']));
    if(v.gradeRange)lines.push('I gradi documentati spaziano da '+v.gradeRange[0]+' a '+v.gradeRange[1]+'.');
    if(v.measuredLengthCount>=4&&validNumber(v.averageLength)&&v.measuredLengthCount>=v.routeCount*.25)
      lines.push('Tra le vie con lunghezza dichiarata, la media è '+naturalNumber(v.averageLength)+' metri.');
    if(v.boltingTypeReported)lines.push('Per la chiodatura viene indicato '+v.boltingTypeReported+'.');
    if(v.routeCount>0)lines.push(pick(id,'outro',[
      'Consulta i gradi delle vie per individuare una linea coerente con la tua esperienza e gli obiettivi della giornata.',
      'Che tu stia consolidando i fondamentali o cercando un progetto più ambizioso, confronta le singole schede prima di scegliere.',
      'La scelta della via dipende dal livello, dalle condizioni della parete e dall’attrezzatura necessaria: verifica i dettagli di ciascuna linea.',
    ]));
  }
  if(v.nearbySummit)lines.push('Nei dintorni si trova anche '+v.nearbySummit+'.');
  if(v.nearbyRefuge)lines.push('Tra i rifugi vicini figura '+v.nearbyRefuge+'.');
  return lines.filter(Boolean).join(' ');
}
export function mountainSeoDescription(text,maxLength=155) {
  const cleaned=String(text||'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
  if(cleaned.length<=maxLength)return cleaned;
  const sentences=cleaned.match(/[^.!?]+[.!?]+/g)||[];
  let out='';
  for(const sentence of sentences) {
    const next=(out+' '+sentence.trim()).trim();
    if(next.length>maxLength)break;
    out=next;
  }
  if(out)return out;
  return cleaned.slice(0,maxLength-1).replace(/\s+\S*$/,'')+'…';
}
export function trailNarrative(route,{name,area,lengthKm}={}) {
  const title=name||route.name||'Questo itinerario';
  const id=route.id||route.slug||title;
  const ferrata=route.activity==='ferrata';
  const where=area?(area==='Italia'?' in Italia':' nell’area di '+area):'';
  const lines=[pick(id,'intro',ferrata?[
    title+' è un itinerario attrezzato'+where+'.',
    'La ferrata '+title+(area?' si sviluppa'+where:' è un itinerario attrezzato')+'.',
  ]:[
    title+' è un percorso escursionistico'+where+'.',
    'L’escursione '+title+(area?' si sviluppa'+where:' è un percorso a piedi')+'.',
  ])];
  if(validNumber(lengthKm))lines.push('La distanza riportata è di circa '+naturalNumber(lengthKm)+' km'+(route.loop?', con tracciato ad anello':'')+'.');
  if(validNumber(route.gainM)&&route.elevationAvailable!==false)
    lines.push('Il dislivello positivo stimato è di '+naturalNumber(route.gainM)+' metri.');
  if(route.trailRef)lines.push('Il riferimento segnalato per il tracciato è '+route.trailRef+'.');
  if(ferrata&&route.viaFerrataScale)lines.push('La difficoltà riportata è '+route.viaFerrataScale+' nella scala della fonte; l’impegno richiede una valutazione tecnica autonoma.');
  if(!ferrata&&route.caiDifficulty)lines.push('La classificazione CAI riportata è '+route.caiDifficulty+'.');
  if(ferrata)lines.push(pick(id,'safety',[
    'Consulta una relazione aggiornata per attrezzatura, esposizione, accesso e rientro.',
    'Prima di partire verifica attrezzatura specifica, accesso, condizioni e rientro.',
  ]));
  else lines.push(pick(id,'care',[
    'Prima di partire confronta tempi, dislivello e condizioni del sentiero con la tua preparazione.',
    'Per organizzare la giornata valuta lunghezza, dislivello e aggiornamenti sulla percorribilità.',
  ]));
  return lines.join(' ');
}
