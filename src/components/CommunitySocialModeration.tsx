import {useEffect,useState} from 'react';
import {supabase} from '../lib/api';
type Report={id:string;reporter_id:string;reported_id:string;message_id:string|null;reason:string;created_at:string;resolved_at:string|null};
export function CommunitySocialModeration(){
 const [reports,setReports]=useState<Report[]>([]),[bodies,setBodies]=useState<Record<string,string>>({}),[error,setError]=useState('');
 const load=async()=>{const {data,error}=await supabase.from('cima_social_reports').select('id,reporter_id,reported_id,message_id,reason,created_at,resolved_at').is('resolved_at',null).order('created_at',{ascending:false}).limit(100);
  if(error){setError('Segnalazioni community non disponibili.');return;}const rows=(data??[]) as Report[];setReports(rows);const ids=rows.flatMap(r=>r.message_id?[r.message_id]:[]);
  if(ids.length){const result=await supabase.from('cima_private_messages').select('id,body').in('id',ids);if(!result.error)setBodies(Object.fromEntries((result.data??[]).map(r=>[r.id,r.body])));}
 };
 useEffect(()=>{void load();},[]);
 const resolve=async(id:string)=>{const {data,error}=await supabase.from('cima_social_reports').update({resolved_at:new Date().toISOString()}).eq('id',id).select('id');if(error||!data?.length)setError('Aggiornamento non riuscito.');else await load();};
 return <section className="ac-card"><h2>Segnalazioni messaggi</h2><p>Solo i messaggi esplicitamente segnalati sono visibili qui.</p>{error&&<p role="alert">{error}</p>}{!reports.length&&!error&&<p>Nessuna segnalazione aperta.</p>}
 {reports.map(r=><article key={r.id}><h3>Segnalazione del {new Date(r.created_at).toLocaleString('it-IT')}</h3><p>{r.reason}</p>{r.message_id&&bodies[r.message_id]&&<blockquote>{bodies[r.message_id]}</blockquote>}<small>Utente segnalato: {r.reported_id}</small><p><button className="ac-btn soft" onClick={()=>void resolve(r.id)}>Segna come esaminata</button></p></article>)}
 </section>;
}
