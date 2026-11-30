import {describe,expect,it} from 'vitest';
import {isG1RouteId} from './climbingUserActivity';
import {decodeTopoPath,encodeTopoPath} from './climbingTopoPath';

describe('private climbing activity IDs and photo lines',()=>{
  it('accepts only internal G1 route IDs as persisted activity references',()=>{
    expect(isG1RouteId('cragguide:/routes/sass-de-stria/test-via')).toBe(true);
    expect(isG1RouteId('osm:node:123')).toBe(false);
    expect(isG1RouteId('/falesie/sass-de-stria/')).toBe(false);
    expect(isG1RouteId('cragguide:x')).toBe(false);
    expect(isG1RouteId('cragguide:/routes/sass via')).toBe(false);
  });
  it('reopens 2D normalized drawings without creating geographic routes',()=>{
    const points=decodeTopoPath('0.32,0.82|0.54,0.48B|0.72,0.11A');
    expect(points).toHaveLength(3);
    expect(encodeTopoPath(points)).toContain('0.72,0.11A');
    expect(points.every(point=>point.x>=0&&point.x<=1&&point.y>=0&&point.y<=1)).toBe(true);
  });
});
