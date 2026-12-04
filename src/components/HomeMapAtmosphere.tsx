import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {HomeMapWeather} from '../lib/homeMapWeather';

type Variant=Pick<HomeMapWeather,'mode'|'light'>;
type Frame=Variant&{id:string;center:string;visible:boolean};
type Layers={current:Frame|null;previous:Frame|null;reset:boolean};
const cleanupDelay=660;
const resetDelay=240;
const reducedQuery='(prefers-reduced-motion: reduce)';
const frame=(center:string,data:Variant,visible:boolean):Frame=>
  ({...data,center,id:center+'|'+data.mode+':'+data.light,visible});

/** Up to two layers; valid updates in one cell crossfade. A location change
 * fades only to neutral, never from that cell's weather into another's. The
 * parent unmounts immediately in 2D and when the WebGL renderer is unavailable. */
export function HomeMapAtmosphere({center,data}:{center:string|null;data:Variant|null}){
  const root=useRef<HTMLDivElement>(null);
  const [reduced,setReduced]=useState(()=>window.matchMedia(reducedQuery).matches);
  const [layers,setLayers]=useState<Layers>(()=>({
    current:center&&data?frame(center,data,reduced):null,previous:null,reset:false,
  }));
  const mode=data?.mode,light=data?.light;
  useEffect(()=>{
    const preference=window.matchMedia(reducedQuery);
    const change=()=>setReduced(preference.matches);
    preference.addEventListener('change',change);
    return()=>preference.removeEventListener('change',change);
  },[]);
  useLayoutEffect(()=>{
    setLayers(old=>{
      const next=center&&mode&&light?frame(center,{mode,light},reduced):null;
      if(reduced)return old.current?.id===next?.id&&(!next||old.current?.visible)&&!old.previous
        ?old:{current:next,previous:null,reset:false};
      if(!next)return old.current?{current:null,previous:old.current,reset:true}:old;
      if(old.current?.id===next.id)return old;
      return {current:next,previous:old.current?.center===center?old.current:null,reset:false};
    });
  },[center,mode,light,reduced]);
  const id=layers.current?.id,previousId=layers.previous?.id,currentVisible=layers.current?.visible;
  useLayoutEffect(()=>{
    if(reduced||!id)return;
    let second=0;
    const first=window.requestAnimationFrame(()=>{
      // Separate commits so CSS transitions from an actually rendered zero.
      second=window.requestAnimationFrame(()=>setLayers(old=>!old.current||old.current.id!==id||old.current.visible
        ?old:{...old,current:{...old.current,visible:true}}));
    });
    return()=>{window.cancelAnimationFrame(first);window.cancelAnimationFrame(second);};
  },[id,reduced]);
  useLayoutEffect(()=>{
    if(reduced||!previousId||(!layers.reset&&!currentVisible))return;
    // Do not dispose or start fading the old layer until the incoming layer
    // can start on the same frame, even when the device is rendering slowly.
    const timer=window.setTimeout(()=>setLayers(old=>old.previous?.id!==previousId
      ?old:{...old,previous:null}),layers.reset?resetDelay:cleanupDelay);
    return()=>window.clearTimeout(timer);
  },[previousId,currentVisible,layers.reset,reduced]);
  const active=reduced?(center&&data?frame(center,data,true):null):layers.current;
  const previous=reduced?null:layers.previous;
  const hasLayers=Boolean(active||previous);
  useEffect(()=>{
    const node=root.current;
    if(!node||reduced)return;
    let inView=true;
    const sync=()=>{node.dataset.animate=String(inView&&!document.hidden);};
    const observer=new IntersectionObserver(entries=>{
      inView=entries[0]?.isIntersecting??false;
      sync();
    });
    observer.observe(node);
    document.addEventListener('visibilitychange',sync);
    sync();
    return()=>{observer.disconnect();document.removeEventListener('visibilitychange',sync);};
  },[hasLayers,reduced]);
  if(!hasLayers)return null;
  const draw=(layer:Frame,phase:string)=><div key={layer.id} className="cbv1-home-atmosphere-layer"
    data-phase={phase} data-climate={layer.mode} data-light={layer.light}>
    {(layer.mode==='snow'||layer.mode==='rain')&&<i className="cbv1-home-weather-mask"/>}
  </div>;
  return <div ref={root} className="cbv1-home-atmosphere" data-climate={mode}
    data-light={light} aria-hidden="true">
    {previous&&draw(previous,layers.reset?'resetting':currentVisible?'leaving':'holding')}
    {active&&draw(active,reduced?'static':active.visible?'visible':'entering')}
  </div>;
}
