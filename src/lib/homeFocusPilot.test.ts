import {afterEach,describe,expect,it,vi} from 'vitest';
import {focusPilotSlot,loadFocusPilotSlot,validFocusPilotStart} from './homeFocusPilot';

afterEach(()=>vi.unstubAllGlobals());
describe('Focus pilot starts only in the explicit Rome date window',()=>{
 it('stays dormant without a valid explicit start date',()=>{
   for (const value of [undefined,'','2026-02-31','2026-12-06T00:00:00Z']){
     expect(validFocusPilotStart(value)).toBe(false);
     expect(focusPilotSlot(value,new Date('2026-12-06T12:00:00Z'))).toBeNull();
   }
 });
 it('selects Rome midnight through the ninth day and never restarts',()=>{
   const date=(iso:string)=>focusPilotSlot('2027-03-27',new Date(iso));
   expect(date('2027-03-26T22:59:59Z')).toBeNull();
   expect(date('2027-03-26T23:00:00Z')).toBe(0);
   expect(date('2027-03-27T23:00:00Z')).toBe(1);
   expect(date('2027-04-03T22:00:00Z')).toBe(8);
   expect(date('2027-04-04T22:00:00Z')).toBeNull();
 });
 it('does not request the calendar out of window or on cancellation',async()=>{
   const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
   const controller=new AbortController();
   expect(await loadFocusPilotSlot(null,'/data',controller.signal)).toBeNull();
   controller.abort();
   expect(await loadFocusPilotSlot(0,'/data',controller.signal)).toBeNull();
   expect(fetch).not.toHaveBeenCalled();
 });
 it('falls back for a missing asset or a non-pilot payload',async()=>{
   const fetch=vi.fn().mockResolvedValueOnce(new Response(null,{status:404}))
      .mockResolvedValueOnce(Response.json({timezone:'Europe/Rome',scenes:[]}));
   vi.stubGlobal('fetch',fetch);
   const controller=new AbortController();
   await expect(loadFocusPilotSlot(0,'/data',controller.signal)).resolves.toBeNull();
   await expect(loadFocusPilotSlot(0,'/data',controller.signal)).resolves.toBeNull();
   expect(fetch).toHaveBeenCalledTimes(2);
 });
});

