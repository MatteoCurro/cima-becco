import {withSupabase} from 'npm:@supabase/server@1';
import {normalizeImage} from './image.ts';
const MAX_BODY=3*1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const origins=new Set(['https://www.cimabecco.it','http://localhost:5173','http://127.0.0.1:5173']);
const headers=(req:Request)=>({'Content-Type':'application/json','Access-Control-Allow-Origin':origins.has(req.headers.get('origin')??'')?req.headers.get('origin')!:'https://www.cimabecco.it','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'});
const answer=(req:Request,data:Record<string,unknown>,status:number)=>new Response(JSON.stringify(data),{status,headers:headers(req)});
async function bounded(req:Request){const reader=req.body?.getReader();if(!reader)throw Error('Missing');let size=0,text='';const decoder=new TextDecoder();try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();throw Error('Too large');}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}}
function base64(bytes:Uint8Array){let out='';for(let i=0;i<bytes.length;i+=16384)out+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(out);}
async function approved(bytes:Uint8Array){const key=Deno.env.get('OPENAI_API_KEY');if(!key)throw Error('Moderation unavailable');
 const res=await fetch('https://api.openai.com/v1/moderations',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),body:JSON.stringify({model:'omni-moderation-latest',input:[{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+base64(bytes)}}]})});if(!res.ok)throw Error('Moderation unavailable');const data=await res.json();if(typeof data.results?.[0]?.flagged!=='boolean')throw Error('Moderation unavailable');return !data.results[0].flagged;}
const handler=withSupabase({auth:'user'},async(req,ctx)=>{
 if(req.method!=='POST')return answer(req,{error:'Method not allowed'},405);
 const owner=ctx.userClaims?.id;const {data:verified,error:authError}=await ctx.supabase.auth.getUser();
 if(authError||!owner||verified.user?.id!==owner||!verified.user.email_confirmed_at||verified.user.is_anonymous)return answer(req,{error:'Authentication required'},401);
 let body;try{body=await bounded(req);}catch{return answer(req,{error:'Invalid request'},400);}
 if(!body||body.rights_confirmed!==true||typeof body.track_id!=='string'||!uuid.test(body.track_id)||!Number.isInteger(body.segment)||body.segment<0||body.segment>21||!Number.isInteger(body.point)||body.point<0||body.point>499999||typeof body.caption!=='string'||body.caption.length>300)return answer(req,{error:'Invalid request'},400);
 let bytes:Uint8Array;try{bytes=normalizeImage(body.image);}catch{return answer(req,{error:'Invalid image'},400);}
 const id=crypto.randomUUID(),admin=ctx.supabaseAdmin;
 const reserved=await admin.rpc('cima_community_photo_reserve',{p_user:owner,p_track:body.track_id,p_id:id,p_segment:body.segment,p_point:body.point,p_caption:body.caption});
 if(reserved.error||reserved.data!==true)return answer(req,{error:'Not available or quota reached'},429);
 try{if(!await approved(bytes)){await admin.from('cima_community_track_photos').delete().eq('id',id);return answer(req,{error:'Image not approved'},422);}}
 catch{await admin.from('cima_community_track_photos').delete().eq('id',id);return answer(req,{error:'Moderation unavailable'},503);}
 const path=owner+'/'+id+'.jpg';const upload=await admin.storage.from('community-track-photos').upload(path,bytes,{contentType:'image/jpeg',cacheControl:'0',upsert:false});
 if(upload.error){await admin.from('cima_community_track_photos').delete().eq('id',id);return answer(req,{error:'Upload unavailable'},503);}
 return answer(req,{id,status:'pending'},200);
});
Deno.serve(req=>req.method==='OPTIONS'?new Response(null,{status:204,headers:headers(req)}):handler(req));
