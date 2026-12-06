import {plainNewsBodyV1,readNewsBodyV1} from './newsBodyV1';
import type {EditorContentV1} from './editorContent';
import { supabase } from './api';
import { COMMUNITY_ACCOUNTS_READY } from './communityAccess';

export type BoardScope={kind:'gym'|'cai'; atlasId:string};
type FormSession={start:string;end:string};
export type BoardForm={
  postType:'news'|'course'; title:string; body:string; bodyV1:EditorContentV1|null;
  environment:string; locationMode:string; place:string; country:string; town:string;
  area:string; address:string; meeting:string; price:string; capacity:string; places:string;
  sessions:FormSession[];
};

export const EMPTY_BOARD_FORM:BoardForm={
  postType:'news',title:'',body:'',bodyV1:null,environment:'',locationMode:'',place:'',country:'',town:'',
  area:'',address:'',meeting:'',price:'',capacity:'',places:'',sessions:[{start:'',end:''}],
};
export const PRIVATE_ORG_BOARD_READY=COMMUNITY_ACCOUNTS_READY && import.meta.env.VITE_ORG_PRIVATE_BOARD_ENABLED==='true';
const scopeIsCanonical=({kind,atlasId}:BoardScope)=>kind==='gym' ? /^it-gym-[0-9]+$/.test(atlasId)
  : /^org:cai:(sezione|sottosezione):[a-zA-Z0-9-]+$/.test(atlasId);
const isUuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

export async function boardDraftAssignment(scope:BoardScope,signal:AbortSignal):Promise<string|null>{
  if(!PRIVATE_ORG_BOARD_READY||!scopeIsCanonical(scope))return null;
  const {data,error}=await supabase.rpc('cima_org_board_draft_assignment',{p_kind:scope.kind,p_atlas_id:scope.atlasId}).abortSignal(signal);
  return !error&&isUuid(data)?data:null;
}

const nullable=(value:string)=>value.trim()||null;
const rome=new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
function romeInstant(input:string):string {
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::[0-5]\d)?$/.test(input))throw Error('Indica data e ora locali per ogni sessione.');
  const normalized=input.length===16?input+':00':input;
  // Resolve the local time, not the browser timezone. Reject repeated/skipped
  // times at a daylight-saving transition rather than silently picking one.
  const matches=['+01:00','+02:00'].map(offset=>new Date(normalized+offset))
    .filter(date=>!Number.isNaN(date.getTime())&&rome.format(date).replace(' ','T')+':'+String(date.getUTCSeconds()).padStart(2,'0')===normalized);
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
type TextPost={post_type:'news'|'course';title:string;body:string;body_v1?:EditorContentV1};
type CoursePost={
  course_environment:'indoor'|'ambiente';location_kind:'on_site'|'outdoors'|null;location_name:string;
  meeting_point:string|null;location_country_code:string|null;location_municipality:string|null;
  location_admin_area:string|null;location_street_address:string|null;
  capacity:number|null;places_available:number|null;fee_minor:number|null;fee_currency:'EUR'|null;
};
type Draft={post:TextPost&Partial<CoursePost>;sessions:Session[]};
type BoardResult={status:'saved'|'invalid'|'unknown'|'denied'|'stale'};

export function prepareBoardDraft(form:BoardForm):Draft {
  if(form.bodyV1&&form.postType!=='news')throw Error('La formattazione è disponibile solo per le notizie.');
  const bodyV1=form.bodyV1?readNewsBodyV1(form.bodyV1):null;
  const title=form.title.trim(),body=bodyV1?plainNewsBodyV1(bodyV1):form.body.trim();
  if(!title||title.length>180||!body||body.length>20000)throw Error('Compila titolo e testo della bozza.');
  if(/<\/?[a-z][^>]*>/i.test(title+'\n'+body))throw Error('Usa testo semplice, senza HTML.');
  if(form.postType==='news')return {post:{post_type:'news',title,body,...(bodyV1?{body_v1:bodyV1}:{})},sessions:[]};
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

export async function saveBoardDraft(scope:BoardScope,assignment:string,draft:Draft,attemptId:string,signal:AbortSignal):Promise<BoardResult>{
  if(!PRIVATE_ORG_BOARD_READY||!scopeIsCanonical(scope)||!isUuid(assignment)||!isUuid(attemptId))return {status:'denied'};
  const {data,error}=await supabase.rpc('cima_org_save_board_draft',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,p_attempt_id:attemptId,
    p_post:draft.post,p_sessions:draft.sessions,
  }).abortSignal(signal);
  if(error?.code==='42501')return {status:'denied'};
  if(error?.code==='PT409')return {status:'stale'};
  if(/^(22|23)/.test(error?.code??''))return {status:'invalid'};
  if(error||!isUuid(data))return {status:'unknown'};
  return {status:'saved'};
}

