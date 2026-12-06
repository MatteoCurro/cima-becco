/** Stage the explicitly enabled Focus calendar in the existing static artifact. */
import {existsSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {focusRehearsalBrowserPayload,prepareFocusMapRehearsal} from './prepare_focus_map_rehearsal.mjs';

const [phase, root='dist'] = process.argv.slice(2);
const start=process.env.CIMABECCO_FOCUS_PILOT_START?.trim()??'';
const calendarPath='docs/data/home-focus-pilot-approved.json';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const validStart=/^20\d{2}-\d{2}-\d{2}$/.test(start) && Number.isFinite(Date.parse(start)) &&
  new Date(start).toISOString().slice(0,10)===start;
const civilParts=new Intl.DateTimeFormat('en',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
const today=['year','month','day'].map(key=>civilParts.find(p=>p.type===key).value).join('-');
const end=validStart?new Date(Date.parse(start)+9*86400000).toISOString().slice(0,10):'';
const expired=validStart && today>=end;
const payload=()=>focusRehearsalBrowserPayload(prepareFocusMapRehearsal(
  read(calendarPath),read('public/data/routes.json'),
));
const warning=()=>console.warn('::warning::Focus pilota non incluso: calendario, data o schede non validi. Rimane Focus V1.');

if(phase==='prepare'){
  if(start&&!expired){
    try{
      if(!validStart) throw Error('Data non valida');
      payload();
      console.log(start);
    }catch{warning();}
  }
}else if(phase==='stage'){
  const artifact=realpathSync(root);
  const target=join(artifact,'data','home-focus-pilot-v2.json');
  rmSync(target,{force:true});
  if(start&&!expired){
    try{
      if(!validStart) throw Error('Data non valida');
      const p=payload();
      for(const scene of p.scenes){
        if(!Array.isArray(scene.entities)||!scene.entities.length) throw Error('Scena senza schede');
        for(const e of scene.entities){
          const href=e.href;
          if(typeof href!=='string'||!/^\/(?:[a-z0-9][a-z0-9-]*\/){2,}$/.test(href)) throw Error('Permalink non canonico');
          const file=resolve(artifact,'.'+href,'index.html');
          if(!file.startsWith(artifact+sep)||!existsSync(file)||!realpathSync(file).startsWith(artifact+sep))
            throw Error('Scheda non inclusa nell’artefatto');
        }
      }
      writeFileSync(target,JSON.stringify(p)+'\n',{flag:'wx'});
      console.log('Focus: '+p.scenes.length+' scene incluse nell’artefatto.');
    }catch{
      rmSync(target,{force:true});
      warning();
    }
  }
}else{
  throw Error('Uso: node scripts/stage_focus_pilot.mjs prepare|stage [dist]');
}
