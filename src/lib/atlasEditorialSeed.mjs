export const editorialSeedId='cb-atlas-editorial-seed';
export const isEditorialPath=path=>typeof path==='string'&&/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)+\/$/.test(path);

export function readEditorialSeed(node,path){
 if(!node||!isEditorialPath(path)||node.getAttribute('type')!=='application/json')return null;
 try{
  const value=JSON.parse(node.textContent??'');
  return value.path===path&&typeof value.description==='string'&&value.description.length<=2000&&value.description.trim()
   ?{description:value.description,document:value.document,photos:[],contacts:{},relations:[]}:null;
 }catch{return null;}
}

export function editorialSeedTag(path,{description,document}){
 if(!isEditorialPath(path)||typeof description!=='string'||description.length>2000||!description.trim())return '';
 const json=JSON.stringify({path,description,document}).replace(/</g,'\\u003c');
 return '<script id="'+editorialSeedId+'" type="application/json">'+json+'</script>';
}