export type BoardDraftRow={id:string;title:string;postType:'news'|'course';revision:number;reviewReady:boolean};
export type BoardDraftDetail={id:string;revision:number;reviewReady:boolean;form:BoardForm};
type DraftRead<T>={status:'ok';value:T}|{status:'denied'|'missing'|'unknown'};
type DraftUpdate={status:'saved';revision:number}|{status:'denied'|'stale'|'invalid'|'unknown'};

const record=(value:unknown):value is Record<string,unknown>=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
const revisionValue=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=1;
function readError(code:string|undefined):'denied'|'missing'|'unknown'{
  if(code==='42501'||code==='PT409')return 'denied';
  if(code==='PT404')return 'missing';
  return 'unknown';
}

export async function listBoardDrafts(scope:BoardScope,assignment:string,beforeId:string|null,signal:AbortSignal):Promise<DraftRead<BoardDraftRow[]>>{
  if(!PRIVATE_ORG_BOARD_READY||!scopeIsCanonical(scope)||!isUuid(assignment)||(beforeId!==null&&!isUuid(beforeId)))return {status:'denied'};
  const {data,error}=await supabase.rpc('cima_org_list_board_drafts',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,p_before_id:beforeId,
  }).abortSignal(signal);
  if(error)return {status:readError(error.code)};
  if(!Array.isArray(data)||data.length>10)return {status:'unknown'};
  const rows:BoardDraftRow[]=[];
  for(const row of data){
    if(!record(row)||!isUuid(row.id)||typeof row.title!=='string'||(row.post_type!=='news'&&row.post_type!=='course')||
      !revisionValue(row.revision)||typeof row.review_ready!=='boolean')return {status:'unknown'};
    rows.push({id:row.id,title:row.title,postType:row.post_type,revision:row.revision,reviewReady:row.review_ready});
  }
  return {status:'ok',value:rows};
}

function readBoardForm(post:unknown,sessions:unknown):BoardForm|null{
  if(!record(post)||(post.post_type!=='news'&&post.post_type!=='course')||typeof post.title!=='string'||
    typeof post.body!=='string'||!Array.isArray(sessions)||sessions.length>6)return null;
  const txt=(value:unknown)=>typeof value==='string'?value:'';
  const int=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)?String(value):'';
  const local=(value:unknown)=>{
    if(typeof value!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value))return null;
    if(/[.]\d*[1-9]\d*(?:Z|[+-]\d{2}:\d{2})$/i.test(value))return null;
    const at=new Date(value);
    if(Number.isNaN(at.getTime()))return null;
    const stamp=rome.format(at).replace(' ','T');
    return at.getUTCSeconds()===0?stamp:stamp+':'+String(at.getUTCSeconds()).padStart(2,'0');
  };
  const time:FormSession[]=[];
  for(const row of sessions){
    if(!record(row)||row.timezone!=='Europe/Rome')return null;
    const start=local(row.starts_at),end=local(row.ends_at);
    if(!start||!end)return null;
    time.push({start,end});
  }
  if((post.post_type==='news'&&time.length)||(post.post_type==='course'&&!time.length))return null;
  let bodyV1:EditorContentV1|null=null;
  if(post.body_v1!=null){
    if(post.post_type!=='news')return null;
    try{bodyV1=readNewsBodyV1(post.body_v1);}catch{return null;}
  }
  return {...EMPTY_BOARD_FORM,postType:post.post_type,title:post.title,body:post.body,bodyV1,
    environment:txt(post.course_environment),locationMode:txt(post.location_kind),
    place:txt(post.location_name),country:txt(post.location_country_code),town:txt(post.location_municipality),
    area:txt(post.location_admin_area),address:txt(post.location_street_address),meeting:txt(post.meeting_point),
    price:int(post.fee_minor)!==''?String(Number(post.fee_minor)/100):'',
    capacity:int(post.capacity),places:int(post.places_available),
    ...(time.length?{sessions:time}:{})};
}

