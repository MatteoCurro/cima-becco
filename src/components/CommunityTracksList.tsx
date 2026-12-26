import {useCallback,useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {IndexResultRow} from '../cimabecco-v1';
import {activityName} from '../lib/communityTracks';
type Row={id:string;title:string;description:string;activity:string;owner_name:string};
export function CommunityTracksList({activities,query='',atlasSlug}:{activities?:readonly string[];query?:string;atlasSlug?:string}){
 const [rows,setRows]=useState<Row[]>([]),[more,setMore]=useState(false),[busy,setBusy]=useState(false);
 const key=(activities??[]).join(',');
 const fetchPage=useCallback(async(offset:number)=>{setBusy(true);try{const {data,error}=await supabase.rpc('cima_community_public_tracks',{p_activity:key?key.split(','):null,p_offset:offset,p_atlas_slug:atlasSlug??null});if(error||!Array.isArray(data))return;setRows(old=>offset?[...old,...data]:data);setMore(data.length===50);}catch{/* Sezione facoltativa non disponibile. */}finally{setBusy(false);}},[key,atlasSlug]);
 useEffect(()=>{setRows([]);setMore(false);void fetchPage(0);},[fetchPage]);
 const filtered=rows.filter(row=>(row.title+' '+row.owner_name).toLocaleLowerCase('it-IT').includes(query.toLocaleLowerCase('it-IT').trim()));
 if(!filtered.length&&!more)return null;
 return <section className="cbv1-index"><h2>Tracce della community</h2><p>{atlasSlug?'Associazione indicata dagli autori; non è una verifica del tracciato.':'Attività condivise dagli utenti, distinte dagli itinerari dell’Atlante.'}</p><ol className="cbv1-index__results">{filtered.map(row=><li className="cbv1-index__result" key={row.id}><IndexResultRow href={'/#attivita/'+row.id} title={row.title} eyebrow={activityName(row.activity)+' · COMMUNITY'} summary={'Condivisa da '+row.owner_name}/></li>)}</ol>
 {more&&<button className="cbv1-index__more" disabled={busy} onClick={()=>void fetchPage(rows.length)}>Mostra altre tracce community</button>}</section>;
}
