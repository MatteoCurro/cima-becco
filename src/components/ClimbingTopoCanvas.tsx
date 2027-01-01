import { AtlasIcon } from './AtlasIcon';
/** Shared M3 photo-space SVG surface used by both G1 editor and legacy draft
 * wrapper. No bitmap modification, no geocoordinates, no external editor code.
 */
import {useEffect,useMemo,useRef,useState,type PointerEvent,type KeyboardEvent,
  type WheelEvent} from 'react';
import {topoSvgSegments,
  type TopoPointV2,type TopoCrop} from '../lib/climbingTopoV2';

export type TopoCanvasMode='draw'|'move'|'pan';
export type TopoCanvasOverlay={
  routeId:string;name:string;points:readonly TopoPointV2[];colour?:string;
};
type ActivePointer={x:number;y:number};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const palette=['#e9f4dc','#9bd7fe','#ffd18a','#c7b9f4','#85e2c6'];
export function ClimbingTopoCanvas({imageUrl,commonsFile,points,overlays=[],crop,
  mode,selectedIndex,onSelect,onAdd,onMove,onRemove,disabled=false,wall=false}:{
  imageUrl:string;commonsFile:string;points:readonly TopoPointV2[];
  overlays?:readonly TopoCanvasOverlay[];crop:TopoCrop;mode:TopoCanvasMode;
  selectedIndex:number|null;onSelect:(index:number|null)=>void;
  onAdd:(p:{x:number;y:number})=>void;
  onMove:(index:number,p:{x:number;y:number})=>void;
  onRemove:(index:number)=>void;disabled?:boolean;wall?:boolean;
}){
  const [zoom,setZoom]=useState(1);
  const [pan,setPan]=useState({x:0,y:0});
  const [imageState,setImageState]=useState<{src:string;width:number;height:number;broken:boolean}|null>(null);
  const [attempt,setAttempt]=useState(0);
  const imageRef=useRef<HTMLImageElement>(null);
  const loaded=imageState?.src===imageUrl&&!imageState.broken;
  const broken=imageState?.src===imageUrl&&imageState.broken;
  const naturalSize=loaded?imageState:null;
  const [dragPreview,setDragPreview]=useState<{index:number;x:number;y:number}|null>(null);
  const pointers=useRef(new Map<number,ActivePointer>());
  const gesture=useRef<{
    kind:'tap'|'move'|'pan'|'pinch';startX:number;startY:number;lastX:number;lastY:number;
    index:number|null;distance?:number;startZoom?:number;startPan?:{x:number;y:number};
    moved:boolean;
  }|null>(null);
  const svgRef=useRef<SVGSVGElement>(null);
  useEffect(()=>{
    setZoom(1);setPan({x:0,y:0});
    pointers.current.clear();gesture.current=null;setDragPreview(null);
  },[imageUrl]);
  useEffect(()=>{const img=imageRef.current;if(img?.complete&&img.naturalWidth>0)setImageState({src:imageUrl,width:img.naturalWidth,height:img.naturalHeight,broken:false});},[imageUrl,attempt]);
  // Use SVG client geometry after CSS transforms, so normalized coordinates do
  // not depend on device pixels, screen DPR or the current pinch zoom.
  const at=(x:number,y:number)=>{
    const rect=svgRef.current?.getBoundingClientRect();
    if(!rect||rect.width<=0||rect.height<=0)return null;
    const visible={x:(x-rect.left)/rect.width,y:(y-rect.top)/rect.height};
    return {x:clamp(crop.x+visible.x*crop.width,0,1),
      y:clamp(crop.y+visible.y*crop.height,0,1)};
  };
  const rendered=useMemo(()=>points.map((p,i)=>dragPreview?.index===i
    ?{...p,x:dragPreview.x,y:dragPreview.y}:p),[points,dragPreview]);
  const start=(event:PointerEvent<SVGSVGElement>)=>{
    if(disabled)return;
    const before=pointers.current.size;
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    event.currentTarget.setPointerCapture(event.pointerId);
    if(before>0){
      const ps=[...pointers.current.values()];
      gesture.current={kind:'pinch',startX:(ps[0].x+ps[1].x)/2,startY:(ps[0].y+ps[1].y)/2,lastX:0,lastY:0,
        index:null,moved:true,
        distance:Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y)||1,
        startZoom:zoom,startPan:pan};
      setDragPreview(null);return;
    }
    const node=event.target as Element;
    const markerIndex=node.getAttribute('data-point-index');
    const index=markerIndex!==null?Number(markerIndex):null;
    const kind=mode==='pan'||event.button===1?'pan':
      (mode==='move'||wall)&&index!==null?'move':'tap';
    gesture.current={kind,startX:event.clientX,startY:event.clientY,
      lastX:event.clientX,lastY:event.clientY,index,moved:false,startPan:pan};
    if(index!==null)onSelect(index);
  };
  const move=(event:PointerEvent<SVGSVGElement>)=>{
    if(disabled||!pointers.current.has(event.pointerId))return;
    pointers.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    const g=gesture.current;if(!g)return;
    if(g.kind==='pinch'&&pointers.current.size>=2){
      const ps=[...pointers.current.values()];
      const distance=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y);
      if(wall)setPan({x:(g.startPan?.x??0)+(ps[0].x+ps[1].x)/2-g.startX,y:(g.startPan?.y??0)+(ps[0].y+ps[1].y)/2-g.startY});
      setZoom(clamp((g.startZoom??1)*distance/(g.distance??1),1,5));
      return;
    }
    if(Math.hypot(event.clientX-g.startX,event.clientY-g.startY)>6)g.moved=true;
    if(g.kind==='pan'&&g.moved){
      setPan({x:(g.startPan?.x??0)+event.clientX-g.startX,
        y:(g.startPan?.y??0)+event.clientY-g.startY});
    }else if(g.kind==='move'&&g.index!==null){
      const point=at(event.clientX,event.clientY);
      if(point)setDragPreview({index:g.index,...point});
    }
    g.lastX=event.clientX;g.lastY=event.clientY;
  };
  const finish=(event:PointerEvent<SVGSVGElement>)=>{
    if(!pointers.current.has(event.pointerId))return;
    pointers.current.delete(event.pointerId);
    const g=gesture.current;
    if(g?.kind==='pinch'){
      if(!pointers.current.size)gesture.current=null;
      return; // A pinch never creates an accidental route point.
    }
    gesture.current=null;
    if(!g||disabled)return;
    const p=at(event.clientX,event.clientY);
    if(g.kind==='move'&&g.index!==null&&p&&g.moved){
      onMove(g.index,p);
    }else if(g.kind==='tap'&&!g.moved&&p){
      if(g.index!==null)onSelect(g.index);
      else if(mode==='draw')onAdd(p);
    }
    setDragPreview(null);
  };
  const cancel=(event:PointerEvent<SVGSVGElement>)=>{
    pointers.current.delete(event.pointerId);
    gesture.current=null;setDragPreview(null);
  };
  const keys=(event:KeyboardEvent<SVGSVGElement>)=>{
    if(disabled||selectedIndex===null||(!wall&&mode!=='move'))return;
    const p=points[selectedIndex];if(!p)return;
    const step=event.shiftKey?.025:.005;
    const delta=event.key==='ArrowLeft'?[-step,0]:
      event.key==='ArrowRight'?[step,0]:
      event.key==='ArrowUp'?[0,-step]:
      event.key==='ArrowDown'?[0,step]:null;
    if(delta){event.preventDefault();onMove(selectedIndex,{
      x:clamp(p.x+delta[0],0,1),y:clamp(p.y+delta[1],0,1)});}
    if(event.key==='Delete'||event.key==='Backspace'){
      event.preventDefault();onRemove(selectedIndex);
    }
  };
  const wheel=(event:WheelEvent<HTMLDivElement>)=>{
    if(!event.ctrlKey||disabled)return;
    event.preventDefault();
    setZoom(v=>clamp(v*(event.deltaY<0?1.12:1/1.12),1,5));
  };
  const actualImageSize=naturalSize
    ?naturalSize.width+' × '+naturalSize.height+' px':'';
  const isCropped=crop.x!==0||crop.y!==0||crop.width!==1||crop.height!==1;
  return <section className="cb-topo-v2-canvas" aria-label="Editor topo fotografico">
    <div className="cb-topo-v2-zoom-controls" role="group" aria-label="Zoom fotografia">
      <button type="button" onClick={()=>setZoom(v=>clamp(v*1.25,1,5))}
        disabled={disabled} aria-label="Ingrandisci fotografia"><AtlasIcon name="plus" size={16}/></button>
      <button type="button" onClick={()=>setZoom(v=>clamp(v/1.25,1,5))}
        disabled={disabled} aria-label="Riduci ingrandimento"><AtlasIcon name="minus" size={16}/></button>
      <button type="button" onClick={()=>{setZoom(1);setPan({x:0,y:0});}}
        disabled={disabled} aria-label="Ripristina vista fotografia">100%</button>
      <span>{Math.round(zoom*100)}%</span>
    </div>
    <div className="cb-topo-v2-viewport" onWheel={wheel}>
      {broken?<div role="alert"><p>Non riusciamo ad aprire la fotografia.</p><button type="button" onClick={()=>{setImageState(null);setAttempt(n=>n+1);}}>Riprova</button></div>:
      <div className="cb-topo-v2-surface" style={{
        transform:`translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        width:wall&&naturalSize?`min(100cqw, calc(100cqh * ${naturalSize.width/naturalSize.height}))`:undefined,
        aspectRatio:naturalSize
          ?(naturalSize.width*crop.width)+' / '+(naturalSize.height*crop.height)
          :undefined,
      }}>
        <img key={attempt} ref={imageRef} src={imageUrl} alt={'Parete da annotare: '+commonsFile}
          style={isCropped?{
            position:'absolute',top:0,left:0,
            width:(100/crop.width)+'%',
            transform:`translate(-${crop.x*100}%, -${crop.y*100}%)`,
          }:undefined}
          draggable={false} onLoad={event=>{
            setImageState({src:imageUrl,width:event.currentTarget.naturalWidth,
              height:event.currentTarget.naturalHeight,broken:false});
          }}
          onError={()=>setImageState({src:imageUrl,width:0,height:0,broken:true})}/>
        {loaded&&<svg ref={svgRef} viewBox={`${crop.x*1000} ${crop.y*1000} ${crop.width*1000} ${crop.height*1000}`}
          preserveAspectRatio="none" role="group" aria-label="Disegna e modifica le linee sulla fotografia"
          tabIndex={0} className={'cb-topo-v2-svg is-'+mode}
          onPointerDown={start} onPointerMove={move}
          onPointerUp={finish} onPointerCancel={cancel}
          onKeyDown={keys}>
          {overlays.map((row,i)=><g key={row.routeId} aria-label={row.name}
            opacity=".66" pointerEvents="none">
            {topoSvgSegments(row.points).map(segment=><path key={segment.index}
              d={segment.d} fill="none" stroke={row.colour??palette[i%palette.length]}
              strokeWidth="4" strokeDasharray={segment.dotted?'11 9':undefined}
              strokeLinecap="round"/>)}
          </g>)}
          {topoSvgSegments(rendered).map(segment=><g key={segment.index} pointerEvents="none">
            <path d={segment.d} fill="none" stroke="#122d28" strokeWidth="11"
              strokeLinecap="round" strokeDasharray={segment.dotted?'12 9':undefined}/>
            <path d={segment.d} fill="none" stroke="#ffb747" strokeWidth="6"
              strokeLinecap="round" strokeDasharray={segment.dotted?'12 9':undefined}/>
          </g>)}
          {rendered.map((p,i)=><g key={i}>
            {wall&&<circle data-point-index={i} cx={p.x*1000} cy={p.y*1000} r={22} fill="transparent"/>}
            <circle data-point-index={i} cx={p.x*1000} cy={p.y*1000}
              r={i===selectedIndex?15:11} fill={p.anchorId?'#16573f':'#e45c44'}
              stroke="#fff" strokeWidth={i===selectedIndex?4:3}
              role="button" tabIndex={0} aria-label={'Punto '+(i+1)+(p.marker?' · marker '+p.marker:'')}
              onFocus={()=>onSelect(i)}
              onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(i);}}}/>
            {p.marker&&<text x={p.x*1000} y={p.y*1000+5}
              textAnchor="middle" fill="#fff" fontSize="13" fontWeight="800"
              pointerEvents="none">{p.marker}</text>}
          </g>)}
        </svg>}
      </div>}
      {!wall&&loaded&&mode==='draw'&&points.length===0&&<p className="cb-topo-v2-draw-tip">👆 Tocca la foto dalla base alla cima per disegnare la via</p>}
      {!loaded&&!broken&&<p className="cb-topo-v2-loading" role="status">Caricamento fotografia…</p>}
    </div>
    {!wall&&<small className="cb-topo-v2-help">{actualImageSize&&actualImageSize+' · '}
      Tocca per aggiungere punti. Usa «Sposta» per trascinarli, «Pan» per muovere
      la foto, due dita per ingrandire o ridurre. Ctrl+rotella per lo zoom.
      In modalità Sposta: frecce per regolazioni precise, Canc per eliminare.</small>}
  </section>;
}