export async function getBoardDraft(scope:BoardScope,assignment:string,id:string,signal:AbortSignal):Promise<DraftRead<BoardDraftDetail>>{
  if(!PRIVATE_ORG_BOARD_READY||!scopeIsCanonical(scope)||!isUuid(assignment)||!isUuid(id))return {status:'denied'};
  const {data,error}=await supabase.rpc('cima_org_get_board_draft',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,p_draft_id:id,
  }).abortSignal(signal);
  if(error)return {status:readError(error.code)};
  if(!record(data)||data.id!==id||!revisionValue(data.revision)||typeof data.review_ready!=='boolean')return {status:'unknown'};
  const form=readBoardForm(data.post,data.sessions);
  if(!form)return {status:'unknown'};
  return {status:'ok',value:{id,revision:data.revision,reviewReady:data.review_ready,form}};
}

export async function updateBoardDraft(scope:BoardScope,assignment:string,prior:Pick<BoardDraftDetail,'id'|'revision'>,
  draft:Draft,attemptId:string,forReview:boolean,signal:AbortSignal):Promise<DraftUpdate>{
  if(!PRIVATE_ORG_BOARD_READY||!scopeIsCanonical(scope)||!isUuid(assignment)||!isUuid(attemptId)||
    !isUuid(prior.id)||!revisionValue(prior.revision))return {status:'denied'};
  const {data,error}=await supabase.rpc('cima_org_update_board_draft',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,p_draft_id:prior.id,
    p_expected_revision:prior.revision,p_attempt_id:attemptId,p_post:draft.post,p_sessions:draft.sessions,p_for_review:forReview,
  }).abortSignal(signal);
  if(error?.code==='42501'||error?.code==='PT404')return {status:'denied'};
  if(error?.code==='PT409')return {status:'stale'};
  if(/^(22|23)/.test(error?.code??''))return {status:'invalid'};
  if(error||!revisionValue(data)||data!==prior.revision+1)return {status:'unknown'};
  return {status:'saved',revision:data};
}

/** Pilot flags both the new UI and its RPC, independently from the existing release. */
export const DIRECT_COURSE_PUBLICATION_READY=PRIVATE_ORG_BOARD_READY &&
  import.meta.env.VITE_ORG_BOARD_PUBLICATION_ENABLED==='true' &&
  import.meta.env.VITE_ORG_DIRECT_COURSE_ENABLED==='true';

export type DirectCourseResult=
  | {status:'published';id:string;revision:number;generation:number}
  | {status:'denied'|'stale'|'invalid'|'unknown'};

/** Only for new courses in the first vertical pilot. Existing edit/withdraw is unchanged. */
export async function publishNewBoardCourse(scope:BoardScope,assignment:string,draft:Draft,attemptId:string,
  signal:AbortSignal):Promise<DirectCourseResult>{
  if(!DIRECT_COURSE_PUBLICATION_READY||!scopeIsCanonical(scope)||!isUuid(assignment)||!isUuid(attemptId))return {status:'denied'};
  if(draft.post.post_type!=='course')return {status:'invalid'};
  const {data,error}=await supabase.rpc('cima_org_publish_board_direct',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,
    p_draft_id:null,p_expected_revision:null,p_expected_published_revision:null,p_expected_publication_generation:0,
    p_attempt_id:attemptId,p_post:draft.post,p_sessions:draft.sessions,
  }).abortSignal(signal);
  if(error?.code==='42501'||error?.code==='PT404')return {status:'denied'};
  if(error?.code==='PT409')return {status:'stale'};
  if(/^(22|23)/.test(error?.code??''))return {status:'invalid'};
  if(error||!record(data)||!isUuid(data.id)||!revisionValue(data.revision)||data.publication_generation!==1)return {status:'unknown'};
  return {status:'published',id:data.id,revision:data.revision,generation:data.publication_generation};
}

