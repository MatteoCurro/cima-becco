import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {ClimbingPhotoTopos} from './ClimbingPhotoTopos';
import type {ApprovedClimbingCover} from '../lib/climbingCoverPhotos';
import type {CuratedClimbingRow} from '../lib/climbingCurated';
vi.mock('./ClimbingTopoEditorV2',()=>({ClimbingTopoEditorV2:()=> <div>Editor delle linee</div>}));
afterEach(cleanup);
it('allows drawing on a verified crag cover even before any lines exist',()=>{
 const cover={commonsFile:'Parete.jpg',role:'exact-site',author:'Autore',license:'CC-BY-SA-4.0',licenseUrl:'https://creativecommons.org/',sourcePageUrl:'https://commons.wikimedia.org/wiki/File:Parete.jpg'} as ApprovedClimbingCover;
 const route={id:'cragguide:via-1',kind:'route',parentId:'cragguide:settore',name:'Via'} as CuratedClimbingRow;
 const signIn=vi.fn();render(<ClimbingPhotoTopos catalog={null} routeIds={[route.id]} extraCover={cover} availableRoutes={[route]} userId={null} onSignIn={signIn}/>);
 expect(screen.getByText('Nessuna linea verificata su questa foto. Puoi proporne una.')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Disegna una via'}));expect(signIn).toHaveBeenCalledOnce();
});
