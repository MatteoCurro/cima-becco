import { SUPABASE_CONFIGURED, supabase } from './api';

export type BoardScope={kind:'gym'|'cai'; atlasId:string};
type FormSession={start:string;end:string};
export type BoardForm={
  postType:'news'|'course'; title:string; body:string;
  environment:string; locationMode:string; place:string; country:string; town:string;
  area:string; address:string; meeting:string; price:string; capacity:string; places:string;
  sessions:FormSession[];
};

export const EMPTY_BOARD_FORM:BoardForm={
  postType:'news',title:'',body:'',environment:'',locationMode:'',place:'',country:'',town:'',
  area:'',address:'',meeting:'',price:'',capacity:'',places:'',sessions:[{start:'',end:''}],
};
export const PRIVATE_ORG_BOARD_READY=SUPABASE_CONFIGURED && import.meta.env.VITE_ORG_PRIVATE_BOARD_ENABLED==='true';
const scopeIsCanonical=({kind,atlasId}:BoardScope)=>kind==='gym' ? /^it-gym-[0-9]+$/.test(atlasId)
  : /^org:cai:(sezione|sottosezione):[a-zA-Z0-9-]+$/.test(atlasId);

export async function boardCanDraft(scope:BoardScope,userId:string,signal:AbortSignal):Promise<boolean>{
  if(!PRIVATE_ORG_BOARD_READY||!scopeIsCanonical(scope)||!userId)return false;
  const now=new Date().toISOString();
  const [{data:grant,error},{data:target,error:targetError}]=await Promise.all([
    supabase.from('cima_org_assignments').select('id').eq('kind',scope.kind).eq('atlas_id',scope.atlasId)
      .eq('user_id',userId).in('role',['manager','editor']).is('revoked_at',null)
      .lte('valid_from',now).or('valid_until.is.null,valid_until.gt.'+now).limit(1).abortSignal(signal).maybeSingle(),
    supabase.from('cima_org_targets').select('atlas_id').eq('kind',scope.kind).eq('atlas_id',scope.atlasId)
      .eq('active',true).limit(1).abortSignal(signal).maybeSingle(),
  ]);
  if(error||targetError||!grant||!target)return false;
  // Zero-row projections check availability of both #271 and #343 without loading any board.
  const [posts,sessions]=await Promise.all([
    supabase.from('cima_org_posts').select('id,course_environment,location_country_code,places_available')
      .eq('kind',scope.kind).eq('atlas_id',scope.atlasId).eq('status','draft').limit(0).abortSignal(signal),
    supabase.from('cima_org_course_sessions').select('id,timezone').limit(0).abortSignal(signal),
  ]);
  return !posts.error&&!sessions.error;
}

const nullable=(value:string)=>value.trim()||null;
const rome=new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
function romeInstant(input:string):string {
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input))throw Error('Indica data e ora locali per ogni sessione.');
  // Resolve the local time, not the browser timezone. Reject repeated/skipped
  // times at a daylight-saving transition rather than silently picking one.
  const matches=['+01:00','+02:00'].map(offset=>new Date(input+':00'+offset))
    .filter(date=>!Number.isNaN(date.getTime())&&rome.format(date).replace(' ','T')===input);
  if(matches.length!==1)throw Error('L’orario è ambiguo o non esiste nel fuso Europe/Rome. Scegline un altro.');
  return matches[0].toISOString();
}

function integer(value:string,label:string,min=0):number|null{
  const v=nullable(value);
  if(v===null)return null;
  if(!/^\d{1,6}$/.test(v)||+v<min||+v>100000)throw Error(label+' non valido.');
  return +v;
}
function cents(value:string):number|null{
  const v=nullable(value)?.replace(',','.');
  if(!v)return null;
  if(!/^\d{1,7}(\.\d{1,2})?$/.test(v))throw Error('Indica un prezzo con al massimo due decimali.');
  const [whole,fraction='']=v.split('.');
  const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  if(amount>100000000)throw Error('Il prezzo supera il limite consentito.');
  return amount;
}
type Session={starts_at:string;ends_at:string;timezone:'Europe/Rome'};
type TextPost={post_type:'news'|'course';title:string;body:string};
type CoursePost={
  course_environment:'indoor'|'ambiente';location_kind:'on_site'|'outdoors'|null;location_name:string;
  meeting_point:string|null;location_country_code:string|null;location_municipality:string|null;
  location_admin_area:string|null;location_street_address:string|null;
  capacity:number|null;places_available:number|null;fee_minor:number|null;fee_currency:'EUR'|null;
};
type Draft={post:TextPost&Partial<CoursePost>;sessions:Session[]};
type BoardResult={status:'saved'|'partial'|'unknown'|'denied'};

