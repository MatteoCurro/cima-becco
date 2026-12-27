import {useCallback,useEffect,useMemo,useState} from 'react';
import {supabase} from '../lib/api';
import {IndexResultRow} from '../cimabecco-v1';
import {activityName,displayCommunityTitle} from '../lib/communityTracks';
import {ProfileTrackPhoto} from './ProfileTrackPhoto';
type Row={id:string;title:string;description:string;activity:string;owner_name:string};
type Photo={id:string;track_id:string;storage_path:string;caption:string};
/** User contributions stay separate from curated atlas entries. */
export function CommunityTracksList({activities,query='',atlasSlug}:{activities?:readonly string[];query?:string;atlasSlug?:string}){
 const [rows,setRows]=useState<Row[]>([]),[more,setMore]=useState(false),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState(false);
 const [photos,setPhotos]=useState<Photo[]>([]);
 const key=(activities??[]).join(',');
 const fetchPage=useCallback(async(offset:number)=>{setBusy(true);try{const {data,error}=await supabase.rpc('cima_community_public_tracks',{p_activity:key?key.split(','):null,p_offset:offset,p_atlas_slug:atlasSlug??null});if(error||!Array.isArray(data))return;setRows(old=>offset?[...old,...data]:data);setMore(data.length===50);}catch{/* Atlante remains available if community is unavailable. */}finally{setBusy(false);}},[key,atlasSlug]);
 useEffect(()=>{setRows([]);setMore(false);setExpanded(false);void fetchPage(0);},[fetchPage]);
 const filtered=useMemo(()=>rows.filter(row=>(displayCommunityTitle(row.title)+' '+row.owner_name).toLocaleLowerCase('it-IT').includes(query.toLocaleLowerCase('it-IT').trim())),[rows,query]);
 const shown=expanded?filtered:filtered.slice(0,3);
 const ids=shown.map(r=>r.id).join(',');
 useEffect(()=>{let active=true;if(!ids){setPhotos([]);return;}void supabase.from('cima_community_track_photos').select('id,track_id,storage_path,caption').in('track_id',ids.split(',')).eq('status','approved').order('created_at',{ascending:true}).limit(200).then(({data,error})=>{if(active)setPhotos(error?[]:(data??[]));});return()=>{active=false;};},[ids]);
 const covers=useMemo(()=>{const result=new Map<string,Photo>();for(const p of photos)if(!result.has(p.track_id))result.set(p.track_id,p);return result;},[photos]);
 if(!filtered.length&&!more)return null;
 return <section className="cbv1-index cb-community-index" aria-label="Tracce della community"><div className="cb-community-index__heading"><div><small>DALLE PERSONE DEL BECCO</small><h2>Tracce della community</h2></div><a href="/#account/tracce">Condividi una traccia ↗</a></div><p>{atlasSlug?'Associazione proposta o indicata dall’autore: non è una verifica del tracciato.':'Percorsi condivisi dagli utenti, distinti dalle schede dell’Atlante. La ricerca usa titolo e autore.'}</p><ol className="cbv1-index__results">{shown.map(row=>{const cover=covers.get(row.id);return <li className="cbv1-index__result" key={row.id}><IndexResultRow href={'/#attivita/'+row.id} title={displayCommunityTitle(row.title)} eyebrow={activityName(row.activity)+' · COMMUNITY'} summary={'di '+row.owner_name} media={cover?<ProfileTrackPhoto path={cover.storage_path}/>:undefined}/></li>;})}</ol>
 {!expanded&&(filtered.length>3||more)&&<button className="cbv1-index__more" type="button" onClick={()=>setExpanded(true)}>Mostra altre tracce community</button>}
 {expanded&&more&&<button className="cbv1-index__more" type="button" disabled={busy} onClick={()=>void fetchPage(rows.length)}>{busy?'Caricamento…':'Carica altre tracce community'}</button>}</section>;
}
