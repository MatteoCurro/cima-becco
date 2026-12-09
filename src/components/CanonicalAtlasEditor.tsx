import {useEffect,useState} from 'react';
import {Editor} from './OrganizationEditorialCms';
import type {RevisionTarget} from '../lib/editorialCms';
import {genericKindCategory,readGenericTargets,type GenericScope} from '../lib/canonicalAtlasCms';
import {publicCatalogHref,readPublicCatalogQuery} from '../lib/editorialPublicCatalog';

export function CanonicalAtlasEditor({scope,onSelectedName}:{scope:GenericScope;onSelectedName:(value:string|null)=>void}){
 const [target,setTarget]=useState<RevisionTarget|null|undefined>();
 useEffect(()=>{
  const c=new AbortController();
  void readGenericTargets([scope],c.signal).then(rows=>{if(!c.signal.aborted)setTarget(rows[0]??null);}).catch(()=>{if(!c.signal.aborted)setTarget(null);});
  return()=>c.abort();
 },[scope.kind,scope.id]);
 useEffect(()=>{onSelectedName(target?.display_name??null);return()=>onSelectedName(null);},[target,onSelectedName]);
 const close=()=>{const q=readPublicCatalogQuery(window.location.search);const classe=new URLSearchParams(window.location.search).get('classe');window.location.assign(publicCatalogHref(genericKindCategory(scope.kind)!,q.term,q.page,q.status)+(classe?'&anteprima=v2&classe='+encodeURIComponent(classe):''));};
 return target?<Editor key={scope.kind+':'+scope.id} target={target} close={close} titleInShell/>:target===undefined?
   <p role="status">Apertura della scheda…</p>:<p role="alert">Scheda non abilitata alla gestione. <button className="btn btn-light" onClick={close}>Torna all’elenco</button></p>;
}

