import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {ClimbingTopoEditorV2} from './ClimbingTopoEditorV2';
import type {ApprovedTopoPhoto} from '../lib/climbingPhotoTopos';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
import {fromLegacyTopoPath} from '../lib/climbingTopoV2';

const calls=vi.hoisted(()=>({
  list:vi.fn(),save:vi.fn(),revisions:vi.fn(),
}));
vi.mock('../lib/climbingUserActivity',()=>({
  listMyTopoPhotoDrafts:(...args:unknown[])=>calls.list(...args),
  saveMyClimbingTopoV2:(...args:unknown[])=>calls.save(...args),
  listMyTopoRevisions:(...args:unknown[])=>calls.revisions(...args),
}));
// Render the real M3 session and tools without external imagery. The canvas
// production implementation is tested separately for projection/gestures.
vi.mock('./ClimbingTopoCanvas',()=>({
  ClimbingTopoCanvas:({points,onAdd,onMove,onRemove}:{
    points:readonly {x:number;y:number}[];
    onAdd:(p:{x:number;y:number})=>void;
    onMove:(index:number,p:{x:number;y:number})=>void;
    onRemove:(index:number)=>void;
  })=><div data-testid="photo-canvas">
    <output data-testid="point-count">{points.length}</output>
    <button type="button" onClick={()=>onAdd({x:.4,y:.65})}>Simula tap sulla foto</button>
    <button type="button" onClick={()=>onMove(0,{x:.12,y:.72})}>Simula drag del punto</button>
    <button type="button" onClick={()=>onRemove(0)}>Simula rimozione</button>
  </div>,
}));
const basePoints=[{x:.1,y:.9,marker:null,dottedNext:false},
  {x:.7,y:.1,marker:'A' as const,dottedNext:false}];
