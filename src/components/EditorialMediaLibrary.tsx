import { useMemo, useState } from 'react';
import type {EditorialCoverAdapter} from '../lib/editorialMediaCover';
import {EditorialMediaCoverReview} from './EditorialMediaCoverReview';
import { buildEditorialMediaLibrary, editorialMediaPlacementFilter, editorialMediaPlacementId, EDITORIAL_MEDIA_PAGE_SIZE,
  type EditorialMediaAsset, type EditorialMediaFilters, type EditorialMediaGym, type EditorialMediaPlacement,
  type EditorialMediaPresentation } from '../lib/editorialMedia';
import './EditorialMediaLibrary.css';

const POSITION = { cover: 'Copertina effettiva', gallery: 'In galleria', hidden: 'Nascosta dalla galleria',
  unknown: 'Posizione non verificata', logo: 'Logo' } satisfies Record<EditorialMediaPlacement['position'], string>;

type Props = {
  catalogue: readonly EditorialMediaGym[];
  presentation: EditorialMediaPresentation;
  initialGymId?: string;
  reviewShortcut?: boolean;
  // Supply the same local BASE_URL and canonical detail links as the site when mounting behind the existing admin gate.
  localMediaBase: string;
  gymHref: (gym: EditorialMediaGym) => string;
  // Production may pass this only from the verified site-admin route, never from a public dossier.
  coverAdapter?: EditorialCoverAdapter;
  onCoverSaved?: (atlasId: string, revision: string) => void;
};

function Preview({ asset, placement, localMediaBase }: {
  asset: EditorialMediaAsset; placement: EditorialMediaPlacement; localMediaBase: string;
}) {
  const [unavailable, setUnavailable] = useState(false);
  const local = asset.url.startsWith('/');
  const url = local ? localMediaBase.replace(/\/?$/, '/') + asset.url.slice(1) : asset.url;
  const alt = placement.media.caption || (asset.kind === 'logo' ? 'Logo di ' : 'Foto di ') + placement.gym.name;
  return <article className="cb-editorial-media__item">
    <div className="cb-editorial-media__preview">
      {unavailable ? <span>Anteprima non disponibile</span> : <img alt={alt} src={url} loading="lazy"
        decoding="async" referrerPolicy="no-referrer" onError={() => setUnavailable(true)} />}
    </div>
    <div className="cb-editorial-media__meta">
      <strong>{asset.kind === 'logo' ? 'Logo' : 'Foto'} · {placement.gym.name}</strong>
      <span>{POSITION[placement.position]}</span>
      <small>{placement.media.author} · {placement.media.license}</small>
    </div>
  </article>;
}

