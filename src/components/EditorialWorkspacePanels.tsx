import {useId,useState,type ReactNode} from 'react';

type Panel={id:string;label:string;content:ReactNode};
export function EditorialWorkspacePanels({panels,initial,label}:{
  panels:readonly Panel[];initial:string;label:string;
}) {
  const instance=useId();
  const first=panels.some(panel=>panel.id===initial)?initial:panels[0]?.id;
  const [chosen,setChosen]=useState(first);
  const [visited,setVisited]=useState<ReadonlySet<string>>(()=>new Set(first?[first]:[]));
  const active=panels.some(panel=>panel.id===chosen)?chosen:first;
  return <>
    <div className="cb-editorial-workspace__tabs" role="group" aria-label={label}>
      {panels.map(panel=><button key={panel.id} id={instance+'-tab-'+panel.id} type="button"
        className="btn btn-light" aria-pressed={active===panel.id} aria-controls={instance+'-'+panel.id}
        onClick={()=>{setChosen(panel.id);setVisited(previous=>previous.has(panel.id)?previous:new Set([...previous,panel.id]));}}>
        {panel.label}
      </button>)}
    </div>
    {panels.map(panel=><div key={panel.id} id={instance+'-'+panel.id} hidden={panel.id!==active}>
      {(panel.id===active||visited.has(panel.id))&&panel.content}
    </div>)}
  </>;
}
