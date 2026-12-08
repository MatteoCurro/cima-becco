import {withSupabase} from 'npm:@supabase/server@1';
import jpeg from 'npm:jpeg-js@0.4.4';

const BUCKET='profile-covers';
const MAX=2*1024*1024,MAX_BODY=3*1024*1024;
const origins=new Set(['https://www.cimabecco.it','http://localhost:5173','http://127.0.0.1:5173']);
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
function owned(owner:string,path:unknown):path is string{
 return typeof path==='string'&&new RegExp('^'+uuid+'/'+uuid+'\\.jpg$').test(path)&&path.startsWith(owner+'/');
}
function headers(req:Request):HeadersInit{
 const origin=req.headers.get('origin');
 return {'Content-Type':'application/json','Access-Control-Allow-Origin':origin&&origins.has(origin)?origin:'https://www.cimabecco.it','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
}
function answer(req:Request,data:Record<string,unknown>,status:number){return new Response(JSON.stringify(data),{status,headers:headers(req)});}
async function readBounded(req:Request):Promise<{expected_path:unknown;image:unknown}>{
 const reader=req.body?.getReader();
 if(!reader)throw Error('Missing body');
 const decoder=new TextDecoder();let size=0,text='';
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>MAX_BODY){await reader.cancel();throw Error('Too large');}
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();return JSON.parse(text);
 }finally{reader.releaseLock();}
}
function normalizeImage(input:unknown):Uint8Array{
 if(typeof input!=='string'||input.length>Math.ceil(MAX/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(input))throw Error('Invalid image');
 const raw=Uint8Array.from(atob(input),c=>c.charCodeAt(0));
 if(raw.length>MAX||raw[0]!==255||raw[1]!==216)throw Error('Invalid JPEG');
 const decoded=jpeg.decode(raw,{useTArray:true,maxResolutionInMP:1,maxMemoryUsageInMB:32});
 if(decoded.width!==1500||decoded.height!==500)throw Error('Invalid dimensions');
 const result=jpeg.encode(decoded,84).data;
 if(result.byteLength>MAX)throw Error('Too large');
 return new Uint8Array(result);
}
function base64(bytes:Uint8Array){
 let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return btoa(binary);
}
async function approved(bytes:Uint8Array):Promise<boolean>{
 const key=Deno.env.get('OPENAI_API_KEY');
 if(!key)throw Error('Moderation unavailable');
 const response=await fetch('https://api.openai.com/v1/moderations',{
  method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
  signal:AbortSignal.timeout(15000),
  body:JSON.stringify({model:'omni-moderation-latest',input:[{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+base64(bytes)}}]})
 });
 if(!response.ok)throw Error('Moderation unavailable');
 const data=await response.json();
 if(typeof data.results?.[0]?.flagged!=='boolean')throw Error('Moderation unavailable');
 return data.results[0].flagged===false;
}
const handler=withSupabase({auth:'user'},async(req,ctx)=>{
 if(req.method!=='POST')return answer(req,{error:'Method not allowed'},405);
 const userId=ctx.userClaims?.id;
 const {data:verified,error:authError}=await ctx.supabase.auth.getUser();
 if(authError||!userId||verified.user?.id!==userId||!verified.user.email_confirmed_at||verified.user.is_anonymous)
  return answer(req,{error:'Authentication required'},401);
 let input:{expected_path:unknown;image:unknown};
 try{input=await readBounded(req);}catch{return answer(req,{error:'Invalid request'},400);}
 if(!input||!(input.expected_path===null||owned(userId,input.expected_path))||
    !(input.image===null||typeof input.image==='string'))return answer(req,{error:'Invalid request'},400);
 const admin=ctx.supabaseAdmin,storage=admin.storage.from(BUCKET);
 const {data:profile,error:readError}=await admin.from('cima_public_profiles').select('cover_path').eq('user_id',userId).maybeSingle();
 if(readError||!profile)return answer(req,{error:'Profile unavailable'},409);
 if(profile.cover_path!==input.expected_path)return answer(req,{error:'Profile changed'},409);
 let next:string|null=null;
 if(input.image!==null){
  let bytes:Uint8Array;
  try{bytes=normalizeImage(input.image);}catch{return answer(req,{error:'Invalid image'},400);}
  const {data:allowed,error:rateError}=await admin.rpc('cima_profile_cover_reserve',{p_user_id:userId});
  if(rateError)return answer(req,{error:'Upload unavailable'},503);
  if(allowed!==true)return answer(req,{error:'Upload limit reached'},429);
  try{if(!await approved(bytes))return answer(req,{error:'Image not approved'},422);}
  catch{return answer(req,{error:'Moderation unavailable'},503);}
  next=userId+'/'+crypto.randomUUID()+'.jpg';
  // Service role is the sole writer; no untrusted image is ever stored.
  const uploaded=await storage.upload(next,bytes,{contentType:'image/jpeg',cacheControl:'0',upsert:false});
  if(uploaded.error)return answer(req,{error:'Upload unavailable'},503);
 }
 let update=admin.from('cima_public_profiles').update({cover_path:next}).eq('user_id',userId);
 update=input.expected_path===null?update.is('cover_path',null):update.eq('cover_path',input.expected_path);
 const saved=await update.select('cover_path').maybeSingle();
 if(saved.error||!saved.data||saved.data.cover_path!==next){
  // If the request outcome is uncertain, do not remove an object which might
  // have been committed; an orphan audit can remove it later.
  if(next&&!saved.error&&!saved.data)await storage.remove([next]).catch(()=>{});
  return answer(req,{error:'Profile changed or update unavailable'},409);
 }
 if(owned(userId,input.expected_path))await storage.remove([input.expected_path]).catch(()=>{});
 return answer(req,{cover_path:next},200);
});
Deno.serve(req=>req.method==='OPTIONS'?new Response(null,{status:204,headers:headers(req)}):handler(req));
