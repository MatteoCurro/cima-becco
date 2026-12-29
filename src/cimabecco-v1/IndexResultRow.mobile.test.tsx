import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {IndexResultRow} from './IndexResultRow';

afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('apre la vista associata quando si seleziona un elemento senza scheda su mobile',()=>{
 const open=vi.fn(),scroll=vi.fn();
 vi.stubGlobal('matchMedia',()=>({matches:true}));
 vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{fn(0);return 1;});
 const {container}=render(<div className="cbv1-shell"><IndexResultRow title="Fonte" onActivate={open}/><section className="cbv1-stage"/></div>);
 Object.defineProperty(container.querySelector('.cbv1-stage')!,'scrollIntoView',{value:scroll});
 fireEvent.click(screen.getByRole('button',{name:'Apri: Fonte'}));
 expect(open).toHaveBeenCalledOnce();
 expect(scroll).toHaveBeenCalledWith({block:'start'});
});
