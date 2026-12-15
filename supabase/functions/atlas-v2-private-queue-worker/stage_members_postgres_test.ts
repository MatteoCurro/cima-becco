import postgres from 'npm:postgres@3.4.5';
import {jsonArrayParameter} from './stage_members.ts';
Deno.test('release JSONB parameters reach PostgreSQL as arrays for all three recordsets, including cumulative release',async()=>{
 const url=Deno.env.get('ATLAS_TEST_DATABASE_URL');
 if(!url)throw Error('local database required');
 const sql=postgres(url,{prepare:false,max:1});
 try{
  await sql.begin(async tx=>{
   const rows=Array.from({length:650},(_,i)=>({entity_id:crypto.randomUUID(),request_id:crypto.randomUUID(),atlas_id:'c2c:waypoint:'+(i+1),public_path:'/cime/monte-'+i+'/',draft_path:'/cime/c2c-'+(i+1)+'/'}));
   const arg=jsonArrayParameter(tx,rows);
   const [proof]=await tx.unsafe("select count(*)::int as n from jsonb_to_recordset($1::jsonb) as a(entity_id uuid,atlas_id text,public_path text)",[arg]);
   const [clashes]=await tx.unsafe("select count(*)::int as n from jsonb_to_recordset($1::jsonb) as a(entity_id uuid,public_path text)",[jsonArrayParameter(tx,rows)]);
   await tx.unsafe("create temp table members (sha text,request_id uuid,entity_id uuid,public_path text,draft_path text) on commit drop");
   const inserted=await tx.unsafe("insert into members select $1,m.request_id,m.entity_id,m.public_path,m.draft_path from jsonb_to_recordset($2::jsonb) as m(request_id uuid,entity_id uuid,public_path text,draft_path text) returning request_id",["fixture",jsonArrayParameter(tx,rows)]);
   if(proof.n!==rows.length||clashes.n!==rows.length||inserted.length!==rows.length)throw Error('recordset cardinality mismatch');
   const [empty]=await tx.unsafe("select count(*)::int as n from jsonb_to_recordset($1::jsonb) as a(entity_id uuid)",[jsonArrayParameter(tx,[])]);
   if(empty.n!==0)throw Error('empty array mismatch');
  });
 }finally{await sql.end();}
});
