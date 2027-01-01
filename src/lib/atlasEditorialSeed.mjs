export const editorialSeedId='cb-atlas-editorial-seed';
export const isEditorialPath=path=>typeof path==='string'&&/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(path);

/** Only public materialized assets; a topo is never flattened as a hero. */
export function selectEditorialCover(photos){
 return Array.isArray(photos)?photos.find(p=>p?.role==='cover'&&
  /^\/media\/atlas-editorial\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(p.url)&&
  typeof p.author==='string'&&typeof p.license==='string'&&Array.isArray(p.routes)&&p.routes.length===0):undefined;
}
/** Approved crag cover fills an empty site hero only; native covers and
 * actual route photo-topos always win. Never apply a crag photo to a route. */
export function selectMissingClimbingCover(photos,selectedKind,hasNativeCover,hasTopo){
 return selectedKind==='site'&&!hasNativeCover&&!hasTopo?selectEditorialCover(photos):undefined;
}
export function readEditorialSeed(node,path){
 if(!node||!isEditorialPath(path)||node.getAttribute('type')!=='application/json')return null;
 try{
  const value=JSON.parse(node.textContent??'');
  if(value.path!==path)return null;
  const description=typeof value.description==='string'&&value.description.length<=2000&&value.description.trim()?value.description:null;
  const cover=selectEditorialCover(value.photos);
  return description||cover?{description,document:description?value.document:undefined,photos:cover?[cover]:[],contacts:{},relations:[]}:null;
 }catch{return null;}
}

export function editorialSeedTag(path,{description,document,photos}){
 if(!isEditorialPath(path))return '';
 const text=typeof description==='string'&&description.length<=2000&&description.trim()?description:null;
 const cover=selectEditorialCover(photos);
 if(!text&&!cover)return '';
 const publicCover=cover?{url:cover.url,caption:cover.caption,role:'cover',author:cover.author,license:cover.license,credit:cover.credit,routes:[]}:null;
 const json=JSON.stringify({path,description:text,document:text?document:undefined,photos:publicCover?[publicCover]:[]}).replace(/</g,'\\u003c');
 return '<script id="'+editorialSeedId+'" type="application/json">'+json+'</script>';
}
