import { describe,expect,it } from 'vitest';
import { suggestTrailTitle, trailTitleShape, type TrailTitleEvidence } from './trailTitleEvidence';

type P=readonly [number,number];
const A:P=[13.55,42.44],B:P=[13.559,42.44],C:P=[13.559,42.446],D:P=[13.55,42.446];
const segment=(...vertices:P[])=>vertices.flatMap((p,i)=>{
  if(i===vertices.length-1)return [p];
  const q=vertices[i+1];
  return Array.from({length:10},(_,j)=>[p[0]+j*(q[0]-p[0])/10,p[1]+j*(q[1]-p[1])/10] as const);
});
const shape=(...v:P[])=>({scope:'complete' as const,parts:[segment(...v)]});
const place=(name:string,role:'start'|'end'|'via'|'turnaround'|'area',id=name)=>
  ({name,role,sourceId:id,publicLabel:'public-poi' as const,witness:'reconciled' as const});
const sample:TrailTitleEvidence={audience:'atlas',original:{value:'Sentiero 415',kind:'imported'},
  geometry:shape(A,B,C),places:[place('Passo Giau','start'),place('Rifugio Averau','end')]};

describe('suggestions do not promote inferred starts, geometry or private points',()=>{
  it('keeps official and user titles verbatim, not only descriptive names',()=>{
    for(const kind of ['official','manual'] as const){
      expect(suggestTrailTitle({...sample,original:{kind,value:' Sentiero 415 '}}))
        .toMatchObject({title:' Sentiero 415 ',kind:'preserved'});
    }
    expect(suggestTrailTitle({...sample,original:{kind:'imported',value:'Sentiero della Memoria'}}).kind).toBe('preserved');
  });

  it('shows verified termini of a continuous linear route and not a nearby place',()=>{
    expect(suggestTrailTitle(sample)).toMatchObject({title:'Da Passo Giau a Rifugio Averau',kind:'linear'});
    expect(suggestTrailTitle({...sample,places:[place('Rifugio Averau','via')],ref:'415'}))
      .toMatchObject({title:'Sentiero 415',kind:'neutral'});
  });

  it('distinguishes a true closed circuit from return along the same route',()=>{
    expect(suggestTrailTitle({...sample,geometry:shape(A,B,C,D,A),
      places:[place('Passo Giau','start'),place('Rifugio Averau','via')]}))
      .toMatchObject({title:'Anello da Passo Giau via Rifugio Averau',kind:'loop'});
    expect(suggestTrailTitle({...sample,geometry:shape(A,B,C,B,A),
      places:[place('Passo Giau','start'),place('Rifugio Averau','turnaround')]}))
      .toMatchObject({title:'Da Passo Giau a Rifugio Averau, andata e ritorno',kind:'return'});
    expect(suggestTrailTitle({...sample,geometry:shape(A,B,C,B,A)}).kind).toBe('neutral');
  });

  it('uses the documented shape as a veto, never to promote incomplete geometry',()=>{
    const choices=[place('Passo Giau','start'),place('Rifugio Averau','turnaround')];
    const loop={value:'loop' as const,sourceId:'official:loop'};
    const ar={value:'return' as const,sourceId:'official:return'};
    const closed=shape(A,B,C,B,A);
    expect(suggestTrailTitle({...sample,places:choices,geometry:closed,documentedShape:loop}).kind).toBe('neutral');
    expect(suggestTrailTitle({...sample,places:choices,geometry:closed,documentedShape:ar}).kind).toBe('return');
    expect(suggestTrailTitle({...sample,geometry:{...closed,scope:'partial'},documentedShape:loop}).kind).toBe('neutral');
  });

  it('does not call ambiguous loops, gaps, low accuracy or cropped parts complete',()=>{
    const e:P=[13.564,42.442],f:P=[13.559,42.445],g:P=[13.564,42.445];
    const raw=shape(A,B,e,g,f,B,A);
    expect(trailTitleShape(raw)).toBe('uncertain');
    const multi={scope:'complete' as const,parts:[segment(A,B),segment(B,C,D,A)]};
    expect(trailTitleShape(multi)).toBe('uncertain');
    expect(trailTitleShape({...shape(A,B,C,D,A),precisionM:55})).toBe('uncertain');
    expect(trailTitleShape({...shape(A,B,C),scope:'partial'})).toBe('uncertain');
    expect(trailTitleShape({scope:'complete',parts:[[A,B,C,A]]})).toBe('uncertain');
  });

  it('suppresses rival identities instead of picking an arbitrary homonym',()=>{
    const places=[...sample.places!,place('Passo Giau','start','different-place'),place('Ampezzo','area')];
    expect(suggestTrailTitle({...sample,places,ref:'415'}))
      .toMatchObject({title:'Sentiero 415 in zona Ampezzo',kind:'neutral'});
  });

  it('allows only deliberately selected public landmarks on a shareable Community segment',()=>{
    const community={...sample,audience:'community' as const,geometry:shape(A,B,C,D,A)};
    expect(suggestTrailTitle({...community,shareableGeometry:false})).toEqual({title:'Traccia escursionistica',kind:'neutral',aliases:[]});
    expect(suggestTrailTitle({...community,shareableGeometry:true}).kind).toBe('neutral');
    const places=[{...place('Passo Giau','start'),witness:'user-selected' as const}];
    expect(suggestTrailTitle({...community,places,shareableGeometry:true})).toMatchObject({title:'Anello da Passo Giau',kind:'loop'});
  });

  it('deduplicates equivalent spelling and never infers facile from geometry',()=>{
    const places=[place('Forcèlla','start','pass:x'),place('Forcella','start','pass:x'),place('Rifugio Averau','via')];
    const x=suggestTrailTitle({...sample,geometry:shape(A,B,C,D,A),places});
    expect(x.aliases).toHaveLength(2);
    expect(x.title).not.toContain('facile');
  });
});

it('classifies the archived geometry of CAI P11 as linear using its documented endpoints',async()=>{
  const {default:stage}=await import('../../public/data/trekking-tracks/sentiero-italia/tappa-si-p11.json');
  expect(stage.sourceUrl).toBe('https://sentieroitalia.cai.it/track/si-p11/');
  const geometry={scope:'complete' as const, parts:stage.parts.map(part=>part.map(p=>[p[0],p[1]] as const))};
  expect(trailTitleShape(geometry)).toBe('line');
  expect(suggestTrailTitle({audience:'atlas',geometry,
    places:[place('Rifugio Duca degli Abruzzi','start',stage.sourceUrl+'#from'),place('Pietracamela','end',stage.sourceUrl+'#to')]}))
    .toMatchObject({title:'Da Rifugio Duca degli Abruzzi a Pietracamela',kind:'linear'});
});
