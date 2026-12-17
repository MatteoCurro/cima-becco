import {useState} from 'react';
import {AtlasIcon} from './AtlasIcon';
import {EDITORIAL_CATALOG_CATEGORIES,editorialCatalogCategory} from '../lib/editorialCatalogRegistry.mjs';
import {groupRelations,type RelationCard,type RelationLink} from '../lib/atlasRelations.mjs';
import {canPreviewRelation,useRelationPreview} from '../lib/atlasRelationPreview';
import {useAtlasRelations} from '../lib/useAtlasRelations';

const limit=4;
export function AtlasRelationTrackAction({link}:{link:RelationLink}){
 const preview=useRelationPreview();
 if(!preview?.available||!canPreviewRelation(link))return null;
 const active=preview.selection?.path===link.p;
 const status=active?preview.selection?.status:null;
 return <div className="cbv1-related__actions"><button type="button" aria-pressed={Boolean(active)} aria-label={(active?'Chiudi anteprima: ':'Mostra traccia sulla mappa: ')+link.n} onClick={()=>active?preview.clear():preview.select(link)}><AtlasIcon name={active?'close':'route'}/>{active?'Chiudi anteprima':'Mostra traccia sulla mappa'}</button>
 {status==='ready'&&<button type="button" onClick={()=>document.querySelector('.cbv1-stage')?.scrollIntoView({block:'start'})}>Vai alla mappa</button>}
 {active&&<small role="status">{status==='loading'?'Caricamento…':status==='missing'?'Traccia non disponibile':status==='ready'?'Traccia collegata · linea tratteggiata':''}</small>}
 </div>;
}
function RelationRow({card}:{card:RelationCard}){
 const [failed,setFailed]=useState(false);
 const base=import.meta.env.BASE_URL;
 const category=editorialCatalogCategory(card.p);
 const info=category?EDITORIAL_CATALOG_CATEGORIES[category]:null;
 const image=card.i?.startsWith('/')?base+card.i.slice(1):card.i;
 return <li className="cbv1-related__item">
  <a className="cbv1-related__link" href={base+card.p.slice(1)}>
   <span className="cbv1-related__visual" aria-hidden="true">
    {image&&!failed?<img src={image} alt="" decoding="async" loading="lazy" onError={()=>setFailed(true)}/>:<AtlasIcon name={info?.icon??'map-pin'} size={25}/>}
   </span>
   <span className="cbv1-related__copy"><small>{info?.label??'Atlante'}</small><strong>{card.n}</strong><span>{card.labels.join(' · ')}</span>{card.a&&<small className="cbv1-related__territory">{card.a}</small>}</span>
   <AtlasIcon name="arrow-right" size={18}/>
  </a>
  <AtlasRelationTrackAction link={card}/>
 </li>;
}
/** One related module, shared across every DossierPageShell. A target appears once. */
export function AtlasRelated({editorial=[]}:{editorial?:readonly RelationLink[]}){
 const graph=useAtlasRelations();
 const groups=groupRelations([...graph,...editorial]);
 if(!groups.length)return null;
 return <section className="cbv1-dossier__section cbv1-related" aria-label="Collegamenti nell’atlante">
  <h2>Esplora i collegamenti</h2>
  {groups.map(group=><div className="cbv1-related__group" key={group.id}>
   <h3>{group.title} <small>{group.cards.length}</small></h3>
   <ul>{group.cards.slice(0,limit).map(card=><RelationRow key={card.p} card={card}/>)}</ul>
   {group.cards.length>limit&&<details><summary>Mostra altri {group.cards.length-limit} collegamenti</summary><ul>{group.cards.slice(limit).map(card=><RelationRow key={card.p} card={card}/>)}</ul></details>}
  </div>)}
  <p className="cbv1-related__note">I collegamenti descrivono relazioni documentate; non attestano percorribilità, accessibilità o condizioni dei percorsi.</p>
 </section>;
}
