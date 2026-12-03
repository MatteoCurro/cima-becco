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
function ui(gateway:Parameters<typeof GpxContributionForm>[0]['onSubmit']){
  function Form(){const [draft,setDraft]=useState(initial);return <GpxContributionForm loaded={loaded} keep={null}
    draft={draft} onDraftChange={setDraft} onSubmit={gateway}/>;}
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
});
