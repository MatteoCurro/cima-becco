import {describe,expect,it,vi} from 'vitest';
import {checkHomeFocusViewport} from './homeFocusViewport';
import type {HomeFocusFrameRequest} from './homeFocusFrame';
const bounds={left:0,top:0,right:100,bottom:100};
const positive:HomeFocusFrameRequest={sceneId:'synthetic',
  points:[[11.5,46.5]],routeSlugs:['track'],routes:[{slug:'track',coordinates:[[11.6,46.6],[11.7,46.7],[11.8,46.8]]}]};
describe('home Focus viewport',()=>{
  it('does not project pins or short tracks while the selection is incomplete',()=>{
    const project=vi.fn(()=>({x:50,y:50}));
    expect(checkHomeFocusViewport({...positive,routes:[]},bounds,project)).toBe('pending');
    expect(project).not.toHaveBeenCalled();
  });
  it('checks intermediate track vertices and keeps margin around pins',()=>{
    expect(checkHomeFocusViewport(positive,bounds,([lng])=>({x:lng===11.7?102:50,y:50}))).toBe('clipped');
    const project=([lng]:[number,number])=>({x:lng===11.5?5:50,y:50});
    expect(checkHomeFocusViewport(positive,bounds,project)).toBe('fit');
    expect(checkHomeFocusViewport(positive,bounds,project,6)).toBe('clipped');
  });
  it('does not remember past measurements across viewport changes or invalid projection',()=>{
    const project=()=>({x:50,y:50});
    expect(checkHomeFocusViewport(positive,bounds,project)).toBe('fit');
    expect(checkHomeFocusViewport(positive,{...bounds,right:49},project)).toBe('clipped');
    expect(checkHomeFocusViewport(positive,bounds,()=>({x:NaN,y:0}))).toBe('unavailable');
    expect(checkHomeFocusViewport(positive,bounds,()=>{throw new Error('not ready');})).toBe('unavailable');
  });
});