/** The formatted News command has an independent launch and never uses the Course RPC. */
export const DIRECT_RICH_NEWS_READY=PRIVATE_ORG_BOARD_READY &&
  import.meta.env.VITE_ORG_BOARD_PUBLICATION_ENABLED==='true' &&
  import.meta.env.VITE_ORG_NEWS_RICH_EDITOR_ENABLED==='true' &&
  import.meta.env.VITE_ORG_DIRECT_RICH_NEWS_ENABLED==='true';

export async function publishNewBoardNews(scope:BoardScope,assignment:string,
  draft:{post:Omit<TextPost,'body_v1'>&{body_v1?:unknown};sessions:readonly unknown[]},attemptId:string,
  signal:AbortSignal):Promise<DirectCourseResult>{
  if(!DIRECT_RICH_NEWS_READY||!scopeIsCanonical(scope)||!isUuid(assignment)||!isUuid(attemptId))return {status:'denied'};
  if(draft.post.post_type!=='news'||draft.sessions.length!==0||!record(draft.post.body_v1)||
     draft.post.body_v1.version!==1||!record(draft.post.body_v1.body))return {status:'invalid'};
  const {data,error}=await supabase.rpc('cima_org_publish_news_direct',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,
    p_attempt_id:attemptId,p_post:draft.post,
  }).abortSignal(signal);
  if(error?.code==='42501'||error?.code==='PT404')return {status:'denied'};
  if(error?.code==='PT409')return {status:'stale'};
  if(/^(22|23)/.test(error?.code??''))return {status:'invalid'};
  if(error||!record(data)||!isUuid(data.id)||!revisionValue(data.revision)||data.publication_generation!==1)return {status:'unknown'};
  return {status:'published',id:data.id,revision:data.revision,generation:data.publication_generation};
}

export async function canUseUnifiedBoardPublication(scope:BoardScope,assignment:string,signal:AbortSignal):Promise<boolean>{
  if(!PRIVATE_ORG_BOARD_READY||signal.aborted||!isUuid(assignment))return false;
  try {
    const {data,error}=await supabase.rpc('cima_org_board_unified_capability',{
      p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,
    }).abortSignal(signal);
    return !signal.aborted&&!error&&data===true;
  }catch{return false;}
}

/** Save and publish the exact editor state atomically, on the same assigned draft. */
export async function publishSavedBoard(scope:BoardScope,assignment:string,
  prior:Pick<BoardDraftDetail,'id'|'revision'>,seen:{publishedRevision:number|null;publicationGeneration:number},
  draft:Draft,attemptId:string,signal:AbortSignal):Promise<DirectCourseResult>{
  if(!PRIVATE_ORG_BOARD_READY||!scopeIsCanonical(scope)||!isUuid(assignment)||!isUuid(attemptId)||
     !isUuid(prior.id)||!revisionValue(prior.revision))return {status:'denied'};
  const {data,error}=await supabase.rpc('cima_org_publish_saved_board_direct',{
    p_kind:scope.kind,p_atlas_id:scope.atlasId,p_expected_assignment:assignment,p_draft_id:prior.id,
    p_expected_revision:prior.revision,p_expected_published_revision:seen.publishedRevision,
    p_expected_publication_generation:seen.publicationGeneration,p_attempt_id:attemptId,
    p_post:draft.post,p_sessions:draft.sessions,
  }).abortSignal(signal);
  if(error?.code==='42501'||error?.code==='PT404')return {status:'denied'};
  if(error?.code==='PT409')return {status:'stale'};
  if(/^(22|23)/.test(error?.code??''))return {status:'invalid'};
  if(error||!record(data)||data.id!==prior.id||data.revision!==prior.revision+1||
    data.publication_generation!==seen.publicationGeneration+1)return {status:'unknown'};
  return {status:'published',id:prior.id,revision:data.revision,generation:data.publication_generation};
}
