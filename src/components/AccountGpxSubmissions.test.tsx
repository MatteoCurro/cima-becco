// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {AccountGpxSubmissions} from './AccountGpxSubmissions';
import {listMyGpxSubmissions,makeMyGpxPrivate,type GpxSubmissionSummary} from './gpxContributionApi';

vi.mock('./gpxContributionApi',()=>({listMyGpxSubmissions:vi.fn(),makeMyGpxPrivate:vi.fn()}));
const read=vi.mocked(listMyGpxSubmissions);
const makePrivate=vi.mocked(makeMyGpxPrivate);
const privateTrack:GpxSubmissionSummary={
  id:'778f5873-4f11-4aa3-8ea4-9f31d6dd1bb8',title:'Giro sul Colle',category:'hike',
  status:'approved',createdAt:'2026-12-05T22:30:00Z',publicId:null,
};

afterEach(()=>{cleanup();read.mockReset();makePrivate.mockReset();});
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
  it('lets the owner make an approved shared trace private only after the backend confirms',async()=>{
    read.mockResolvedValue([{...privateTrack,publicId:'db642f59-6b30-4346-9743-72d1016df760'}]);
    let confirmed=()=>{};
    makePrivate.mockImplementation(()=>new Promise<void>(resolve=>{confirmed=resolve;}));
    render(<AccountGpxSubmissions accountId="owner"/>);
    const button=await screen.findByRole('button',{name:'Rendi privata'});
    fireEvent.click(button);
    fireEvent.click(button);
    expect(makePrivate).toHaveBeenCalledTimes(1);
    expect(makePrivate).toHaveBeenCalledWith('owner',privateTrack.id,expect.any(AbortSignal));
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Condivisione community attiva/)).toBeTruthy();
    confirmed();
    expect(await screen.findByText('La traccia ora è privata. Resta nel tuo storico.')).toBeTruthy();
    expect(screen.queryByRole('button',{name:'Rendi privata'})).toBeNull();
    expect(screen.getByText(/Non condivisa/)).toBeTruthy();
  });
  it('leaves the shared status and permits retry after denial',async()=>{
    read.mockResolvedValue([{...privateTrack,publicId:'db642f59-6b30-4346-9743-72d1016df760'}]);
    makePrivate.mockRejectedValueOnce(Error('denied')).mockResolvedValueOnce(undefined);
    render(<AccountGpxSubmissions accountId="owner"/>);
    fireEvent.click(await screen.findByRole('button',{name:'Rendi privata'}));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(/Condivisione community attiva/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Rendi privata'}));
    expect(await screen.findByText(/ora è privata/)).toBeTruthy();
  });
  it('cancels the outstanding mutation when changing account',async()=>{
    read.mockResolvedValueOnce([{...privateTrack,publicId:'db642f59-6b30-4346-9743-72d1016df760'}]).mockResolvedValueOnce([]);
    let confirmed=()=>{};
    makePrivate.mockImplementation(()=>new Promise<void>(resolve=>{confirmed=resolve;}));
    const ui=render(<AccountGpxSubmissions key="owner" accountId="owner"/>);
    fireEvent.click(await screen.findByRole('button',{name:'Rendi privata'}));
    const signal=makePrivate.mock.calls[0][2];
    ui.rerender(<AccountGpxSubmissions key="other" accountId="other"/>);
    confirmed();
    expect(signal.aborted).toBe(true);
    expect(await screen.findByText('Non hai ancora salvato tracce GPX.')).toBeTruthy();
    expect(screen.queryByText(/ora è privata/)).toBeNull();
  });

});
