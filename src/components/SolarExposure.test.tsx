import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {SolarExposure} from './SolarExposure';
import {estimateExposure} from '../lib/solarExposure';
vi.mock('../lib/solarExposure',()=>({sampleRoute:(points:unknown)=>points,estimateExposure:vi.fn(async()=>['sole','ombra'])}));
afterEach(()=>vi.clearAllMocks());
it('mostra la luce lungo tutta la traccia all’ora scelta, anche cambiando lo slider',async()=>{
 render(<SolarExposure points={[[12,46,100],[12.1,46.1,200]]}/>);
 await screen.findByText(/luce stimata sull’intera traccia/i);
 fireEvent.change(screen.getByRole('slider',{name:/ora per sole e ombra/i}),{target:{value:'720'}});
 await waitFor(()=>expect(estimateExposure).toHaveBeenLastCalledWith([[12,46],[12.1,46.1]],expect.any(String),720,true));
 expect(await screen.findByText('12:00',{selector:'output'})).toBeTruthy();
 expect(screen.queryByText(/durata indicativa/i)).toBeNull();
});
