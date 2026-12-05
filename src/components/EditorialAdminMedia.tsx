import {useEffect,useMemo,useState} from 'react';
import {editorialAdminHref} from '../lib/editorialNavigation';
import {editorialCoverAdapter,editorialCoverCommitted} from '../lib/editorialMediaAdminAdapter';
import type {EditorialMediaGym,EditorialMediaPresentation} from '../lib/editorialMedia';
import {useGymGalleryPresentation} from '../lib/gymGalleryPresentation';
import {canonicalClaimScope} from '../lib/organizationClaimRequest';
import {EditorialMediaLibrary} from './EditorialMediaLibrary';

type Catalogue = {status:'loading'|'unavailable'} | {status:'ready';gyms:EditorialMediaGym[]};
const BASE = import.meta.env.BASE_URL;
const catalogueUrl = BASE + 'data/atlas/climbing-gyms-v1.json';

function validatedCatalogue(data: unknown): EditorialMediaGym[] {
  const gyms = (data as {gyms?: unknown} | null)?.gyms;
  if (!Array.isArray(gyms)) throw Error('Catalogo non disponibile.');
  const ids=new Set<string>();
  for (const gym of gyms) {
    if (!gym || typeof gym.id!=='string' || !canonicalClaimScope({kind:'gym',atlasId:gym.id}) ||
      ids.has(gym.id) || typeof gym.slug!=='string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(gym.slug) ||
      typeof gym.name!=='string' || typeof gym.city!=='string' || !Array.isArray(gym.media))
      throw Error('Catalogo non verificabile.');
    ids.add(gym.id);
  }
  return gyms as EditorialMediaGym[];
}

export function EditorialAdminMedia({workspaceNav=false,gymId}:{workspaceNav?:boolean;gymId?:string}={}) {
  const [catalogue,setCatalogue] = useState<Catalogue>({status:'loading'});
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const c=new AbortController();
    void fetch(catalogueUrl,{signal:c.signal}).then(response=>{
      if(!response.ok) throw Error('Catalogo non disponibile.');
      return response.json();
    }).then(data=>{
      if(!c.signal.aborted) setCatalogue({status:'ready',gyms:validatedCatalogue(data)});
    }).catch(()=>{
      if(!c.signal.aborted) setCatalogue({status:'unavailable'});
    });
    return()=>c.abort();
  },[retry]);
  const gallery = useGymGalleryPresentation(catalogue.status==='ready'?'*':undefined);
  const presentation = useMemo<EditorialMediaPresentation>(()=>gallery.loading?{status:'loading'}
    : gallery.unavailable?{status:'unavailable'}:{status:'ready',rows:gallery.rows},
  [gallery.loading,gallery.unavailable,gallery.rows]);
  return <section aria-label="Libreria Media">
    {!workspaceNav&&<a href={editorialAdminHref()}>Torna a Contenuti</a>}
    {catalogue.status==='loading'&&<p role="status">Caricamento del catalogo media…</p>}
    {catalogue.status==='unavailable'&&<p role="alert">Catalogo media non disponibile.{' '}
      <button type="button" onClick={()=>{setCatalogue({status:'loading'});setRetry(n=>n+1);}}>Riprova</button></p>}
    {catalogue.status==='ready'&&<EditorialMediaLibrary catalogue={catalogue.gyms} presentation={presentation}
      localMediaBase={BASE} gymHref={gym=>BASE+'palestre/'+gym.slug+'/'}
      initialGymId={gymId&&catalogue.gyms.some(gym=>gym.id===gymId)?gymId:undefined} reviewShortcut={workspaceNav} coverAdapter={editorialCoverAdapter} onCoverSaved={editorialCoverCommitted} />}
  </section>;
}
