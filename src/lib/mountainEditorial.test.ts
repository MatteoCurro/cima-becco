import {describe,expect,it} from 'vitest';
import {climbingNarrative,mountainSeoDescription,trailNarrative} from './mountainEditorial.js';

describe('descrizioni editoriali, con fatti verificati',()=>{
  const base={id:'climbing:route:4',kind:'route' as const,name:'Via del Castagno',
    gradeReported:'6b',gradeSystemReported:'Francese',lengthReportedM:22,
    rockTypeReported:'calcare',boltsCountReported:9,sectorName:'Parete Sud'};
  it('genera contenuto stabile, specifico e senza riferimenti interni',()=>{
    const first=climbingNarrative(base);
    expect(climbingNarrative(base)).toBe(first);
    expect(first).toContain('Via del Castagno');
    expect(first).toContain('6b');
    expect(first).toContain('9 spit');
    expect(first).not.toContain('catalogo Cima Becco');
    expect(first).not.toMatch(/metadat/i);
    expect(first).toContain('Parete Sud');
  });
  it('non inventa chiodatura, grade band o distanze mancanti',()=>{
    const narrative=climbingNarrative({id:'missing',name:'Prua',kind:'route'});
    expect(narrative).not.toMatch(/spit|rinvii|metri|principian|avanzat/);
    const unknownScale=climbingNarrative({...base,gradeSystemReported:'UIAA'});
    expect(unknownScale).not.toMatch(/gradualità|lavorando su gradi|alta difficoltà/);
  });
  it('riporta gli spit senza dedurre attrezzatura da portare',()=>{
    expect(climbingNarrative(base)).toContain('9 spit indicati');
    expect(climbingNarrative(base)).not.toMatch(/rinvii|portare/);
  });
  it('crea descrizioni diverse tra entità e coerenti con il tipo',()=>{
    const site=climbingNarrative({id:'site:a',kind:'site',name:'Rocca Alta',routeCount:18,sectorCount:2,
      rockTypeReported:'calcare'});
    const sector=climbingNarrative({id:'sector:a',kind:'sector',name:'Settore Ovest',
      siteName:'Rocca Alta',routeCount:8});
    expect(site).toContain('Rocca Alta');
    expect(site).toContain('18');
    expect(sector).toContain('Settore Ovest');
    expect(sector).toContain('8');
    expect(site).not.toBe(sector);
  });
  it('meta description di lunghezza limitata senza troncare parole',()=>{
    const text=climbingNarrative(base);
    const meta=mountainSeoDescription(text);
    expect(meta.length).toBeLessThanOrEqual(155);
    expect(meta).toContain('Via del Castagno');
    expect(meta).not.toMatch(/\.\.\.$/);
  });
  it('distingue descrizioni di sentieri e ferrate',()=>{
    const walk=trailNarrative({id:'route:1',activity:'hike',name:'Anello Alto',
      gainM:450,caiDifficulty:'E'},{area:'Cadore',lengthKm:7.8});
    const ferrata=trailNarrative({id:'route:2',activity:'ferrata',name:'Creste',
      viaFerrataScale:'C'},{area:'Brenta',lengthKm:3.2});
    expect(walk).toContain('Cadore');
    expect(walk).toContain('450');
    expect(ferrata).toContain('Brenta');
    expect(ferrata).toContain('C');
    expect(ferrata).toContain('Difficoltà riportata: C');
    expect(ferrata).not.toMatch(/attrezzatura|relazione aggiornata/);
  });
});
