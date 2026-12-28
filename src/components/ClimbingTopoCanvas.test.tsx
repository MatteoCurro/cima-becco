import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {ClimbingTopoCanvas} from './ClimbingTopoCanvas';
import type {TopoPointV2} from '../lib/climbingTopoV2';

const crop={x:0,y:0,width:1,height:1};
const base:TopoPointV2[]=[
  {x:.15,y:.8,marker:null,dottedNext:false,segmentId:'segment-a'},
  {x:.55,y:.2,marker:'A',dottedNext:false,segmentId:'segment-b'},
];
const rect={left:0,top:0,right:100,bottom:100,width:100,height:100,
  x:0,y:0,toJSON:()=>({})} as DOMRect;
function pointer(el:Element,type:string,id:number,x:number,y:number){
  const event=new MouseEvent(type,{bubbles:true,cancelable:true,
    clientX:x,clientY:y,button:0});
  Object.defineProperty(event,'pointerId',{value:id});
  fireEvent(el,event);
}
function setup(props:Partial<Parameters<typeof ClimbingTopoCanvas>[0]>={}){
  const handlers={
    onAdd:vi.fn(),onMove:vi.fn(),onRemove:vi.fn(),onSelect:vi.fn(),
  };
  const rendered=render(<ClimbingTopoCanvas
    imageUrl="https://commons.wikimedia.org/wiki/Special:FilePath/Foto_A.jpg"
    commonsFile="Foto_A.jpg" crop={crop} points={base}
    mode="draw" selectedIndex={null} {...handlers} {...props}/>);
  const img=screen.getByRole('img',{name:/Parete da annotare/});
  Object.defineProperty(img,'naturalWidth',{configurable:true,value:1200});
  Object.defineProperty(img,'naturalHeight',{configurable:true,value:800});
  fireEvent.load(img);
  const svg=screen.getByRole('group',{name:'Disegna e modifica le linee sulla fotografia'}) as unknown as SVGSVGElement;
  svg.setPointerCapture=vi.fn();
  svg.getBoundingClientRect=()=>rect;
  return {svg,handlers,...rendered};
}
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe('M3 SVG touch and keyboard surface',()=>{
  it('mostra subito una foto già nella cache e permette di riprovare dopo un errore',()=>{
    vi.spyOn(HTMLImageElement.prototype,'complete','get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype,'naturalWidth','get').mockReturnValue(1200);
    vi.spyOn(HTMLImageElement.prototype,'naturalHeight','get').mockReturnValue(800);
    render(<ClimbingTopoCanvas imageUrl="blob:foto" commonsFile="foto.jpg" crop={crop} points={base} mode="draw" selectedIndex={null} onAdd={()=>{}} onMove={()=>{}} onRemove={()=>{}} onSelect={()=>{}}/>);
    expect(screen.queryByText('Caricamento fotografia…')).toBeNull();
    expect(screen.getByRole('group',{name:'Disegna e modifica le linee sulla fotografia'})).not.toBeNull();
    fireEvent.error(screen.getByRole('img',{name:/Parete da annotare/}));
    expect(screen.getByText('Non riusciamo ad aprire la fotografia.')).not.toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Riprova'}));
    expect(screen.getByRole('group',{name:'Disegna e modifica le linee sulla fotografia'})).not.toBeNull();
  });
  it('invita a toccare la foto quando la nuova linea è vuota',()=>{
    setup({points:[]});
    expect(screen.getByText('👆 Tocca la foto dalla base alla cima per disegnare la via')).toBeTruthy();
  });
  it('records a mouse/touch tap using normalized photograph coordinates',()=>{
    const {svg,handlers}=setup();
    pointer(svg,'pointerdown',1,34,72);
    pointer(svg,'pointerup',1,34,72);
    expect(handlers.onAdd).toHaveBeenCalledWith({x:.34,y:.72});
  });
  it('does not insert false points when two fingers pinch to zoom',()=>{
    const {svg,handlers}=setup();
    pointer(svg,'pointerdown',1,25,40);
    pointer(svg,'pointerdown',2,75,40);
    pointer(svg,'pointermove',2,90,40);
    pointer(svg,'pointerup',2,90,40);
    pointer(svg,'pointerup',1,25,40);
    expect(handlers.onAdd).not.toHaveBeenCalled();
    expect(screen.getByText('130%')).not.toBeNull();
  });
  it('moves selected points from keyboard and retains accessible marker labels',()=>{
    const {svg,handlers}=setup({mode:'move',selectedIndex:1});
    const marker=screen.getByRole('button',{name:'Punto 2 · marker A'});
    expect(marker).not.toBeNull();
    fireEvent.keyDown(svg,{key:'ArrowLeft'});
    expect(handlers.onMove).toHaveBeenCalledWith(1,{x:.545,y:.2});
    fireEvent.keyDown(svg,{key:'Delete'});
    expect(handlers.onRemove).toHaveBeenCalledWith(1);
  });
  it('resets the viewport when switching to another Commons image',()=>{
    const {rerender}=setup();
    rerender(<ClimbingTopoCanvas
      imageUrl="https://commons.wikimedia.org/wiki/Special:FilePath/Foto_B.jpg"
      commonsFile="Foto_B.jpg" crop={crop} points={base}
      mode="draw" selectedIndex={null}
      onAdd={()=>{}} onMove={()=>{}} onRemove={()=>{}} onSelect={()=>{}}/>);
    expect(screen.getByRole('img',{name:'Parete da annotare: Foto_B.jpg'})).not.toBeNull();
    expect(screen.getAllByText('100%').length).toBeGreaterThan(0);
  });
});
