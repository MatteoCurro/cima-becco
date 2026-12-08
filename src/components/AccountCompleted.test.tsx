// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {loadMyAtlasCompletions,loadMyClimbingCompletions,setAtlasCountConsent} from '../lib/atlasCompletions';
import {loadCuratedClimbing} from '../lib/climbingCurated';
import {loadPublicFavoriteTitles} from '../lib/publicFavoriteTitles';
import {AccountCompleted} from './AccountCompleted';

vi.mock('../lib/atlasCompletions',()=>({
  loadMyAtlasCompletions:vi.fn(),loadMyClimbingCompletions:vi.fn(),
  setAtlasCountConsent:vi.fn(),setClimbingCountConsent:vi.fn(),
}));
vi.mock('../lib/climbingCurated',()=>({loadCuratedClimbing:vi.fn()}));
vi.mock('../lib/publicFavoriteTitles',()=>({loadPublicFavoriteTitles:vi.fn()}));
vi.mock('../lib/ferrataRelease',()=>({ferrataHref:(id:string)=>'/ferrate/'+id+'/'}));
vi.mock('../lib/navigation',()=>({routeDetailHref:(id:string)=>'/route/'+id+'/'}));
vi.mock('./AtlasRoutePreview',()=>({default:()=> <div>Anteprima in prova</div>}));

const date='2026-12-01T10:00:00Z';
const atlas=vi.mocked(loadMyAtlasCompletions);
const climbs=vi.mocked(loadMyClimbingCompletions);
const titles=vi.mocked(loadPublicFavoriteTitles);
const curated=vi.mocked(loadCuratedClimbing);
const consent=vi.mocked(setAtlasCountConsent);
beforeEach(()=>{
  atlas.mockResolvedValue([
    {entity_kind:'trail',entity_id:'sentiero-lungo',completed_at:date,count_public:false},
    {entity_kind:'ferrata',entity_id:'ferrata-prova',completed_at:date,count_public:false},
  ]);
  climbs.mockResolvedValue([{route_id:'cragguide:via-di-prova',climbed_at:date,count_public:false}]);
  titles.mockResolvedValue(new Map([['sentiero-lungo','Sentiero lungo']]));
  curated.mockImplementation(()=>new Promise(()=>{}));
  consent.mockResolvedValue(undefined);
});
afterEach(()=>{cleanup();vi.resetAllMocks();});

describe('Diario privato',()=>{
  it('filtra attività spuntate, senza rileggere i dati o cambiare la condivisione',async()=>{
    render(<AccountCompleted userId="owner"/>);
    await screen.findByRole('link',{name:'Sentiero lungo'});
    const filter=screen.getByRole('button',{name:'Ferrate'});
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    fireEvent.click(filter);
    expect(filter.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('link',{name:'ferrata prova'})).toBeTruthy();
    expect(screen.queryByRole('link',{name:'Sentiero lungo'})).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(atlas).toHaveBeenCalledTimes(1);
    expect(climbs).toHaveBeenCalledTimes(1);
    expect(consent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Tutte'}));
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });
  it('non attende titoli facoltativi per mostrare i completamenti e distingue un filtro vuoto',async()=>{
    titles.mockImplementation(()=>new Promise(()=>{}));
    climbs.mockResolvedValue([]);
    render(<AccountCompleted userId="owner"/>);
    expect(await screen.findByRole('link',{name:'sentiero lungo'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Vie'}));
    expect(screen.getByRole('status').textContent).toBe('Nessuna attività di questo tipo.');
    expect(screen.queryByText(/Ancora niente/)).toBeNull();
  });
  it('non carica cataloghi nel riepilogo e non inventa chilometri o dislivello',async()=>{
    render(<AccountCompleted userId="owner" summaryOnly/>);
    expect(await screen.findByLabelText('Completamenti registrati')).toBeTruthy();
    expect(screen.getByText(/Chilometri, dislivello/)).toBeTruthy();
    expect(titles).not.toHaveBeenCalled();
    expect(curated).not.toHaveBeenCalled();
    expect(screen.queryByRole('group',{name:'Filtra le attività'})).toBeNull();
  });
  it('distingue un errore dalla lista vuota e permette di riprovare',async()=>{
    atlas.mockRejectedValueOnce(Error('Non disponibile'));
    render(<AccountCompleted userId="owner"/>);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/Ancora niente/)).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Riprova'}));
    expect(await screen.findByRole('link',{name:'Sentiero lungo'})).toBeTruthy();
  });
});
