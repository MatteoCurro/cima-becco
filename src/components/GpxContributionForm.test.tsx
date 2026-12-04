import { useState } from 'react';
import { afterEach,describe,expect,it,vi } from 'vitest';
import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
import { GpxContributionForm,retainedPhotoTrack,type GpxFormDraft } from './GpxContributionForm';
import type { LoadedGpx } from './GpxDropzone';
import type { GpxReceipt } from './gpxContributionApi';
import type { RoutePoint } from '../types';
const points:RoutePoint[]=[[11.9,46.5,900],[11.901,46.501,920],[11.902,46.501,930],[11.903,46.5,940]];
const originalGpx='<gpx><trk><trkseg>'+points.slice(0,2).map(([lng,lat,h])=>
  '<trkpt lat="'+lat+'" lon="'+lng+'"><ele>'+h+'</ele></trkpt>').join('')+'</trkseg><trkseg>'+
  points.slice(2).map(([lng,lat])=>'<trkpt lat="'+lat+'" lon="'+lng+'"/>').join('')+'</trkseg></trk></gpx>';
const loaded={name:'Bosco e pascoli',activity:'hike',originalGpx,points,deviceElevation:true} as LoadedGpx;
const initial:GpxFormDraft={title:loaded.name,kind:'hike',description:'Dalla partenza il percorso entra nel bosco.',
  license:false,sharePublicly:false};
afterEach(cleanup);
const id='7cad1689-22b2-4179-9f06-3fb08585eaed';
function ui(gateway:Parameters<typeof GpxContributionForm>[0]['onSubmit'], onWithdraw?:Parameters<typeof GpxContributionForm>[0]['onWithdraw']){
  function Form(){const [draft,setDraft]=useState(initial); const [receipt,onReceipt]=useState<GpxReceipt|null>(null);return <GpxContributionForm loaded={loaded} keep={null}
    draft={draft} onDraftChange={setDraft} onSubmit={gateway} receipt={receipt} onReceipt={onReceipt} onWithdraw={onWithdraw}/>;}
  return render(<Form/>);
}
describe('GPX contribution form',()=>{
  it('resolves only the selected final segments, retaining null altitudes',()=>{
    const track=retainedPhotoTrack(loaded,[0,1]);
    expect(track.segments.map(x=>[x.startIndex,x.endIndexExclusive])).toEqual([[0,2],[2,4]]);
    expect(track.elevations).toEqual([900,920,null,null]);
  });
  it('keeps new contributions private and renders server receipt only after explicit submit',async()=>{
    const send=vi.fn(async ():Promise<GpxReceipt>=>({id,status:'approved',reasons:[],publicId:null}));
    const form=ui(send);
    const consent=screen.getByRole('checkbox',{name:/Ho il diritto/});
    const publicOpt=screen.getByRole('checkbox',{name:/Condividi nella community/}) as HTMLInputElement;
    expect(publicOpt.checked).toBe(false);
    expect(screen.queryByText('Traccia approvata.')).toBeNull();
    expect(screen.queryByText(/Dislivello positivo/)).toBeNull();
    fireEvent.click(consent);
    fireEvent.submit(form.container.querySelector('form')!);
    await waitFor(()=>expect(screen.getByText('Traccia approvata.')).toBeTruthy());
    expect(screen.queryByRole('button',{name:'Ritira e correggi'})).toBeNull();
    expect(send.mock.calls[0]).toEqual([expect.objectContaining({sharePublicly:false})]);
  });
  it('shows pending reason, controlled public opt-in and keeps edits visible',async()=>{
    const send=vi.fn(async ():Promise<GpxReceipt>=>({id,status:'pending',reasons:['large_segment_gap'],publicId:null}));
    const form=ui(send);
    fireEvent.click(screen.getByRole('checkbox',{name:/Ho il diritto/}));
    fireEvent.click(screen.getByRole('checkbox',{name:/Condividi nella community/}));
    fireEvent.submit(form.container.querySelector('form')!);
    await waitFor(()=>expect(screen.getByText('La distanza tra tratti consecutivi è inconsueta.')).toBeTruthy());
    expect(send.mock.calls[0]).toEqual([expect.objectContaining({sharePublicly:true})]);
    expect((screen.getByLabelText('Descrizione') as HTMLTextAreaElement).value).toBe(initial.description);
    expect(screen.queryByText('Traccia approvata.')).toBeNull();
  });
  it('requires confirmation, holds the private receipt on failure and keeps the local draft',async()=>{
    const send=vi.fn(async ():Promise<GpxReceipt>=>({id,status:'pending',reasons:['large_point_jump'],publicId:null}));
    const withdraw=vi.fn().mockRejectedValueOnce(Error('Ritiro non confermato.')).mockResolvedValueOnce(undefined);
    const form=ui(send,withdraw);
    fireEvent.click(screen.getByRole('checkbox',{name:/Ho il diritto/}));
    fireEvent.submit(form.container.querySelector('form')!);
    const action=await screen.findByRole('button',{name:'Ritira e correggi'});
    expect(screen.getByRole('button',{name:'Invia proposta'})).toHaveProperty('disabled',true);
    fireEvent.click(action);
    expect(withdraw).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Conferma ritiro'}));
    expect((await screen.findByRole('alert')).textContent).toBe('Ritiro non confermato.');
    expect(screen.getByText('Proposta ricevuta, in attesa di controllo.')).toBeTruthy();
    expect((screen.getByLabelText('Descrizione') as HTMLTextAreaElement).value).toBe(initial.description);
    fireEvent.click(screen.getByRole('button',{name:'Conferma ritiro'}));
    await waitFor(()=>expect(withdraw).toHaveBeenCalledTimes(2));
  });
});
