import {describe,expect,it} from 'vitest';
import {readGymIndexThumbs,selectGymIndexThumb} from './gymIndexThumbs';

describe('private preview of optimized gym index imagery',()=>{
  const original='/media/gyms/king-rock-verona/foto-d288214e7e89859c.webp';
  const wrong='/media/gyms-thumbs/other/foto-d288214e7e89859c-aabbccddeeff-560.webp';
  const valid='/media/gyms-thumbs/king-rock-verona/foto-d288214e7e89859c-aabbccddeeff-560.webp';
  it('resolves only the derivative of the same selected catalogue photo',()=>{
    expect(selectGymIndexThumb(readGymIndexThumbs({version:1, entries:{[original]:valid}}),original,'king-rock-verona')).toBe(valid);
    expect(selectGymIndexThumb(readGymIndexThumbs({version:1, entries:{[original]:wrong}}),original,'king-rock-verona')).toBeNull();
    expect(selectGymIndexThumb(readGymIndexThumbs({version:1, entries:{[original]:valid}}),'https://example.org/a.webp','king-rock-verona')).toBeNull();
  });
  it('lets the caller use the selected original when the derivative is missing or invalid',()=>{
    expect(selectGymIndexThumb(readGymIndexThumbs(null),original,'king-rock-verona')).toBeNull();
    expect(selectGymIndexThumb(readGymIndexThumbs({version:1, entries:{[original]:valid+'?v=1'}}),original,'king-rock-verona')).toBeNull();
  });
});
