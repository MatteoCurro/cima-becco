import {useEffect} from 'react';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import {AtlasRelationPreviewProvider,useRelationPreview} from './atlasRelationPreview';
import {AtlasRelationTrackAction} from '../components/AtlasRelated';
import type {Route} from '../types';
const track={slug:'secondary',name:'Secondaria',coordinates:[[11,46,0],[11.01,46.01,0]],venueSlugs:[],source:'curated',distanceM:1200,gainM:0,lossM:0,elevationAvailable:false,loop:false} satisfies Route;
const loader=vi.hoisted(()=>({fetchDossier:vi.fn(),loadTrack:vi.fn()}));
vi.mock('./activityIndex',()=>({fetchRouteDossier:loader.fetchDossier,loadActivityTrack:loader.loadTrack}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const link={p:'/itinerari/secondaria/',n:'Secondaria',t:'alternative_to',d:'both',k:'itinerary'};
function RegisterMap(){const register=useRelationPreview()!.register;useEffect(()=>register(),[register]);return null;}
test('loads the secondary geometry only on explicit action and clears the active selection',async()=>{
 loader.fetchDossier.mockResolvedValue({path:link.p});loader.loadTrack.mockResolvedValue([track]);
 render(<AtlasRelationPreviewProvider><RegisterMap/><AtlasRelationTrackAction link={link}/></AtlasRelationPreviewProvider>);
 expect(loader.fetchDossier).not.toHaveBeenCalled();expect(loader.loadTrack).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:/Mostra traccia sulla mappa:/}));
 await waitFor(()=>expect(screen.getByRole('status').textContent).toContain('Traccia collegata'));
 expect(loader.loadTrack).toHaveBeenCalledTimes(1);
 expect(loader.fetchDossier).toHaveBeenCalledWith('itinerari',link.p,expect.any(AbortSignal));
 fireEvent.click(screen.getByRole('button',{name:/Chiudi anteprima:/}));
 expect(screen.queryByRole('status')).toBeNull();
 expect(screen.getByRole('button',{name:/Mostra traccia sulla mappa:/})).toBeTruthy();
});
test('does not render a map action without an available map',()=>{
 render(<AtlasRelationPreviewProvider><AtlasRelationTrackAction link={link}/></AtlasRelationPreviewProvider>);
 expect(screen.queryByRole('button')).toBeNull();
});
