/** Introduzioni brevi da fatti documentati; i dati di dettaglio restano nelle sezioni. */
const naturalNumber=n=>Number(n).toLocaleString('it-IT',{maximumFractionDigits:1});
const validNumber=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
export function climbingNarrative(v) {
  const name=String(v.name||'').trim();
  if(!name)return '';
  const kind=v.kind||'route';
  if(kind==='route'){
    const context=v.sectorName?' nel settore '+v.sectorName:v.siteName?' presso '+v.siteName:'';
    const lines=[name+' è una via di arrampicata'+context+(v.gradeReported?', di grado '+v.gradeReported:'')+'.'];
    if(validNumber(v.lengthReportedM))lines.push('Lunghezza '+naturalNumber(v.lengthReportedM)+' m'+
      (validNumber(v.pitchesReported)?' su '+naturalNumber(v.pitchesReported)+' tiri':'')+'.');
    else if(validNumber(v.pitchesReported))lines.push(naturalNumber(v.pitchesReported)+' tiri.');
    const rock=v.rockTypeReported||v.siteRock;
    if(rock)lines.push('Roccia: '+rock+'.');
    if(Number.isInteger(v.boltsCountReported)&&v.boltsCountReported>=0)
      lines.push(naturalNumber(v.boltsCountReported)+' spit indicati.');
    if(v.boltingTypeReported)lines.push('Chiodatura: '+v.boltingTypeReported+'.');
    return lines.join(' ');
  }
  const isSite=kind==='site';
  const where=isSite?(v.nearbyTown?' vicino a '+v.nearbyTown:''):
    (v.siteName?' nella falesia '+v.siteName:'');
  const lines=[name+' è '+(isSite?'una falesia':'un settore')+where+'.'];
  if(v.routeCount>0)lines.push(naturalNumber(v.routeCount)+' vie censite'+
    (isSite&&v.sectorCount>0?' in '+naturalNumber(v.sectorCount)+' settori':'')+'.');
  if(v.rockTypeReported||v.siteRock)lines.push('Roccia: '+(v.rockTypeReported||v.siteRock)+'.');
  if(v.gradeRange)lines.push('Gradi da '+v.gradeRange[0]+' a '+v.gradeRange[1]+'.');
  if(v.measuredLengthCount>=4&&validNumber(v.averageLength)&&v.measuredLengthCount>=v.routeCount*.25)
    lines.push('Lunghezza media delle vie documentate: '+naturalNumber(v.averageLength)+' m.');
  if(v.boltingTypeReported)lines.push('Chiodatura: '+v.boltingTypeReported+'.');
  return lines.join(' ');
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
  const ferrata=route.activity==='ferrata';
  const where=area?(area==='Italia'?' in Italia':' nell’area di '+area):'';
  const lines=[title+' è '+(ferrata?'una ferrata':'un percorso escursionistico')+where+'.'];
  if(validNumber(lengthKm))lines.push('La distanza riportata è di circa '+naturalNumber(lengthKm)+' km'+(route.loop?', con tracciato ad anello':'')+'.');
  if(validNumber(route.gainM)&&route.elevationAvailable!==false)
    lines.push('Il dislivello positivo stimato è di '+naturalNumber(route.gainM)+' metri.');
  if(route.trailRef)lines.push('Il riferimento segnalato per il tracciato è '+route.trailRef+'.');
  if(ferrata&&route.viaFerrataScale)lines.push('Difficoltà riportata: '+route.viaFerrataScale+'.');
  if(!ferrata&&route.caiDifficulty)lines.push('La classificazione CAI riportata è '+route.caiDifficulty+'.');
  return lines.join(' ');
}
