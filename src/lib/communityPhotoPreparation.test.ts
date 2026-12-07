import { expect, it } from 'vitest';
import { photoDimensions, validatePhotoFile } from './communityPhotoPreparation';
it('keeps aspect ratio and never upscales photos', () => {
  expect(photoDimensions(4000,3000)).toEqual({width:1600,height:1200});
  expect(photoDimensions(3000,4000)).toEqual({width:1200,height:1600});
  expect(photoDimensions(600,400)).toEqual({width:600,height:400});
  expect(()=>photoDimensions(10000,10000)).toThrow();
  expect(()=>photoDimensions(0,400)).toThrow();
});
it('rejects unsupported, empty and oversized files before decoding', () => {
  expect(()=>validatePhotoFile({type:'image/jpeg',size:1000})).not.toThrow();
  for(const file of [{type:'image/svg+xml',size:100},{type:'image/jpeg',size:0},{type:'image/png',size:11*1024*1024}])
    expect(()=>validatePhotoFile(file)).toThrow();
});
