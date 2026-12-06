// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {AccountGpxSubmissions} from './AccountGpxSubmissions';
import {listMyGpxSubmissions,type GpxSubmissionSummary} from './gpxContributionApi';

vi.mock('./gpxContributionApi',()=>({listMyGpxSubmissions:vi.fn()}));
const read=vi.mocked(listMyGpxSubmissions);
const privateTrack:GpxSubmissionSummary={
  id:'778f5873-4f11-4aa3-8ea4-9f31d6dd1bb8',title:'Giro sul Colle',category:'hike',
  status:'approved',createdAt:'2026-12-05T22:30:00Z',publicId:null,
};

afterEach(()=>{cleanup();read.mockReset();});
describe('Le mie tracce GPX',()=>{
  it('distinguishes a saved private track from review and tells users where to import',async()=>{
    read.mockResolvedValue([privateTrack,{...privateTrack,id:'43c943a9-56f1-438b-beed-902a1cc19df0',title:'Ferrata prova',category:'ferrata',status:'pending'}]);
    render(<AccountGpxSubmissions accountId="owner"/>);
    expect(screen.getByRole('status').textContent).toContain('Caricamento');
    expect((await screen.findByText('Giro sul Colle')).parentElement?.textContent).toContain('Approvata');
    expect(screen.getByText('Giro sul Colle').parentElement?.textContent).toContain('Non condivisa');
    expect(screen.getByText('Ferrata prova').parentElement?.textContent).toContain('Da controllare');
    expect(screen.getByRole('link',{name:'Importa un GPX'}).getAttribute('href')).toBe('/#import');
    expect(read).toHaveBeenCalledWith('owner',expect.any(AbortSignal));
  });
  it('discards the old request and never calls a stale error an empty list',async()=>{
    let signal:AbortSignal|undefined,finish:(items:GpxSubmissionSummary[])=>void=()=>{};
    read.mockImplementationOnce((_,s)=>{signal=s;return new Promise(resolve=>{finish=resolve;});})
      .mockRejectedValueOnce(Error('Not available')).mockResolvedValueOnce([]);
    const ui=render(<AccountGpxSubmissions key="old" accountId="old"/>);
    ui.rerender(<AccountGpxSubmissions key="new" accountId="new"/>);
    finish([privateTrack]);
    expect(signal?.aborted).toBe(true);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Giro sul Colle')).toBeNull();
    expect(screen.queryByText('Non hai ancora salvato tracce GPX.')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Riprova'}));
    expect(await screen.findByText('Non hai ancora salvato tracce GPX.')).toBeTruthy();
  });
});
