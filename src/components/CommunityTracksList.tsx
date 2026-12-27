import {useCallback,useEffect,useState} from 'react';
import {supabase} from '../lib/api';
import {IndexResultRow} from '../cimabecco-v1';
import {activityName,displayCommunityTitle} from '../lib/communityTracks';
import {ProfileTrackPhoto} from './ProfileTrackPhoto';
type Row={id:string;title:string;description:string;activity:string;owner_name:string};
export function CommunityTracksList({activities,query='',atlasSlug}:{activities?:readonly string[];query?:string;atlasSlug?:string}){
 const [rows,setRows]=useState<Row[]>([]),[more,setMore]=useState(false),[busy,setBusy]=useState(false);
 const [photos,setPhotos]=useState<{id:string;track_id:string;storage_path:string;caption:string}[]>([]);
 const key=(activities??[]).join(',');
 const fetchPage=useCallback(async(offset:number)=>{setBusy(true);try{const {data,error}=await supabase.rpc('cima_community_public_tracks',{p_activity:key?key.split(','):null,p_offset:offset,p_atlas_slug:atlasSlug??null});if(error||!Array.isArray(data))return;setRows(old=>offset?[...old,...data]:data);setMore(data.length===50);}catch{/* Sezione facoltativa non disponibile. */}finally{setBusy(false);}},[key,atlasSlug]);
 useEffect(()=>{setRows([]);setMore(false);void fetchPage(0);},[fetchPage]);
 useEffect(()=>{let active=true;if(!atlasSlug||!rows.length){setPhotos([]);return;}void supabase.from('cima_community_track_photos').select('id,track_id,storage_path,caption').in('track_id',rows.slice(0,40).map(r=>r.id)).eq('status','approved').limit(12).then(({data,error})=>{if(active)setPhotos(error?[]:(data??[]));});return()=>{active=false;};},[atlasSlug,rows]);
 const filtered=rows.filter(row=>(displayCommunityTitle(row.title)+' '+row.owner_name).toLocaleLowerCase('it-IT').includes(query.toLocaleLowerCase('it-IT').trim()));
 if(!filtered.length&&!more)return null;
 return <section className="cbv1-index"><h2>Tracce della community</h2><p>{atlasSlug?'Collegamento proposto automaticamente o indicato dall’autore; non è una verifica del tracciato.':'Attività condivise dagli utenti, distinte dagli itinerari dell’Atlante.'}</p>{photos.length>0&&<div className="cb-profile-tracks" aria-label="Foto della community">{photos.map(p=><a className="cb-profile-track" key={p.id} href={'/#attivita/'+p.track_id}><ProfileTrackPhoto path={p.storage_path}/><small>{p.caption||'Foto della community'}</small></a>)}</div>}<ol className="cbv1-index__results">{filtered.map(row=><li className="cbv1-index__result" key={row.id}><IndexResultRow href={'/#attivita/'+row.id} title={displayCommunityTitle(row.title)} eyebrow={activityName(row.activity)+' · COMMUNITY'} summary={'Condivisa da '+row.owner_name}/></li>)}</ol>
 {more&&<button className="cbv1-index__more" disabled={busy} onClick={()=>void fetchPage(rows.length)}>Mostra altre tracce community</button>}</section>;
}
