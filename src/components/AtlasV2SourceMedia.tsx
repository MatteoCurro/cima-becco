import {useState} from 'react';
import {candidateSourceImages,type SourceImage} from '../lib/atlasV2Workspace';
function Preview({photo}:{photo:SourceImage}){
 const [failed,setFailed]=useState(false);
 return <article>{failed?<p>Anteprima non disponibile</p>:<img src={photo.url} alt={photo.label} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>}<strong>{photo.label}</strong><small>{photo.author??'Autore non indicato'} · {photo.license}</small>{photo.source&&/^https:\/\//.test(photo.source)&&<a href={photo.source} target="_blank" rel="noopener noreferrer">Fonte</a>}</article>;
}
export function AtlasV2SourceMedia({payload}:{payload:Record<string,unknown>}){
 const images=candidateSourceImages(payload);
 return <section aria-label="Immagini di fonte"><h3>Immagini di fonte · {images.length}</h3>{images.length?<div className="cb-photo-topo-photo-picker">{images.map(p=><Preview key={p.url} photo={p}/>)}</div>:<p>Nessuna immagine di fonte con riferimento e licenza disponibili.</p>}</section>;
}
