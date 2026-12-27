import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import type {Route} from '../types';
import {TrackPhotoLocationPicker} from './TrackPhotoLocationPicker';
afterEach(cleanup);
it('selects original points by touching the overview and with accessible controls',()=>{
 const route={coordinates:[[11,46,0],[11.01,46,0],[11.02,46,0]]} as Route;
 const change=vi.fn();render(<TrackPhotoLocationPicker routes={[route]} value={{segment:0,point:0}} confirmed={false} onChange={change}/>);
 const map=screen.getByRole('img',{name:/tracciato schematico/i});
 vi.spyOn(map,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:640,height:220,right:640,bottom:220,x:0,y:0,toJSON:()=>({})});
 fireEvent.click(map,{clientX:600,clientY:110});expect(change).toHaveBeenLastCalledWith({segment:0,point:2});
 fireEvent.click(screen.getByRole('button',{name:'Metà'}));expect(change).toHaveBeenLastCalledWith({segment:0,point:1});
 fireEvent.change(screen.getByRole('slider',{name:'Posizione sul tratto'}),{target:{value:'2'}});expect(change).toHaveBeenLastCalledWith({segment:0,point:2});
});
