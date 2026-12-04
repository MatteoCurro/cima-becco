import { describe, expect, it } from 'vitest';
import { browserPageTitle, pageTitle } from './pageTitle';

describe('public tab titles',()=>{
  it('uses the public brand in client-only views',()=>{
    expect(pageTitle('Monte Grappa · hillGPX')).toBe('Monte Grappa · Cima Becco');
    expect(browserPageTitle('Monte Grappa','Cima Becco','/','/','#place/monte-grappa')).toBe('Monte Grappa · Cima Becco');
  });
  it('keeps canonical metadata after hydrating static dossiers and the home',()=>{
    expect(browserPageTitle('Monte Grappa','Cima Monte Grappa · Cima Becco','/cime/monte-grappa/','/cime/monte-grappa/',''))
      .toBe('Cima Monte Grappa · Cima Becco');
    expect(browserPageTitle('Routes on the map','Sentieri · Cima Becco','/','/','#routes')).toBe('Sentieri · Cima Becco');
  });
});