export function prepareBoardDraft(form:BoardForm):Draft {
  const title=form.title.trim(),body=form.body.trim();
  if(!title||title.length>180||!body||body.length>20000)throw Error('Compila titolo e testo della bozza.');
  if(/<\/?[a-z][^>]*>/i.test(title+'\n'+body))throw Error('Usa testo semplice, senza HTML.');
  if(form.postType==='news')return {post:{post_type:'news',title,body},sessions:[]};
  const {environment,locationMode}=form;
  const place=form.place.trim(),country=nullable(form.country)?.toUpperCase()??null,town=nullable(form.town);
  const area=nullable(form.area),address=nullable(form.address),meeting=nullable(form.meeting);
  if(environment!=='indoor'&&environment!=='ambiente')throw Error('Scegli indoor o in ambiente.');
  if(!place||place.length>250)throw Error('Indica il nome del luogo.');
  if(locationMode!==''&&locationMode!=='on_site'&&locationMode!=='outdoors')throw Error('Modalità del luogo non valida.');
  if((country||town||area||address)&&(!country||!(/^[A-Z]{2}$/.test(country))||!town))throw Error('Per il luogo strutturato indica paese e comune.');
  if((town?.length??0)>150||(area?.length??0)>100||(address?.length??0)>300||(meeting?.length??0)>400)throw Error('Un campo del luogo è troppo lungo.');
  const price=cents(form.price),places=integer(form.places,'Numero di posti'),capacity=integer(form.capacity,'Capienza',1);
  if(places!=null&&capacity!=null&&places>capacity)throw Error('I posti disponibili non possono superare la capienza.');
  if(form.sessions.length<1||form.sessions.length>6)throw Error('Indica da una a sei sessioni.');
  const sessions:Session[]=form.sessions.map(({start,end})=>{
    const starts_at=romeInstant(start), ends_at=romeInstant(end);
    if(ends_at<=starts_at)throw Error('La fine di ogni sessione deve seguire l’inizio.');
    return {starts_at,ends_at,timezone:'Europe/Rome'};
  });
  if(new Set(sessions.map(s=>s.starts_at)).size!==sessions.length)throw Error('Due sessioni non possono iniziare alla stessa ora.');
  return {post:{post_type:'course',title,body,course_environment:environment,location_kind:locationMode||null,
    location_name:place,meeting_point:meeting,location_country_code:country,location_municipality:town,
    location_admin_area:area,location_street_address:address,fee_minor:price,fee_currency:price==null?null:'EUR',capacity,places_available:places},sessions};
}

export async function saveBoardDraft(scope:BoardScope,userId:string,draft:Draft,slug:string,signal:AbortSignal):Promise<BoardResult>{
  if(!await boardCanDraft(scope,userId,signal))return {status:'denied'};
  const readPost=()=>supabase.from('cima_org_posts').select('id')
    .eq('kind',scope.kind).eq('atlas_id',scope.atlasId).eq('post_type',draft.post.post_type)
    .eq('slug',slug).eq('status','draft').limit(1).abortSignal(signal).maybeSingle();
  let post=await readPost();
  if(post.error)return {status:'unknown'};
  if(!post.data){
    try { await supabase.from('cima_org_posts').insert({kind:scope.kind,atlas_id:scope.atlasId,slug,...draft.post}).abortSignal(signal); }
    catch { /* The write may have reached the server. Confirm by rereading. */ }
    post=await readPost(); // Resolve ambiguous responses without generating a different slug.
  }
  if(post.error||!post.data?.id)return {status:'unknown'};
  if(draft.sessions.length===0)return {status:'saved'};
  const id=String(post.data.id);
  const readSessions=()=>supabase.from('cima_org_course_sessions').select('starts_at,ends_at,timezone')
    .eq('post_id',id).limit(draft.sessions.length+1).abortSignal(signal);
  const key=(entry:{starts_at:string;ends_at:string;timezone:string})=>
    [Date.parse(entry.starts_at),Date.parse(entry.ends_at),entry.timezone].join(':');
  const want=new Set(draft.sessions.map(key));
  const before=await readSessions();
  if(before.error||!before.data||before.data.some(row=>!want.has(key(row))))return {status:'partial'};
  const current=new Set(before.data.map(key));
  const missing=draft.sessions.filter(s=>!current.has(key(s)));
  if(missing.length){
    try { await supabase.from('cima_org_course_sessions').insert(missing.map(s=>({post_id:id,...s}))).abortSignal(signal); }
    catch { /* The batch may have committed; the read below is authoritative. */ }
    const after=await readSessions();
    if(after.error||!after.data||after.data.length!==want.size||after.data.some(row=>!want.has(key(row))))return {status:'partial'};
  }
  return {status:'saved'};
}