const photo:ApprovedTopoPhoto={
  commonsFile:'Parete_Nord.jpg',
  media:{author:'Autore Commons',license:'CC-BY-4.0',
    licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
    sourcePageUrl:'https://commons.wikimedia.org/wiki/File:Parete_Nord.jpg',
    reviewedAt:'2026-11-30'},
  routes:[{
    curatedRouteId:'cragguide:via-uno',osmRouteId:'osm:node:123',
    name:'Via Uno',gradeReported:'6b',points:basePoints,
    evidenceUrl:'https://www.openstreetmap.org/node/123',
  },{
    curatedRouteId:'cragguide:via-due',osmRouteId:'osm:node:124',
    name:'Via Due',gradeReported:'6c',points:[
      {x:.3,y:.9,marker:null,dottedNext:false},
      {x:.8,y:.15,marker:'A',dottedNext:false},
    ],evidenceUrl:'https://www.openstreetmap.org/node/124',
  }],
};
const routes=[
  {id:'cragguide:via-uno',name:'Via Uno',kind:'route',gradeReported:'6b'},
  {id:'cragguide:via-due',name:'Via Due',kind:'route',gradeReported:'6c'},
] as CuratedClimbingRow[];
beforeEach(()=>{
  calls.list.mockReset().mockResolvedValue(new Map());
  calls.save.mockReset().mockResolvedValue(1);
  calls.revisions.mockReset().mockResolvedValue([]);
});
afterEach(()=>cleanup());
describe('M3 photographic authoring integration and isolation',()=>{
  it('edits multiple G1 routes on the same Commons photo without losing unsaved edits',async()=>{
    const {rerender}=render(<ClimbingTopoEditorV2 photo={photo} routes={routes}
      userId="account-1" onDone={()=>{}}/>);
    expect((await screen.findByTestId('point-count')).textContent).toBe('2');
    fireEvent.click(screen.getByRole('button',{name:'Simula tap sulla foto'}));
    expect(screen.getByTestId('point-count').textContent).toBe('3');
    fireEvent.change(screen.getByLabelText('Via da modificare'),{
      target:{value:'cragguide:via-due'},
    });
    expect(screen.getByTestId('point-count').textContent).toBe('2');
    fireEvent.click(screen.getByRole('button',{name:'Simula tap sulla foto'}));
    expect(screen.getByTestId('point-count').textContent).toBe('3');
    fireEvent.change(screen.getByLabelText('Via da modificare'),{
      target:{value:'cragguide:via-uno'},
    });
    expect(screen.getByTestId('point-count').textContent).toBe('3');
    rerender(<ClimbingTopoEditorV2 photo={{...photo,routes:[...photo.routes]}}
      routes={[...routes]} userId="account-1" onDone={()=>{}}/>);
    await act(async()=>Promise.resolve());
    expect(screen.getByTestId('point-count').textContent).toBe('3');
    expect(calls.list).toHaveBeenCalledTimes(1);
  });
  it('supports undo redo then persists private v2 revision rather than public G1 changes',async()=>{
    render(<ClimbingTopoEditorV2 photo={photo} routes={routes}
      userId="account-1" onDone={()=>{}}/>);
    await screen.findByTestId('point-count');
    expect((screen.getByLabelText('Curve morbide') as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button',{name:'Simula tap sulla foto'}));
    const undo=screen.getByRole('button',{name:/^Annulla$/});
    const redo=screen.getByRole('button',{name:/^Ripristina$/});
    expect(undo.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(redo.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(undo);
    expect(screen.getByTestId('point-count').textContent).toBe('2');
    fireEvent.click(redo);
    expect(screen.getByTestId('point-count').textContent).toBe('3');
    fireEvent.click(screen.getByRole('button',{name:'Salva nuova revisione privata'}));
    await waitFor(()=>expect(calls.save).toHaveBeenCalledTimes(1));
    expect(calls.save.mock.calls[0][0]).toMatchObject({
      schema:'cimabecco.climbing-photo-topo-draft.v2',
      routeId:'cragguide:via-uno',commonsFile:'Parete_Nord.jpg',
      points:[{x:.1,y:.9},{x:.7,y:.1},{x:.4,y:.65,curveNext:true}],
    });
    expect(calls.save.mock.calls[0][0].points[1].curveNext).toBe(true);
    expect(calls.save.mock.calls[0][1]).toBe(0);
    expect(await screen.findByText(/revisione 1/)).not.toBeNull();
  });
  it('dopo la pubblicazione permette di aggiungere un’altra via alla stessa foto',async()=>{
    const addAnother=vi.fn();
    render(<ClimbingTopoEditorV2 photo={photo} routes={routes} userId="account-1" imageUrl="blob:foto" onDone={()=>{}} onAddAnother={addAnother}/>);
    await screen.findByTestId('point-count');
    fireEvent.click(screen.getByRole('button',{name:'Simula tap sulla foto'}));
    fireEvent.click(screen.getByRole('button',{name:'Pubblica linea'}));
    fireEvent.click(await screen.findByRole('button',{name:'＋ Aggiungi un’altra via'}));
    expect(addAnother).toHaveBeenCalledOnce();
  });
  it('recovers v1 owner drafts without modifying public routes or overwriting moderated records',async()=>{
    const legacy=fromLegacyTopoPath({routeId:'cragguide:via-uno',
      commonsFile:photo.commonsFile,path:'0.3,0.9|0.6,0.15A'});
    calls.list.mockResolvedValue(new Map([
      ['cragguide:via-uno',{document:legacy,revision:0,reviewStatus:'approved'}],
    ]));
    render(<ClimbingTopoEditorV2 photo={photo} routes={routes}
      userId="account-1" onDone={()=>{}}/>);
    await screen.findByTestId('point-count');
    expect(screen.getByTestId('point-count').textContent).toBe('2');
    expect(screen.getByText(/Questa proposta è stata revisionata/)).not.toBeNull();
    expect((screen.getByRole('button',{name:'Salva nuova revisione privata'}) as HTMLButtonElement).disabled).toBe(true);
    expect(calls.save).not.toHaveBeenCalled();
  });
});
