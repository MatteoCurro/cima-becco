import {withSupabase} from 'npm:@supabase/server@1';
import {normalizeImage} from './image.ts';
const MAX_BODY=3*1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const origins=new Set(['https://www.cimabecco.it','http://localhost:5173','http://127.0.0.1:5173']);
const headers=(req:Request)=>({'Content-Type':'application/json','Access-Control-Allow-Origin':origins.has(req.headers.get('origin')??'')?req.headers.get('origin')!:'https://www.cimabecco.it','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'});
const answer=(req:Request,data:Record<string,unknown>,status:number)=>new Response(JSON.stringify(data),{status,headers:headers(req)});
async function bounded(req:Request){const reader=req.body?.getReader();if(!reader)throw Error('Missing');let size=0,text='';const decoder=new TextDecoder();try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();throw Error('Too large');}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}}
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
 const path=owner+'/'+id+'.jpg';const upload=await admin.storage.from('community-track-photos').upload(path,bytes,{contentType:'image/jpeg',cacheControl:'0',upsert:false});
 if(upload.error){await admin.from('cima_community_track_photos').delete().eq('id',id);return answer(req,{error:'Upload unavailable'},503);}
 // Publish only after the verified owner's normalized file is safely stored.
 // If the update fails, the existing moderation queue remains the fallback.
 const publish=await admin.from('cima_community_track_photos').update({status:'approved'}).eq('id',id).eq('owner_id',owner).select('id').maybeSingle();
 return answer(req,{id,status:publish.error||!publish.data?'pending':'approved'},200);
});
Deno.serve(req=>req.method==='OPTIONS'?new Response(null,{status:204,headers:headers(req)}):handler(req));
