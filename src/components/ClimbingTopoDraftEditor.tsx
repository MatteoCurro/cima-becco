/** Legacy authoring adapter maintained for older integrations.
 * Both v1 and M3 use the SAME image-space SVG/pointer engine. The onDraft
 * callback remains v1-compatible and never publishes to G1 automatically.
 */
import {useEffect,useMemo,useState} from 'react';
import {ClimbingTopoCanvas,type TopoCanvasMode} from './ClimbingTopoCanvas';
import {fromLegacyTopoPath,newTopoHistory,commitTopoHistory,
  undoTopoHistory,redoTopoHistory,
  legacyTopoPathFromV2,type TopoPointV2} from '../lib/climbingTopoV2';
import type {TopoMarker} from '../lib/climbingPhotoTopos';
import './climbingPhotoTopos.css';

export type TopoDraft={osmRouteId:string;commonsFile:string;path:string;
  status:'awaiting-review'};
export function ClimbingTopoDraftEditor({imageUrl,commonsFile,osmRouteId,initialPath,onDraft}:{
  imageUrl:string;commonsFile:string;osmRouteId:string;initialPath?:string;
  onDraft:(draft:TopoDraft)=>void|Promise<void>;
}){
  const [history,setHistory]=useState(()=>newTopoHistory(fromLegacyTopoPath({
    routeId:'cragguide:legacy-draft-adapter',commonsFile,path:initialPath,
  })));
  const [mode,setMode]=useState<TopoCanvasMode>('draw');
  const [marker,setMarker]=useState<TopoMarker>(null);
  const [dotted,setDotted]=useState(false);
  const [smooth,setSmooth]=useState(true);
  const [selectedIndex,setSelectedIndex]=useState<number|null>(null);
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>{
    setHistory(newTopoHistory(fromLegacyTopoPath({
      routeId:'cragguide:legacy-draft-adapter',commonsFile,path:initialPath,
    })));
    setSaved(false);setSelectedIndex(null);
  },[commonsFile,initialPath]);
  const points=history.present.points;
  const path=useMemo(()=>{
    try{return legacyTopoPathFromV2(history.present);}catch{return '';}
  },[history.present]);
  const change=(next:TopoPointV2[])=>{
    setHistory(h=>commitTopoHistory(h,{...h.present,points:next}));
    setSaved(false);setError(null);
  };
  return <section className="cb-photo-topo-section" aria-label="Editor topo v1 compatibile">
    <h3>Disegna la via sulla fotografia</h3>
    <p>Il motore grafico è condiviso con la versione 2. Il formato di questa
      integrazione conserva solo i punti OSM originali: le curve e gli ancoraggi
      avanzati richiedono l’editor v2 del dossier.</p>
    <div className="cb-topo-v2-toolbar">
      {(['draw','move','pan'] as const).map(x=><button type="button" key={x}
        aria-pressed={mode===x} onClick={()=>setMode(x)}>{x==='draw'?'Disegna':
          x==='move'?'Sposta':'Pan'}</button>)}
      <label>Tipo punto <select value={marker??''}
        onChange={e=>setMarker((e.target.value||null) as TopoMarker)}>
        <option value="">Normale</option><option value="A">Sosta</option>
        <option value="B">Spit</option><option value="P">Chiodo</option>
        <option value="S">Cordino</option><option value="U">Incompleta</option>
      </select></label>
      <label><input type="checkbox" checked={dotted} onChange={e=>setDotted(e.target.checked)}/>
        Tratteggiato</label>
      <label><input type="checkbox" checked={smooth} onChange={e=>setSmooth(e.target.checked)}/>
        Curva (solo anteprima v1)</label>
      <button type="button" disabled={!history.past.length}
        onClick={()=>{setHistory(undoTopoHistory);setSaved(false);}}>Annulla</button>
      <button type="button" disabled={!history.future.length}
        onClick={()=>{setHistory(redoTopoHistory);setSaved(false);}}>Ripristina</button>
    </div>
    <ClimbingTopoCanvas imageUrl={imageUrl} commonsFile={commonsFile}
      crop={history.present.crop} mode={mode} points={points}
      selectedIndex={selectedIndex} onSelect={setSelectedIndex}
      disabled={saving}
      onAdd={p=>{
        const next=points.map((point,index)=>smooth&&index===points.length-1
          ?{...point,curveNext:true}:point);
        change([...next,{...p,marker,dottedNext:dotted,curveNext:smooth}]);
      }}
      onMove={(index,p)=>change(points.map((q,i)=>i===index?{...q,...p}:q))}
      onRemove={index=>{change(points.filter((_,i)=>i!==index));setSelectedIndex(null);}}/>
    <p>{points.length} punti · {path?'Tracciato valido':'Servono due punti distinti'}</p>
    <label className="cb-photo-topo-draft-code">Tag OSM <code>wikimedia_commons:path</code>
      <textarea value={path} readOnly rows={3} aria-label="Tracciato fotografico normalizzato"/>
    </label>
    <button type="button" disabled={!path||saving} aria-busy={saving}
      onClick={()=>{
        setSaving(true);setError(null);setSaved(false);
        void Promise.resolve(onDraft({osmRouteId,commonsFile,path,status:'awaiting-review'}))
          .then(()=>setSaved(true))
          .catch(()=>setError('Bozza non salvata. Riprova.'))
          .finally(()=>setSaving(false));
      }}>{saving?'Salvataggio…':'Salva la mia bozza'}</button>
    {saved&&<p role="status" className="cb-climb-editor-success">
      Bozza privata salvata; nessuna pubblicazione automatica.</p>}
    {error&&<p role="alert" className="cb-climb-editor-error">{error}</p>}
  </section>;
}