export function EditorialMediaLibrary({catalogue, presentation, initialGymId = '', reviewShortcut=false, localMediaBase, gymHref, coverAdapter, onCoverSaved}: Props) {
  const library = useMemo(() => buildEditorialMediaLibrary(catalogue, presentation), [catalogue, presentation]);
  const [filters, setFilters] = useState<EditorialMediaFilters>({
    gymId: initialGymId, kind: '', coverOnly: false, query: '',
  });
  const [page, setPage] = useState(0);
  const [editingCover, setEditingCover] = useState(false);
  const [reviewingSequence, setReviewingSequence] = useState(false);
  const [coverNotice, setCoverNotice] = useState('');
  const update = (patch: Partial<EditorialMediaFilters>) => {
    setFilters(current => ({...current, ...patch})); setPage(0);
  };
  const gymIndex = library.gyms.findIndex(gym => gym.id === filters.gymId);
  const gym = library.gyms[gymIndex];
  const known = presentation.status === 'ready';
  const reviewIds = useMemo(() => {
    const matches = editorialMediaPlacementFilter({
      ...filters, gymId: '', kind: filters.kind || 'photo', coverOnly: known && filters.coverOnly,
    });
    return new Set(library.assets.flatMap(asset => asset.placements
      .filter(placement => matches(asset, placement)).map(placement => placement.gym.id)));
  }, [library, filters, known]);
  const firstReview = !gym&&reviewShortcut&&known&&coverAdapter&&filters.kind!=='logo'
    ? library.gyms.find(item => reviewIds.has(item.id)) : undefined;
  const previous = gymIndex > 0 ? library.gyms.slice(0, gymIndex).reverse().find(item => reviewIds.has(item.id)) : undefined;
  const next = gymIndex >= 0 ? library.gyms.slice(gymIndex + 1).find(item => reviewIds.has(item.id)) : undefined;
  const advanceAfterSave=!!next&&(!reviewShortcut||reviewingSequence);
  const filtered = useMemo(() => {
    const matches = editorialMediaPlacementFilter({
      ...filters, gymId: gym?.id ?? '', coverOnly: known && filters.coverOnly,
    });
    return library.assets.flatMap(asset => {
      const placement = asset.placements.find(candidate => matches(asset, candidate));
      return placement ? [{asset, placement}] : [];
    });
  }, [library, filters, gym?.id, known]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / EDITORIAL_MEDIA_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const gymHasApprovedMedia = gym && library.assets.some(asset => asset.placements.some(placement => placement.gym.id === gym.id));
  const visible = filtered.slice(currentPage * EDITORIAL_MEDIA_PAGE_SIZE, (currentPage + 1) * EDITORIAL_MEDIA_PAGE_SIZE);
  return <section className="cb-editorial-media" aria-label="Libreria media delle palestre">
    {!reviewingSequence&&<header>
      <h2>Media delle palestre</h2>
      <p>{reviewShortcut?'Consulta foto e loghi, associazioni e copertine. Le modifiche richiedono un salvataggio esplicito.'
        :'Foto e loghi con permessi verificati. Vista di consultazione, nessuna modifica alle schede.'}</p>
    </header>}
    {!reviewingSequence&&<fieldset className="cb-editorial-media__filter-group" disabled={editingCover} aria-label="Filtri media">
      <div className="cb-editorial-media__filters">
        <label>Palestra <select value={gym?.id ?? ''} onChange={event => update({gymId: event.target.value})}>
          <option value="">Tutte le palestre</option>
          {library.gyms.map(item => <option key={item.id} value={item.id}>{item.name} · {item.city}</option>)}
        </select></label>
        <label>Tipo <select value={filters.kind} onChange={event =>
          update({kind: event.target.value as EditorialMediaFilters['kind'],
            ...(event.target.value === 'logo' ? {coverOnly: false} : {})})}>
          <option value="">Foto e loghi</option><option value="photo">Solo foto</option><option value="logo">Solo loghi</option>
        </select></label>
        <label>Cerca <input type="search" value={filters.query} onChange={event => update({query: event.target.value})}
          placeholder="Nome, città o didascalia" /></label>
        <label className="cb-editorial-media__checkbox"><input type="checkbox" checked={known && filters.coverOnly}
          disabled={!known || filters.kind === 'logo'} onChange={event => update({coverOnly: event.target.checked})} />
          Solo copertine effettive</label>
      </div>
    </fieldset>}
    {firstReview&&<button type="button" className="btn btn-accent" onClick={()=>{
      update({gymId:firstReview.id});setCoverNotice('');setReviewingSequence(true);setEditingCover(true);
    }}>Inizia revisione foto</button>}
    {!known && <p role="status">{presentation.status === 'loading' ? 'Verifica delle copertine in corso…'
      : 'Copertine non verificabili ora. Le associazioni al catalogo restano visibili.'}</p>}
    {gym && !reviewingSequence && <nav className="cb-editorial-media__sequence" aria-label="Sfoglia le palestre">
      <button type="button" disabled={editingCover || !previous} onClick={() => previous && update({gymId: previous.id})}>
        {previous ? 'Precedente: ' + previous.name : 'Palestra precedente'}</button>
      <strong>{gym.name}</strong>
      <button type="button" disabled={editingCover || !next} onClick={() => next && update({gymId: next.id})}>
        {next ? 'Successiva: ' + next.name : 'Palestra successiva'}</button>
    </nav>}
    {coverNotice && <p role="status">{coverNotice}</p>}
    {gym && coverAdapter && filters.kind !== 'logo' && gymHasApprovedMedia && !editingCover && <button type="button" onClick={()=>{
      setCoverNotice('');setEditingCover(true);
    }}>Cambia copertina</button>}
    {gym && coverAdapter && editingCover && <EditorialMediaCoverReview key={gym.id}
      gym={gym} adapter={coverAdapter} localMediaBase={localMediaBase} hasNext={advanceAfterSave} visualChoices={reviewingSequence}
      onNext={reviewingSequence&&next?()=>{
        setCoverNotice('');update({gymId:next.id});
      }:undefined}
      onCancel={()=>{setEditingCover(false);setReviewingSequence(false);}} onSaved={revision=>{
        if(!reviewingSequence||!next){setEditingCover(false);setReviewingSequence(false);}
        setCoverNotice((reviewingSequence?'Foto salvate: ':'Copertina salvata: ') + gym.name + '.');
        if (advanceAfterSave&&next) update({gymId:next.id});
        onCoverSaved?.(gym.id,revision);
      }} />}
    <p role="status">{filtered.length} {filtered.length === 1 ? 'immagine' : 'immagini'}</p>
    {visible.length ? <ul className="cb-editorial-media__grid">
      {visible.map(({asset, placement}) => {
        return <li key={asset.id}>
          <Preview key={asset.id} asset={asset} placement={placement} localMediaBase={localMediaBase} />
          <details>
            <summary>{asset.placements.length === 1 ? 'Usata in 1 scheda' : 'Usata in ' + asset.placements.length + ' schede'}</summary>
            <ul>{asset.placements.map(placement => <li key={editorialMediaPlacementId(placement)}>
              <a href={gymHref(placement.gym)}>{placement.gym.name} · {placement.gym.city}</a>{' '}
              <span>{POSITION[placement.position]}</span>
            </li>)}</ul>
          </details>
        </li>;
      })}
    </ul> : <p>{gym && !gymHasApprovedMedia && !filters.query && !filters.kind && !filters.coverOnly
      ? 'Nessuna foto o logo approvato per questa palestra.' : 'Nessuna immagine corrisponde ai filtri.'}</p>}
    {pageCount > 1 && <nav className="cb-editorial-media__sequence" aria-label="Pagine media">
      <button type="button" disabled={editingCover || !currentPage} onClick={() => setPage(currentPage - 1)}>Pagina precedente</button>
      <span>Pagina {currentPage + 1} di {pageCount}</span>
      <button type="button" disabled={editingCover || currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Pagina successiva</button>
    </nav>}
  </section>;
}
