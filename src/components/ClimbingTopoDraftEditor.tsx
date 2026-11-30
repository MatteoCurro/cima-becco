/** Internal-only authoring primitive. Not mounted on public pages.
 * Drafts use the standard OSM wikimedia_commons:path coordinate notation.
 * Existing source imagery and OSM objects are never changed by this component.
 * Advanced editing remains available in OpenClimbing's original GPL editor.
 */
import {useEffect,useMemo,useState,type MouseEvent} from 'react';
import {decodeTopoPath,encodeTopoPath} from '../lib/climbingTopoPath';
import type {TopoMarker,TopoPoint} from '../lib/climbingPhotoTopos';
import './climbingPhotoTopos.css';

export type TopoDraft={osmRouteId:string;commonsFile:string;path:string;
  status:'awaiting-review'};
export function ClimbingTopoDraftEditor({imageUrl,commonsFile,osmRouteId,initialPath,onDraft}:{
  imageUrl:string;commonsFile:string;osmRouteId:string;initialPath?:string;
  onDraft:(draft:TopoDraft)=>void|Promise<void>;
}){
  const [points,setPoints]=useState<TopoPoint[]>(()=>decodeTopoPath(initialPath??''));
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>{setPoints(decodeTopoPath(initialPath??''));setSaved(false);},[initialPath]);
  const [marker,setMarker]=useState<TopoMarker>(null);
  const [dotted,setDotted]=useState(false);
  const path=useMemo(()=>{
    try{return encodeTopoPath(points);}catch{return '';}
  },[points]);
  const addPoint=(event:MouseEvent<SVGSVGElement>)=>{
    const rect=event.currentTarget.getBoundingClientRect();
    if(!rect.width||!rect.height||points.length>=160)return;
    const x=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));
    const y=Math.min(1,Math.max(0,(event.clientY-rect.top)/rect.height));
    setSaved(false);
    setPoints(current=>[...current,{x,y,marker,dottedNext:dotted}]);
  };
  const openclimbing=/^osm:(node|way|relation):([1-9][0-9]+)$/.exec(osmRouteId);
  return <section className="cb-photo-topo-section" aria-label="Editor di bozza topo">
    <h3>Disegna una via sulla fotografia</h3>
    <p>Traccia una linea toccando o cliccando la foto. La bozza rimane privata finché non viene revisionata; non aggiorna OpenStreetMap.</p>
    <div className="cb-photo-topo-editor-toolbar">
      <label>Tipo di punto
        <select value={marker??''} onChange={event=>setMarker(
          (event.target.value||null) as TopoMarker)}>
          <option value="">Normale</option>
          <option value="B">Spit</option><option value="A">Sosta</option>
          <option value="P">Chiodo</option><option value="S">Cordino</option>
          <option value="U">Linea incompleta</option>
        </select>
      </label>
      <label><input type="checkbox" checked={dotted} onChange={event=>setDotted(event.target.checked)}/>
        Segmento seguente tratteggiato</label>
      <button type="button" disabled={!points.length}
        onClick={()=>setPoints(old=>old.slice(0,-1))}>Annulla punto</button>
      <button type="button" disabled={!points.length} onClick={()=>setPoints([])}>Azzera</button>
    </div>
    <div className="cb-photo-topo-stage cb-photo-topo-draft-stage">
      <img src={imageUrl} alt={'Foto da annotare: '+commonsFile} />
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none"
        onClick={addPoint} aria-label="Clicca sulla fotografia per aggiungere punti alla linea">
        {points.slice(1).map((p,i)=>{
          const a=points[i];
          return <line key={i} x1={a.x*1000} y1={a.y*1000} x2={p.x*1000} y2={p.y*1000}
            stroke="#f7d563" strokeWidth={5} strokeLinecap="round"
            strokeDasharray={a.dottedNext?'12 12':undefined}/>;
        })}
        {points.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r={8}
          fill={p.marker?'#ef8b42':'#174e3b'} stroke="white" strokeWidth={3}/>)}
      </svg>
    </div>
    <p>{points.length} punti · {path?'Tracciato pronto come bozza':'Servono due punti distinti'}</p>
    <label className="cb-photo-topo-draft-code">Tag OSM <code>wikimedia_commons:path</code>
      <textarea value={path} readOnly rows={3} aria-label="Tracciato nel formato OpenClimbing"/>
    </label>
    <button type="button" disabled={!path||saving} aria-busy={saving}
      onClick={()=>{setSaving(true);setError(null);setSaved(false);
        void Promise.resolve(onDraft({osmRouteId,commonsFile,path,status:'awaiting-review'}))
          .then(()=>setSaved(true))
          .catch(()=>setError('La bozza non è stata salvata. Riprova.'))
          .finally(()=>setSaving(false));
      }}>{saving?'Salvataggio…':'Salva la mia bozza'}</button>
    {saved&&<p className="cb-climb-editor-success" role="status">Bozza privata salvata sul tuo account. Sarà disponibile anche su altri dispositivi.</p>}
    {error&&<p className="cb-climb-editor-error" role="alert">{error}</p>}
    {openclimbing&&<p>Per la modifica direttamente su OSM, usa
      {' '}<a href={'https://openclimbing.org/it/'+openclimbing[1]+'/'+openclimbing[2]}
      target="_blank" rel="noreferrer">l'editor originale OpenClimbing</a>.</p>}
  </section>;
}
