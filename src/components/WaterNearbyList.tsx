import {useEffect,useState} from 'react';
import { AtlasIcon } from './AtlasIcon';
import type { AlpineWaterPoint } from '../lib/alpineWater';
import { potabilityLabel } from '../lib/alpineWater';
import { waterDisplayName, waterKindLabel } from '../lib/waterPresentation';
import { WaterPointIcon } from './WaterPointIcon';
import './waterPoints.css';

/** I numeri corrispondono ai marker visibili; nessun hover necessario, anche su mobile. */
export function WaterNearbyList({points,onSelect,selectedSlug}:{
  points:readonly AlpineWaterPoint[];
  onSelect:(slug:string)=>void;
  selectedSlug?:string|null;
}){
  const [showAll,setShowAll]=useState(false);
  useEffect(()=>{if(selectedSlug&&points.findIndex(p=>p.slug===selectedSlug)>=4)setShowAll(true);},[points,selectedSlug]);
  const expanded=showAll;
  const shown=expanded?points:points.slice(0,4);
  return <div className="cb-water-nearby">
    <p className="cb-water-summary"><strong>{points.length} {points.length===1?'punto acqua':'punti acqua'}</strong> nelle vicinanze · {points.filter(p=>p.potable==='yes').length} con potabilità indicata</p>
    <div className="cb-water-legend" aria-label="Tipi di punti acqua">
      {(['fontanella','sorgente','rubinetto'] as const).map(kind=>
        <span key={kind}><WaterPointIcon kind={kind} size={17}/>{waterKindLabel(kind)}</span>)}
      <small>Il simbolo identifica la tipologia, non la potabilità.</small>
    </div>
    <div className="cb-water-nearby-grid">
      {shown.map((point,index)=><button key={point.slug} type="button"
        className={'cb-water-nearby-item'+(selectedSlug===point.slug?' is-selected':'')}
        onClick={()=>onSelect(point.slug)}
        aria-label={'Mostra sulla mappa il punto '+(index+1)+': '+waterDisplayName(point,index+1)+', '+potabilityLabel(point.potable)}
        aria-pressed={selectedSlug===point.slug}>
        <span className="cb-water-marker-index">{index+1}</span>
        <span className={'cb-water-kind-symbol cb-water-kind-symbol--'+point.kind}>
          <WaterPointIcon kind={point.kind}/>
        </span>
        <span className="cb-water-nearby-info">
          <strong>{waterDisplayName(point,index+1)}</strong>
          <small>{waterKindLabel(point.kind)} · {potabilityLabel(point.potable)}{point.seasonal?' · stagionale':''}</small>
        </span>
        <span className="cb-water-map-action" aria-hidden="true">Mappa <AtlasIcon name="arrow-up-right" size={14}/></span>
      </button>)}
    </div>
    {points.length>4&&<button type="button" className="cb-water-more" onClick={()=>setShowAll(v=>!v)}>{expanded?'Mostra meno':'Mostra tutti i punti acqua ('+points.length+')'}</button>}
  </div>;
}
